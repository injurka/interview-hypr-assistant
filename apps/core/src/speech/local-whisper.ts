import type { SttConfig } from '../types'
import { existsSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'

export async function startLocalWhisper(stt?: SttConfig) {
  if (stt?.provider !== 'whisper.cpp' || stt.apiUrl !== 'http://127.0.0.1:8080/inference')
    return

  try {
    const response = await fetch(new URL('/health', stt.apiUrl), { signal: AbortSignal.timeout(1000) })
    const health = await response.json() as { status?: string }
    if (response.ok && health.status === 'ok') {
      console.log('Использую запущенный Whisper на порту 8080.')
      return
    }
  }
  catch {
    // The local server may still need to be started.
  }

  const apps = join(import.meta.dir, '../../..')
  const bin = join(apps, 'whisper/whisper.cpp/build/bin')
  const defaultServers = process.platform === 'win32'
    ? [join(bin, 'Release/whisper-server.exe'), join(bin, 'whisper-server.exe')]
    : [join(bin, 'whisper-server')]
  const server = stt.binaryPath ? resolve(stt.binaryPath) : defaultServers.find(path => existsSync(path))

  const model = stt.modelPath ? resolve(stt.modelPath) : join(apps, 'resources/models', `ggml-${stt.model}.bin`)
  if (!server || !existsSync(server) || !existsSync(model)) {
    console.log('Пропускаю запуск Whisper. Чат доступен. Для голоса нужен сервер на порту 8080 (см. readme.md).')
    return
  }

  try {
    const runtimeDir = dirname(server)
    const env = { ...process.env }
    if (process.platform === 'linux') {
      env.LD_LIBRARY_PATH = [runtimeDir, env.LD_LIBRARY_PATH].filter(Boolean).join(delimiter)
    }
    const child = Bun.spawn([server, '-m', model, '-l', 'ru', '--host', '127.0.0.1', '--port', '8080'], {
      cwd: runtimeDir,
      env,
      stdout: 'inherit',
      stderr: 'inherit',
    })
    const stop = () => child.kill()
    process.once('exit', stop)
    void child.exited.then((code) => {
      process.off('exit', stop)
      if (code !== 0)
        console.warn('Whisper завершился. Проверьте модель и порт 8080. Чат продолжает работать.')
    })
  }
  catch (error) {
    console.warn('Не удалось запустить Whisper. Чат продолжает работать.', error)
  }
}
