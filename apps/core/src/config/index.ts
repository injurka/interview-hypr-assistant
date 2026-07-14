import type { Config } from '../types'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function loadConfig(): Config {
  const configPath = join(process.cwd(), 'config.json')

  const defaultConfig: Config = {
    uiMode: 'native',
    llm: {
      provider: 'openai',
      apiKey: '',
      apiUrl: '',
      model: '',
    },
    stt: {
      provider: 'none',
      apiKey: '',
      apiUrl: '',
      model: '',
    },
    skillsProfile: 'frontend',
    customPrompt: '',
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
    parsed.skillsProfile = parsed.skillsProfile || defaultConfig.skillsProfile
    parsed.customPrompt = parsed.customPrompt || defaultConfig.customPrompt

    return parsed
  }
  catch (error) {
    console.error('❌ Ошибка при чтении config.json:', error)
    process.exit(1)
  }
}

export const config = loadConfig()

export function saveConfig(newConfig: Config): void {
  const configPath = join(process.cwd(), 'config.json')
  try {
    writeFileSync(configPath, JSON.stringify(newConfig, null, 2), 'utf-8')
    Object.assign(config, newConfig)
  }
  catch (error) {
    console.error('❌ Ошибка при записи config.json:', error)
  }
}
