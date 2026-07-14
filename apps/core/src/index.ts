import type { VoskResult } from './types'
import { CString, ptr } from 'bun:ffi'
import { config, saveConfig } from './config'
import { Assistant } from './core/assistant'
import {
  appendHistory,
  deleteMessage,
  deleteSession,
  getHistoryRaw,
  getSessionHistoryRaw,
  getSessionsList,
  setSessionId,
  startNewSession,
} from './history'
import { IPCServer } from './ipc'
import { processCommandWithLLM } from './llm'
import { startMic } from './speech/mic'
import { transcribeAudio } from './speech/stt'
import { libvosk, recPtr } from './speech/vosk'

const ipc = new IPCServer(config.uiMode)
export const assistant = new Assistant()
const mic = startMic()

let isPaused = false
let currentInteractionId: string | null = null

// --- Bind IPC Events ---
ipc.on('action', (data) => {
  if (data.action === 'new_session') {
    startNewSession()
    console.log('[🔌] Новая сессия начата по запросу UI/Web')
  }
  else if (data.action === 'commit') {
    assistant.forceCommit()
    console.log('[🔌] Преждевременная отправка по запросу UI/Web (forceCommit)')
  }
  else if (data.action === 'get_sessions') {
    const sessions = getSessionsList()
    ipc.broadcast({ state: 'sessions_list', sessions })
  }
  else if (data.action === 'load_session') {
    setSessionId(data.sessionId)
    const history = getSessionHistoryRaw(data.sessionId)
    ipc.broadcast({ state: 'session_loaded', sessionId: data.sessionId, history })
  }
  else if (data.action === 'delete_session') {
    deleteSession(data.sessionId)
    const sessions = getSessionsList()
    ipc.broadcast({ state: 'sessions_list', sessions })
  }
  else if (data.action === 'delete_interaction') {
    const id = parseInt(data.id, 10)
    if (!Number.isNaN(id)) {
      deleteMessage(id)
    }
  }
  else if (data.action === 'user_message') {
    handleUserMessage(data.text, data.image, data.id)
  }
  else if (data.action === 'toggle_pause') {
    isPaused = !isPaused
    if (isPaused) {
      assistant.reset()
      libvosk.symbols.vosk_recognizer_reset(recPtr) // Сброс Vosk
      if (currentInteractionId) {
        ipc.broadcastUiState('sleeping', undefined, undefined, undefined, currentInteractionId)
        currentInteractionId = null
      }
    }
    ipc.broadcast({ state: 'paused_state', isPaused })
    console.log(`[🔌] Распознавание аудио ${isPaused ? 'приостановлено' : 'возобновлено'}`)
  }
  else if (data.action === 'get_config') {
    ipc.broadcast({
      state: 'config_state',
      config: {
        skillsProfile: config.skillsProfile || 'frontend',
        customPrompt: config.customPrompt || '',
      },
    })
  }
  else if (data.action === 'save_config') {
    const updated = {
      ...config,
      skillsProfile: data.profile,
      customPrompt: data.customPrompt || '',
    }
    saveConfig(updated)
    ipc.broadcast({
      state: 'config_state',
      config: {
        skillsProfile: config.skillsProfile || 'frontend',
        customPrompt: config.customPrompt || '',
      },
    })
    console.log(`[🔌] Настройки профиля сохранены: ${data.profile}`)
  }
})

// --- Bind Assistant Events ---
assistant.on('speech_partial', (text) => {
  if (!currentInteractionId)
    currentInteractionId = Math.random().toString(36).slice(2)

  process.stdout.write(`\r[🗣️] Надиктовано (Vosk): ${text}\x1B[K`)
  ipc.broadcastUiState('listening', text, undefined, undefined, currentInteractionId)
})

assistant.on('speech_final', (text) => {
  if (!currentInteractionId)
    currentInteractionId = Math.random().toString(36).slice(2)

  process.stdout.write(`\r[🗣️] Надиктовано (Vosk): ${text}\x1B[K`)
  ipc.broadcastUiState('listening', text, undefined, undefined, currentInteractionId)
})

assistant.on('silence_detected', async (voskText: string, audio: Buffer) => {
  // Очищаем внутренний граф Vosk, чтобы он не тянул хвосты фразы в следующий запрос
  libvosk.symbols.vosk_recognizer_reset(recPtr)

  const interactionId = currentInteractionId
  currentInteractionId = null
  process.stdout.write('\n')

  if (!voskText) {
    ipc.broadcastUiState('sleeping', undefined, undefined, undefined, interactionId || undefined)
    return
  }

  const startTime = performance.now()
  let sttTime = 0
  let llmTime = 0

  const hasStt = config.stt && config.stt.provider !== 'none'
  let finalCommand = voskText

  if (hasStt) {
    ipc.broadcastUiState('thinking', 'Осмысливаю...', 'Перевожу речь в текст (STT)...', undefined, interactionId || undefined)

    try {
      const sttStart = performance.now()
      const sttText = await transcribeAudio(audio, config)
      sttTime = performance.now() - sttStart
      finalCommand = sttText.trim()

      if (!finalCommand) {
        console.log('[⚠️] STT модель вернула пустой текст.\n')
        ipc.broadcastUiState('sleeping', undefined, undefined, undefined, interactionId || undefined)
        return
      }
      console.log(`[⚡] STT распознал: "${finalCommand}"`)
    }
    catch (e) {
      console.error('[Error] STT API:', e)
      ipc.broadcastUiState('error', 'Ошибка STT', undefined, String(e), interactionId || undefined)
      return
    }
  }
  else {
    console.log(`[⚡] Тишина. Отправляю запрос: "${voskText}"`)
  }

  ipc.broadcastUiState('thinking', finalCommand, undefined, undefined, interactionId || undefined)

  try {
    const history = getHistoryRaw(3).flatMap((item) => {
      const msgs = []
      if (item.user_input)
        msgs.push({ role: 'user' as const, content: item.user_input })
      if (item.assistant_response)
        msgs.push({ role: 'assistant' as const, content: item.assistant_response })
      return msgs
    })

    const llmStart = performance.now()
    const { text: response, model, tokensIn, tokensOut } = await processCommandWithLLM(finalCommand, history, config)
    llmTime = performance.now() - llmStart

    const totalTime = performance.now() - startTime
    console.log(`\n[⏱️] Тайминги:`)
    if (sttTime > 0)
      console.log(`  - STT: ${sttTime.toFixed(2)} мс`)
    console.log(`  - LLM: ${llmTime.toFixed(2)} мс`)
    console.log(`  - Итого: ${totalTime.toFixed(2)} мс`)

    console.log('✅ Итоговый ответ:', response, '\n')
    appendHistory(finalCommand, response, '', 'ok', '{}', 'voice', model, tokensIn, tokensOut)
    ipc.broadcastUiState('success', finalCommand, undefined, response, interactionId || undefined, 'voice', model, tokensIn, tokensOut)
  }
  catch (e: any) {
    console.error('❌ Фатальная ошибка при обращении к LLM:', e)
    const errMessage = e instanceof Error ? e.message : String(e)
    const displayMsg = errMessage.includes('fetch')
      ? 'Ошибка сети. Проверьте интернет-соединение или доступность API.'
      : errMessage
    ipc.broadcastUiState('error', finalCommand, undefined, displayMsg, interactionId || undefined)
  }
})

async function handleUserMessage(text: string, imageBase64?: string, id?: string) {
  const interactionId = id || Math.random().toString(36).slice(2)
  const messageType = imageBase64 ? 'user_image' : 'user_text'

  let content: string | import('./types').ChatMessageContentPart[] = text
  if (imageBase64) {
    content = [
      { type: 'text', text: text || 'Что на картинке?' },
      { type: 'image_url', image_url: { url: imageBase64 } },
    ]
  }

  ipc.broadcastUiState('thinking', text || 'Изображение', undefined, undefined, interactionId, messageType)

  try {
    const history = getHistoryRaw(3).flatMap((item) => {
      const msgs = []
      if (item.user_input) {
        if (item.message_type === 'user_image') {
          msgs.push({ role: 'user' as const, content: item.user_input })
        }
        else {
          msgs.push({ role: 'user' as const, content: item.user_input })
        }
      }
      if (item.assistant_response)
        msgs.push({ role: 'assistant' as const, content: item.assistant_response })
      return msgs
    })

    const { text: response, model, tokensIn, tokensOut } = await processCommandWithLLM(content, history, config)

    console.log('✅ Итоговый ответ (User UI):', response, '\n')
    appendHistory(text || 'Изображение', response, '', 'ok', '{}', messageType, model, tokensIn, tokensOut, imageBase64)
    ipc.broadcastUiState('success', text || 'Изображение', undefined, response, interactionId, messageType, model, tokensIn, tokensOut)
  }
  catch (e: any) {
    console.error('❌ Ошибка при обращении к LLM (User UI):', e)
    const errMessage = e instanceof Error ? e.message : String(e)
    ipc.broadcastUiState('error', text || 'Изображение', undefined, errMessage, interactionId, messageType)
  }
}

// --- Start Application ---
ipc.start()

async function startListening() {
  for await (const chunk of mic.stdout) {
    if (isPaused)
      continue

    const buffer = Buffer.from(chunk)
    assistant.handleRawAudio(buffer)

    const isFinal = libvosk.symbols.vosk_recognizer_accept_waveform(
      recPtr,
      ptr(buffer),
      buffer.length,
    )

    let resultStr = ''
    if (isFinal) {
      const resultPtr = libvosk.symbols.vosk_recognizer_result(recPtr)!
      resultStr = new CString(resultPtr).toString()
    }
    else {
      const partialPtr = libvosk.symbols.vosk_recognizer_partial_result(recPtr)!
      resultStr = new CString(partialPtr).toString()
    }

    const result: VoskResult = JSON.parse(resultStr || '{}')
    const text = (result.text || result.partial || '').toLowerCase()
    assistant.processText(text, Boolean(isFinal))
  }
}

startListening()
console.log(`🎤 Готово! LLM: [${config.llm.provider}]. STT: [${config.stt?.provider || 'none'}]. Ожидание команды...`)
