import type { ServerWebSocket, Socket } from 'bun'
import type { UIPayload } from '../types'
import { EventEmitter } from 'node:events'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const SOCKET_PATH = '/tmp/interview_hypr_ipc.sock'
const WS_PORT = 8765

interface IPCClient {
  send: (message: string) => void
}

type ClientRef = Record<string, any> & {
  ipcClient?: IPCClient
}

export class IPCServer extends EventEmitter {
  private clients: IPCClient[] = []
  private pendingInteractions = new Map<string, UIPayload>()

  constructor(private uiMode: 'native' | 'external' = 'native') {
    super()
  }

  public start() {
    if (this.uiMode === 'native') {
      this.startNative()
    }
    else {
      this.startExternal()
    }
  }

  private addClient(client: IPCClient, ref: ClientRef) {
    this.clients.push(client)
    ref.ipcClient = client
  }

  private removeClient(ref: ClientRef) {
    this.clients = this.clients.filter(c => c !== ref.ipcClient)
  }

  private startNative() {
    if (existsSync(SOCKET_PATH))
      rmSync(SOCKET_PATH)

    Bun.listen({
      unix: SOCKET_PATH,
      socket: {
        data(_socket: Socket, _data: Buffer) {
          // Ignore incoming data on native socket for now
        },
        open: (socket: Socket) => this.addClient({ send: msg => socket.write(msg) }, socket),
        close: (socket: Socket) => this.removeClient(socket),
      },
    })

    console.log(`[🔌] IPC Сервер запущен (Native). Ожидание UI на: ${SOCKET_PATH}`)
  }

  private startExternal() {
    Bun.serve({
      hostname: '127.0.0.1',
      port: WS_PORT,
      idleTimeout: 0,
      async fetch(req, server) {
        const host = req.headers.get('host')
        const origin = req.headers.get('origin')
        if (!host || !/^(?:127\.0\.0\.1|localhost):8765$/.test(host))
          return new Response('Forbidden', { status: 403 })
        if (origin && !/^http:\/\/(?:localhost|127\.0\.0\.1):(?:8765|5173|4173)$/.test(origin)
          && !['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'].includes(origin)) {
          return new Response('Forbidden', { status: 403 })
        }

        // Сначала пытаемся апгрейднуть запрос до WebSocket (для логики ассистента)
        if (server.upgrade(req, { data: {} }))
          return

        // Парсим запрошенный URL
        const url = new URL(req.url)
        let reqPath = url.pathname

        // По умолчанию отдаем index.html
        if (reqPath === '/')
          reqPath = '/index.html'

        // Путь до собранной папки dist клиента
        const basePath = join(import.meta.dir, '../../../client/dist')
        let file = Bun.file(join(basePath, reqPath))

        // Проверяем, существует ли файл
        if (!(await file.exists())) {
          // Если файл не найден (например, при перезагрузке страницы на другом роуте),
          // отдаем index.html (поддержка SPA / History API)
          file = Bun.file(join(basePath, 'index.html'))
        }

        if (await file.exists()) {
          // Bun.file автоматически подставит нужные заголовки Content-Type (MIME)
          return new Response(file, { headers: { 'Content-Security-Policy': 'frame-ancestors \'none\'; object-src \'none\'; base-uri \'none\'; img-src \'self\' data: blob:; connect-src \'self\' ws://127.0.0.1:8765' } })
        }

        return new Response('Not Found', { status: 404 })
      },
      websocket: {
        open: (ws: ServerWebSocket<unknown>) => this.addClient({ send: msg => ws.send(msg) }, ws),
        close: (ws: ServerWebSocket<unknown>) => this.removeClient(ws),
        message: (ws: ServerWebSocket<unknown>, message: string | Buffer) => {
          try {
            if (typeof message !== 'string') {
              if (message.length > 0 && message.length <= 960000 && message.length % 2 === 0)
                this.emit('audio', Buffer.from(message))
              return
            }
            const data = JSON.parse(message.toString())
            if (data.action) {
              this.emit('action', data, (reply: Record<string, unknown>) => ws.send(JSON.stringify(reply)))
            }
          }
          catch (e) {
            console.error('Failed to parse incoming WS message:', e)
          }
        },
      },
    })

    console.log(`[🔌] IPC Сервер запущен (External). Web UI доступен по адресу: http://127.0.0.1:${WS_PORT}`)
  }

  public broadcastUiState(payload: UIPayload) {
    const { id, state } = payload
    if (id) {
      if (state === 'listening' || state === 'thinking' || state === 'executing') {
        this.pendingInteractions.set(id, payload)
      }
      else {
        this.pendingInteractions.delete(id)
      }
    }
    this.broadcast(payload)
  }

  public getPendingInteractions() {
    return [...this.pendingInteractions.values()]
  }

  public clearPendingInteractions() {
    this.pendingInteractions.clear()
  }

  public broadcast(payload: Record<string, any>) {
    const message = `${JSON.stringify(payload)}\n`
    for (const client of this.clients) {
      client.send(message)
    }
  }
}
