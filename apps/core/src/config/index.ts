import type { Config } from '../types'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export function loadConfig(): Config {
  const configPath = join(process.cwd(), 'config.json')

  const defaultConfig: Config = {
    uiMode: 'native',
    llm: {
      provider: 'openai',
      apiKey: '',
      apiUrl: 'https://aihubmix.com/v1',
      model: 'gpt-4o-mini',
    },
    stt: {
      provider: 'none',
      apiKey: '',
      apiUrl: '',
      model: '',
    },
  }

  if (!existsSync(configPath)) {
    console.warn('⚠️ Файл config.json не найден в корне. Будут использованы настройки по умолчанию.')
    return defaultConfig
  }

  try {
    const file = readFileSync(configPath, 'utf-8')
    const parsed = JSON.parse(file) as Config

    parsed.uiMode = parsed.uiMode || defaultConfig.uiMode
    parsed.stt = parsed.stt || defaultConfig.stt

    return parsed
  }
  catch (error) {
    console.error('❌ Ошибка при чтении config.json:', error)
    process.exit(1)
  }
}

export const config = loadConfig()
