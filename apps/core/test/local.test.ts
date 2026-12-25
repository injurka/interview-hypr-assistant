import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'

test('local web core: chat, history, pause, WAV and session isolation', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'assistant-'))
  const cwd = join(temp, 'apps/core')
  cpSync(join(import.meta.dir, '../src'), join(cwd, 'src'), { recursive: true })
  let wav = Buffer.alloc(0)
  let replies = 0
  const gate = Promise.withResolvers<void>()
  const offlineReply = Promise.withResolvers<void>()
  const offlineError = Promise.withResolvers<void>()
  const mock = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      if (new URL(req.url).pathname === '/inference') {
        const file = (await req.formData()).get('file') as File
        wav = Buffer.from(await file.arrayBuffer())
        return Response.json({ text: 'voice input' })
      }
      if (!req.url.endsWith('/v1/chat/completions'))
        return new Response(null, { status: 404 })
      const body = await req.json() as { messages: { content: string }[] }
      const text = body.messages.at(-1)?.content
      if (text === 'slow')
        await gate.promise
      if (text === 'complete offline')
        await offlineReply.promise
      if (text === 'fail offline') {
        await offlineError.promise
        return new Response(null, { status: 503 })
      }
      replies++
      return Response.json({ choices: [{ message: { content: 'ok' } }] })
    },
  })
  const apiUrl = mock.url.origin
  writeFileSync(join(cwd, 'config.json'), JSON.stringify({
    uiMode: 'external',
    audioSource: 'browser',
    llm: { provider: 'ollama', model: 'test', apiUrl, apiKey: 'secret' },
    stt: { provider: 'whisper.cpp', apiUrl: `${apiUrl}/inference` },
  }))
  const startCore = () => Bun.spawn([process.execPath, 'src/index.ts'], { cwd, stdout: 'pipe', stderr: 'inherit' })
  let core = startCore()
  let ws: WebSocket | undefined
  try {
    const ready = await core.stdout.getReader().read()
    expect(new TextDecoder().decode(ready.value)).toContain('Web UI')
    const url = 'http://127.0.0.1:8765'
    expect((await fetch(url, { headers: { Origin: 'https://example.org' } })).status).toBe(403)
    const events: any[] = []
    async function connect() {
      const socket = new WebSocket(url.replace('http:', 'ws:'))
      ws = socket
      socket.onmessage = event => events.push(JSON.parse(event.data))
      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => resolve()
        socket.onerror = reject
      })
    }
    async function disconnect() {
      const socket = ws!
      await new Promise<void>((resolve) => {
        socket.onclose = () => resolve()
        socket.close()
      })
    }
    const send = (action: string, extra = {}) => ws!.send(JSON.stringify({ action, ...extra }))
    async function next(state: string) {
      for (let i = 0; i < 100; i++) {
        const index = events.findIndex(e => e.state === state)
        if (index >= 0)
          return events.splice(index, 1)[0]
        await Bun.sleep(10)
      }
      throw new Error(`Missing ${state}: ${JSON.stringify(events)}`)
    }
    async function getSessionState(minimumHistorySize = 0) {
      for (let i = 0; i < 50; i++) {
        send('get_session_state')
        const snapshot = await next('session_state')
        if (snapshot.history.length >= minimumHistorySize)
          return snapshot
      }
      throw new Error('Missing completed interactions')
    }
    await connect()
    send('get_config')
    expect(JSON.stringify(await next('config_state'))).not.toContain('secret')
    expect((await next('paused_state')).isPaused).toBe(false)
    send('user_message', { id: '2abc', text: 'hello' })
    const result = await next('success')
    expect(result.id).toBe('2abc')
    expect(result.historyId).toBe('1')
    send('delete_interaction', { id: result.historyId })
    send('get_sessions')
    expect((await next('sessions_list')).sessions).toEqual([])
    send('toggle_pause')
    expect((await next('paused_state')).isPaused).toBe(true)
    ws!.send(new Uint8Array(32000))
    send('toggle_pause')
    expect((await next('paused_state')).isPaused).toBe(false)
    ws!.send(new Uint8Array(16000))
    expect((await next('success')).text).toBe('voice input')
    expect(wav.length).toBe(16044)
    expect(wav.readUInt32LE(24)).toBe(16000)
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
    send('user_message', { text: 'slow' })
    send('new_session')
    const activeSession = await next('session_loaded')
    expect(activeSession.history).toEqual([])
    gate.resolve()
    for (let i = 0; i < 100; i++) {
      if (replies >= 3)
        break
      await Bun.sleep(10)
    }
    expect(replies).toBe(3)
    await Bun.sleep(50)
    send('get_sessions')
    expect((await next('sessions_list')).sessions).toMatchObject([{ session_id: 'default', count: 1 }])
    expect(events.some(e => e.state === 'success')).toBe(false)

    events.length = 0
    send('user_message', { id: 'offline-success', text: 'complete offline' })
    expect((await next('thinking')).id).toBe('offline-success')
    await disconnect()
    await connect()
    expect(await getSessionState()).toMatchObject({
      sessionId: activeSession.sessionId,
      history: [],
      pending: [{ id: 'offline-success', state: 'thinking' }],
    })

    send('user_message', { id: 'offline-error', text: 'fail offline' })
    expect((await next('thinking')).id).toBe('offline-error')
    await disconnect()
    offlineReply.resolve()
    offlineError.resolve()
    await connect()
    const recovered = await getSessionState(2)
    expect(recovered.pending).toEqual([])
    expect(recovered.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ interaction_id: 'offline-success', status: 'ok', assistant_response: 'ok' }),
      expect.objectContaining({ interaction_id: 'offline-error', status: 'error', assistant_response: expect.stringContaining('503') }),
    ]))

    await disconnect()
    core.kill()
    await core.exited
    core = startCore()
    expect(new TextDecoder().decode((await core.stdout.getReader().read()).value)).toContain('Web UI')
    await connect()
    expect(await getSessionState()).toMatchObject({ sessionId: activeSession.sessionId, history: recovered.history, pending: [] })
  }
  finally {
    gate.resolve()
    offlineReply.resolve()
    offlineError.resolve()
    ws?.close()
    core.kill()
    await core.exited
    mock.stop(true)
    rmSync(temp, { recursive: true, force: true })
  }
})
