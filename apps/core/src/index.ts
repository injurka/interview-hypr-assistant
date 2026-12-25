import type { VoskResult } from './types'
import { config, saveConfig } from './config'
import { Assistant } from './core/assistant'
import {
  appendHistory,
  deleteMessage,
  deleteSession,
  getHistoryRaw,
  getSessionHistoryRaw,
  getSessionId,
  getSessionsList,
  setSessionId,
  startNewSession,
} from './history'
import { IPCServer } from './ipc'
import { processCommandWithLLM } from './llm'
import { startLocalWhisper } from './speech/local-whisper'
import { transcribeAudio } from './speech/stt'

const ipc = new IPCServer(config.uiMode)
export const assistant = new Assistant()
const audioSource = config.audioSource ?? (process.platform === 'win32' ? 'none' : 'system')
let resetRecognizer = () => {}

let isPaused = false
let currentInteractionId: string | null = null

// --- Bind IPC Events ---
ipc.on('action', (data) => {
  if (['load_session', 'delete_session'].includes(data.action) && typeof data.sessionId !== 'string')
    return
  if (data.action === 'new_session' || data.action === 'load_session' || (data.action === 'delete_session' && getSessionId() === data.sessionId)) {
    assistant.reset()
    resetRecognizer()
    currentInteractionId = null
  }
  if (data.action === 'new_session') {
    startNewSession()
    ipc.broadcast({ state: 'session_loaded', sessionId: getSessionId(), history: [] })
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
    if (getSessionId() === data.sessionId) {
      startNewSession()
      ipc.broadcast({ state: 'session_loaded', sessionId: getSessionId(), history: [] })
    }
    const sessions = getSessionsList()
    ipc.broadcast({ state: 'sessions_list', sessions })
  }
  else if (data.action === 'delete_interaction') {
    const id = Number(data.id)
    if (Number.isSafeInteger(id) && id > 0) {
      deleteMessage(id)
    }
  }
  else if (data.action === 'user_message') {
    if (typeof data.text === 'string' && (data.text.trim() || data.image) && (!data.image || (typeof data.image === 'string' && data.image.startsWith('data:image/'))))
      void handleUserMessage(data.text, data.image, data.id)
  }
  else if (data.action === 'toggle_pause') {
    isPaused = !isPaused
    if (isPaused) {
      assistant.reset()
      resetRecognizer()
      if (currentInteractionId) {
        ipc.broadcastUiState('sleeping', undefined, undefined, undefined, currentInteractionId)
        currentInteractionId = null
      }
    }
    ipc.broadcast({ state: 'paused_state', isPaused })
    console.log(`[🔌] Распознавание аудио ${isPaused ? 'приостановлено' : 'возобновлено'}`)
  }
  else if (data.action === 'get_config') {
    ipc.broadcast({ state: 'paused_state', isPaused })
    ipc.broadcast({
      state: 'config_state',
      config: {
        audioSource,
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
        audioSource,
        skillsProfile: config.skillsProfile || 'frontend',
        customPrompt: config.customPrompt || '',
      },
    })
    console.log(`[🔌] Настройки профиля сохранены: ${data.profile}`)
  }
})

ipc.on('audio', (audio: Buffer) => {
  if (audioSource === 'browser' && !isPaused)
    assistant.emit('silence_detected', '', audio)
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
  resetRecognizer()

  const sessionId = getSessionId()
  const interactionId = currentInteractionId || crypto.randomUUID()
  currentInteractionId = null
  process.stdout.write('\n')

  if (!voskText && !audio.length) {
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
      if (sessionId !== getSessionId())
        return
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
      if (sessionId !== getSessionId())
        return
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
    if (sessionId !== getSessionId())
      return
    const historyId = appendHistory(finalCommand, response, '', 'ok', '{}', 'voice', model, tokensIn, tokensOut)
    ipc.broadcastUiState('success', finalCommand, undefined, response, interactionId || undefined, 'voice', model, tokensIn, tokensOut, historyId)
  }
  catch (e: any) {
    if (sessionId !== getSessionId())
      return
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
  const sessionId = getSessionId()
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
    if (sessionId !== getSessionId())
      return
    const historyId = appendHistory(text || 'Изображение', response, '', 'ok', '{}', messageType, model, tokensIn, tokensOut, imageBase64)
    ipc.broadcastUiState('success', text || 'Изображение', undefined, response, interactionId, messageType, model, tokensIn, tokensOut, historyId)
  }
  catch (e: any) {
    if (sessionId !== getSessionId())
      return
    console.error('❌ Ошибка при обращении к LLM (User UI):', e)
    const errMessage = e instanceof Error ? e.message : String(e)
    ipc.broadcastUiState('error', text || 'Изображение', undefined, errMessage, interactionId, messageType)
  }
}

// --- Start Application ---
ipc.start()
if (audioSource !== 'none')
  void startLocalWhisper(config.stt)

async function startListening() {
  const { startMic } = await import('./speech/mic')
  const { libvosk, recPtr } = await import('./speech/vosk')
  const { CString, ptr } = await import('bun:ffi')
  resetRecognizer = () => libvosk.symbols.vosk_recognizer_reset(recPtr)
  const mic = startMic()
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

    if (isFinal < 0)
      throw new Error('Ошибка Vosk')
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
  throw new Error('Захват звука завершён. Проверьте parec и pactl.')
}

if (audioSource === 'system') {
  void startListening().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
