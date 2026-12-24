import type { SttConfig } from '../types'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function startLocalWhisper(stt?: SttConfig) {
  if (stt?.provider !== 'whisper.cpp' || stt.apiUrl !== 'http://127.0.0.1:8080/inference')
    return

  const apps = join(import.meta.dir, '../../..')
  const bin = join(apps, 'whisper/whisper.cpp/build/bin')
  const server = (process.platform === 'win32'
    ? [join(bin, 'Release/whisper-server.exe'), join(bin, 'whisper-server.exe')]
    : [join(bin, 'whisper-server')]).find(path => existsSync(path))

  const model = join(apps, 'resources/models', `ggml-${stt.model}.bin`)
  if (!server || !existsSync(model)) {
    console.log('Пропускаю запуск Whisper. Чат доступен. Для голоса нужен сервер на порту 8080 (см. readme.md).')
    return
  }

  try {
    const child = Bun.spawn([server, '-m', model, '-l', 'ru', '--host', '127.0.0.1', '--port', '8080'], {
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
