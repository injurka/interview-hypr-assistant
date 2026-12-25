import type { ChatMessageContentPart, UIPayload, VoskResult } from './types'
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
let sessionRevision = 0

function getSessionState() {
  const sessionId = getSessionId()
  return {
    sessionId,
    history: getSessionHistoryRaw(sessionId),
    pending: ipc.getPendingInteractions(),
  }
}

function finishInteraction(
  id: string,
  text: string,
  response: string,
  state: 'success' | 'error',
  messageType: NonNullable<UIPayload['message_type']>,
  result?: Awaited<ReturnType<typeof processCommandWithLLM>>,
  image?: string,
) {
  let historyId: string | undefined
  const { model = null, tokensIn = null, tokensOut = null } = result ?? {}
  try {
    historyId = appendHistory(text, response, '', state === 'success' ? 'ok' : 'error', '{}', messageType, model, tokensIn, tokensOut, image ?? null, id)
  }
  catch (error) {
    console.error('Ошибка сохранения истории:', error)
  }
  ipc.broadcastUiState({
    id,
    historyId,
    state,
    text,
    finalResponse: response,
    message_type: messageType,
    llm_model: model,
    tokens_in: tokensIn,
    tokens_out: tokensOut,
    image,
  })
}

// --- Bind IPC Events ---
ipc.on('action', (data, reply: (payload: Record<string, unknown>) => void) => {
  if (['load_session', 'delete_session'].includes(data.action) && typeof data.sessionId !== 'string')
    return
  const sessionChanged = data.action === 'new_session'
    || (data.action === 'load_session' && getSessionId() !== data.sessionId)
    || (data.action === 'delete_session' && getSessionId() === data.sessionId)
  if (sessionChanged) {
    sessionRevision++
    assistant.reset()
    resetRecognizer()
    currentInteractionId = null
    ipc.clearPendingInteractions()
  }
  if (data.action === 'new_session') {
    startNewSession()
    ipc.broadcast({ state: 'session_loaded', ...getSessionState() })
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
  else if (data.action === 'get_session_state') {
    reply({ state: 'session_state', ...getSessionState() })
  }
  else if (data.action === 'load_session') {
    setSessionId(data.sessionId)
    ipc.broadcast({ state: 'session_loaded', ...getSessionState() })
  }
  else if (data.action === 'delete_session') {
    deleteSession(data.sessionId)
    if (getSessionId() === data.sessionId) {
      startNewSession()
      ipc.broadcast({ state: 'session_loaded', ...getSessionState() })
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
      void handleUserMessage(data.text, data.image, typeof data.id === 'string' ? data.id : undefined)
  }
  else if (data.action === 'toggle_pause') {
    isPaused = !isPaused
    if (isPaused) {
      assistant.reset()
      resetRecognizer()
      if (currentInteractionId) {
        ipc.broadcastUiState({ state: 'sleeping', id: currentInteractionId })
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
  ipc.broadcastUiState({ state: 'listening', text, id: currentInteractionId })
})

assistant.on('speech_final', (text) => {
  if (!currentInteractionId)
    currentInteractionId = Math.random().toString(36).slice(2)

  process.stdout.write(`\r[🗣️] Надиктовано (Vosk): ${text}\x1B[K`)
  ipc.broadcastUiState({ state: 'listening', text, id: currentInteractionId })
})

assistant.on('silence_detected', async (voskText: string, audio: Buffer) => {
  // Очищаем внутренний граф Vosk, чтобы он не тянул хвосты фразы в следующий запрос
  resetRecognizer()

  const revision = sessionRevision
  const interactionId = currentInteractionId || crypto.randomUUID()
  currentInteractionId = null
  process.stdout.write('\n')

  if (!voskText && !audio.length) {
    ipc.broadcastUiState({ state: 'sleeping', id: interactionId })
    return
  }

  const startTime = performance.now()
  let sttTime = 0
  let llmTime = 0

  const hasStt = config.stt && config.stt.provider !== 'none'
  let finalCommand = voskText

  if (hasStt) {
    ipc.broadcastUiState({ state: 'thinking', text: 'Осмысливаю...', action: 'Перевожу речь в текст (STT)...', id: interactionId })

    try {
      const sttStart = performance.now()
      const sttText = await transcribeAudio(audio, config)
      if (revision !== sessionRevision)
        return
      sttTime = performance.now() - sttStart
      finalCommand = sttText.trim()

      if (!finalCommand) {
        console.log('[⚠️] STT модель вернула пустой текст.\n')
        ipc.broadcastUiState({ state: 'sleeping', id: interactionId })
        return
      }
      console.log(`[⚡] STT распознал: "${finalCommand}"`)
    }
    catch (e) {
      if (revision !== sessionRevision)
        return
      console.error('[Error] STT API:', e)
      finishInteraction(interactionId, 'Ошибка STT', String(e), 'error', 'voice')
      return
    }
  }
  else {
    console.log(`[⚡] Тишина. Отправляю запрос: "${voskText}"`)
  }

  ipc.broadcastUiState({ state: 'thinking', text: finalCommand, id: interactionId })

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
    const result = await processCommandWithLLM(finalCommand, history, config)
    llmTime = performance.now() - llmStart

    const totalTime = performance.now() - startTime
    console.log(`\n[⏱️] Тайминги:`)
    if (sttTime > 0)
      console.log(`  - STT: ${sttTime.toFixed(2)} мс`)
    console.log(`  - LLM: ${llmTime.toFixed(2)} мс`)
    console.log(`  - Итого: ${totalTime.toFixed(2)} мс`)

    console.log('✅ Итоговый ответ:', result.text, '\n')
    if (revision !== sessionRevision)
      return
    finishInteraction(interactionId, finalCommand, result.text, 'success', 'voice', result)
  }
  catch (e: any) {
    if (revision !== sessionRevision)
      return
    console.error('❌ Фатальная ошибка при обращении к LLM:', e)
    const errMessage = e instanceof Error ? e.message : String(e)
    const displayMsg = errMessage.includes('fetch')
      ? 'Ошибка сети. Проверьте интернет-соединение или доступность API.'
      : errMessage
    finishInteraction(interactionId, finalCommand, displayMsg, 'error', 'voice')
  }
})

async function handleUserMessage(text: string, imageBase64?: string, id?: string) {
  const interactionId = id || crypto.randomUUID()
  const revision = sessionRevision
  const messageType = imageBase64 ? 'user_image' : 'user_text'
  const request = text || 'Изображение'

  let content: string | ChatMessageContentPart[] = text
  if (imageBase64) {
    content = [
      { type: 'text', text: text || 'Что на картинке?' },
      { type: 'image_url', image_url: { url: imageBase64 } },
    ]
  }

  ipc.broadcastUiState({ state: 'thinking', text: request, id: interactionId, message_type: messageType, image: imageBase64 })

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

    const result = await processCommandWithLLM(content, history, config)

    console.log('✅ Итоговый ответ (User UI):', result.text, '\n')
    if (revision !== sessionRevision)
      return
    finishInteraction(interactionId, request, result.text, 'success', messageType, result, imageBase64)
  }
  catch (e: any) {
    if (revision !== sessionRevision)
      return
    console.error('❌ Ошибка при обращении к LLM (User UI):', e)
    const errMessage = e instanceof Error ? e.message : String(e)
    finishInteraction(interactionId, request, errMessage, 'error', messageType, undefined, imageBase64)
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
