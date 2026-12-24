import type { Config } from '../types'
import { constants, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function loadConfig(): Config {
  const configPath = join(process.cwd(), 'config.json')

  try {
    if (!existsSync(configPath)) {
      copyFileSync(join(process.cwd(), 'config.example.json'), configPath, constants.COPYFILE_EXCL)
      console.log('Создан apps/core/config.json. Укажите llm.apiKey и перезапустите приложение.')
    }
    const file = readFileSync(configPath, 'utf-8')
    const parsed = JSON.parse(file.replace(/^\uFEFF/, '')) as Config

    if (!parsed.llm?.model || !parsed.llm.apiUrl)
      throw new Error('Заполните llm.model и llm.apiUrl')
    if (parsed.audioSource === 'browser' && (!parsed.stt?.apiUrl || parsed.stt.provider === 'none'))
      throw new Error('Для звука из браузера нужен stt.apiUrl и активный STT')
    parsed.uiMode ??= process.platform === 'win32' ? 'external' : 'native'
    parsed.skillsProfile ??= 'frontend'
    parsed.customPrompt ??= ''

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
