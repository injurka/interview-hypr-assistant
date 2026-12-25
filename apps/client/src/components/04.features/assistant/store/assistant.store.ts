/* eslint-disable no-console */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { useBrowserAudio } from './browser-audio'

export type UIState = 'sleeping' | 'listening' | 'thinking' | 'executing' | 'success' | 'error'

export interface UIPayload {
  historyId?: string
  id?: string
  state: UIState
  text?: string
  action?: string
  finalResponse?: string
  message_type?: 'voice' | 'user_text' | 'user_file' | 'user_image'
  llm_model?: string | null
  tokens_in?: number | null
  tokens_out?: number | null
  image?: string
}

export interface Interaction {
  historyId?: string
  id: string
  request: string
  response?: string
  state: UIState
  action?: string
  interrupted?: boolean
  timestamp: number
  message_type?: 'voice' | 'user_text' | 'user_file' | 'user_image'
  llm_model?: string | null
  tokens_in?: number | null
  tokens_out?: number | null
  image?: string
}

export interface SessionMeta {
  session_id: string
  started_at: string
  count: number
}

interface SessionListPayload {
  state: 'sessions_list'
  sessions: SessionMeta[]
}

interface SessionStatePayload {
  state: 'session_loaded' | 'session_state'
  sessionId: string
  pending: UIPayload[]
  history: {
    id: number
    interaction_id?: string | null
    user_input: string
    assistant_response: string
    status: string
    timestamp: string
    message_type: 'voice' | 'user_text' | 'user_file' | 'user_image'
    llm_model: string | null
    tokens_in: number | null
    tokens_out: number | null
    image?: string | null
  }[]
}

interface PausedStatePayload {
  state: 'paused_state'
  isPaused: boolean
}

interface ConfigStatePayload {
  state: 'config_state'
  config: {
    audioSource: string
    skillsProfile: string
    customPrompt: string
  }
}

export const useAssistantStore = defineStore('assistant', () => {
  const isConnected = ref(false)
  const isPaused = ref(false)
  const interactions = ref<Interaction[]>([])
  const currentInteraction = ref<Interaction | null>(null)
  const sessionsList = ref<SessionMeta[]>([])
  const skillsProfile = ref('frontend')
  const customPrompt = ref('')

  let ws: WebSocket | null = null
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null
  let sessionId: string | null = null

  const browserAudio = ref(false)
  const audio = useBrowserAudio((data) => {
    if (!isPaused.value && ws?.readyState === WebSocket.OPEN)
      ws.send(data)
  })

  function connect() {
    if (ws && ws.readyState !== WebSocket.CLOSED)
      return

    const socket = new WebSocket('ws://127.0.0.1:8765')
    ws = socket

    socket.onopen = () => {
      if (ws !== socket)
        return
      console.log('WS Connected')
      fetchConfig()
      sendCommand('get_session_state')
    }

    socket.onclose = () => {
      if (ws !== socket)
        return
      ws = null
      isConnected.value = false
      audio.stop()
      console.log('WS Disconnected, retrying...')
      if (reconnectTimeout)
        clearTimeout(reconnectTimeout)
      reconnectTimeout = setTimeout(connect, 2000)
    }

    socket.onmessage = (event) => {
      if (ws !== socket)
        return
      try {
        const payload = JSON.parse(event.data)
        handlePayload(payload)
      }
      catch (err) {
        console.error('Failed to parse WS message', err)
      }
    }
  }

  function disconnect() {
    audio.stop()
    isConnected.value = false
    if (ws) {
      ws.onclose = null
      ws.close()
      ws = null
    }
    if (reconnectTimeout)
      clearTimeout(reconnectTimeout)
  }

  function restoreSession(payload: SessionStatePayload) {
    const previous = payload.state === 'session_state' && sessionId === payload.sessionId ? interactions.value : []
    sessionId = payload.sessionId
    currentInteraction.value = null
    interactions.value = payload.history.map(h => ({
      historyId: h.id.toString(),
      id: h.interaction_id || h.id.toString(),
      request: h.user_input,
      response: h.assistant_response,
      state: h.status === 'ok' ? 'success' : 'error',
      timestamp: new Date(`${h.timestamp.replace(' ', 'T')}Z`).getTime(),
      message_type: h.message_type,
      llm_model: h.llm_model,
      tokens_in: h.tokens_in,
      tokens_out: h.tokens_out,
      image: h.image || undefined,
    }))
    for (const pending of payload.pending ?? []) {
      updateInteraction(pending)
    }

    const knownIds = new Set(interactions.value.map(item => item.id))
    for (const item of previous) {
      const isManualRequest = item.message_type === 'user_text' || item.message_type === 'user_image'
      if (isManualRequest && (item.state === 'thinking' || item.interrupted) && !knownIds.has(item.id)) {
        interactions.value.push({
          ...item,
          state: 'error',
          interrupted: true,
          response: 'Не удалось восстановить статус запроса. Его можно отправить повторно.',
        })
      }
    }
  }

  function handlePayload(payload: UIPayload | SessionListPayload | SessionStatePayload | PausedStatePayload | ConfigStatePayload) {
    if (payload.state === 'paused_state') {
      if (isPaused.value !== payload.isPaused)
        audio.reset()
      isPaused.value = payload.isPaused
      return
    }

    if (payload.state === 'config_state') {
      browserAudio.value = payload.config.audioSource === 'browser'
      skillsProfile.value = payload.config.skillsProfile
      customPrompt.value = payload.config.customPrompt
      return
    }

    if (payload.state === 'sessions_list') {
      sessionsList.value = payload.sessions
      return
    }

    if (payload.state === 'session_loaded' || payload.state === 'session_state') {
      if (payload.state === 'session_loaded')
        audio.reset()
      restoreSession(payload)
      if (payload.state === 'session_state')
        isConnected.value = true
      return
    }

    updateInteraction(payload as UIPayload)
  }

  function updateInteraction(standardPayload: UIPayload) {
    if (standardPayload.state === 'sleeping') {
      const targetId = standardPayload.id || currentInteraction.value?.id
      if (targetId) {
        const idx = interactions.value.findIndex(i => i.id === targetId)
        if (idx !== -1) {
          interactions.value.splice(idx, 1)
        }
        if (currentInteraction.value?.id === targetId) {
          currentInteraction.value = null
        }
      }
      return
    }

    let targetInteraction = standardPayload.id ? interactions.value.find(i => i.id === standardPayload.id) : null

    if (!targetInteraction && !standardPayload.id && currentInteraction.value) {
      targetInteraction = currentInteraction.value
    }

    if (!targetInteraction) {
      interactions.value.push({
        id: standardPayload.id || Math.random().toString(36).slice(2),
        response: standardPayload.finalResponse,
        request: standardPayload.text || '',
        state: standardPayload.state,
        action: standardPayload.action,
        timestamp: Date.now(),
        message_type: standardPayload.message_type || 'voice',
        llm_model: standardPayload.llm_model,
        tokens_in: standardPayload.tokens_in,
        tokens_out: standardPayload.tokens_out,
        image: standardPayload.image,
      })
      targetInteraction = interactions.value[interactions.value.length - 1]!
    }
    else {
      if (standardPayload.text)
        targetInteraction.request = standardPayload.text
      targetInteraction.state = standardPayload.state
      targetInteraction.action = standardPayload.action
      if (standardPayload.finalResponse)
        targetInteraction.response = standardPayload.finalResponse
      if (standardPayload.message_type)
        targetInteraction.message_type = standardPayload.message_type
      if (standardPayload.llm_model !== undefined)
        targetInteraction.llm_model = standardPayload.llm_model
      if (standardPayload.tokens_in !== undefined)
        targetInteraction.tokens_in = standardPayload.tokens_in
      if (standardPayload.tokens_out !== undefined)
        targetInteraction.tokens_out = standardPayload.tokens_out
      if (standardPayload.image)
        targetInteraction.image = standardPayload.image
    }

    if (standardPayload.historyId)
      targetInteraction.historyId = standardPayload.historyId

    if (standardPayload.state === 'listening' || standardPayload.state === 'thinking') {
      currentInteraction.value = targetInteraction
    }

    if (standardPayload.state === 'success' || standardPayload.state === 'error') {
      if (currentInteraction.value?.id === targetInteraction.id) {
        currentInteraction.value = null
      }
    }
  }

  function sendCommand(action: string, extra: Record<string, any> = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN)
      return false
    ws.send(JSON.stringify({ action, ...extra }))
    return true
  }

  function startNewSession() {
    sendCommand('new_session')
  }

  function forceCommit() {
    if (browserAudio.value)
      audio.commit()
    else sendCommand('commit')
  }

  function fetchSessions() {
    sendCommand('get_sessions')
  }

  function loadSession(sessionId: string) {
    sendCommand('load_session', { sessionId })
  }

  function removeInteraction(id: string) {
    const index = interactions.value.findIndex(i => i.id === id)
    if (index !== -1) {
      const historyId = interactions.value[index]?.historyId
      interactions.value.splice(index, 1)
      if (currentInteraction.value?.id === id) {
        currentInteraction.value = null
      }
      if (historyId)
        sendCommand('delete_interaction', { id: historyId })
    }
  }

  function togglePause() {
    sendCommand('toggle_pause')
  }

  function deleteSession(sessionId: string) {
    sendCommand('delete_session', { sessionId })
  }

  function sendUserMessage(text: string, image?: string) {
    const id = Math.random().toString(36).slice(2)
    if (!isConnected.value || !sendCommand('user_message', { text, image, id }))
      return false
    interactions.value.push({
      id,
      request: text || 'Изображение',
      state: 'thinking',
      timestamp: Date.now(),
      message_type: image ? 'user_image' : 'user_text',
      image,
    })
    return true
  }

  function retryInteraction(item: Interaction) {
    if (!item.interrupted)
      return
    const text = item.image && item.request === 'Изображение' ? '' : item.request
    if (sendUserMessage(text, item.image))
      removeInteraction(item.id)
  }

  function fetchConfig() {
    sendCommand('get_config')
  }

  function updateConfig(profile: string, customText = '') {
    sendCommand('save_config', { profile, customPrompt: customText })
  }

  return {
    browserAudio,
    capturing: audio.capturing,
    captureError: audio.captureError,
    capturePending: audio.pending,
    toggleCapture: audio.toggleCapture,
    isConnected,
    isPaused,
    interactions,
    currentInteraction,
    sessionsList,
    skillsProfile,
    customPrompt,
    connect,
    disconnect,
    startNewSession,
    forceCommit,
    fetchSessions,
    loadSession,
    removeInteraction,
    togglePause,
    deleteSession,
    sendUserMessage,
    retryInteraction,
    fetchConfig,
    updateConfig,
  }
})
