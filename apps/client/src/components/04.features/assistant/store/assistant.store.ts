/* eslint-disable no-console */
import { defineStore } from 'pinia'
import { ref } from 'vue'

export type UIState = 'sleeping' | 'listening' | 'thinking' | 'executing' | 'success' | 'error'

export interface UIPayload {
  id?: string
  state: UIState
  text?: string
  action?: string
  finalResponse?: string
}

export interface Interaction {
  id: string
  request: string
  response?: string
  state: UIState
  action?: string
  timestamp: number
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

interface SessionLoadedPayload {
  state: 'session_loaded'
  history: {
    id: number
    user_input: string
    assistant_response: string
    status: string
    timestamp: string
  }[]
}

interface PausedStatePayload {
  state: 'paused_state'
  isPaused: boolean
}

export const useAssistantStore = defineStore('assistant', () => {
  const isConnected = ref(false)
  const isPaused = ref(false)
  const interactions = ref<Interaction[]>([])
  const currentInteraction = ref<Interaction | null>(null)
  const sessionsList = ref<SessionMeta[]>([])

  let ws: WebSocket | null = null
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null

  function connect() {
    if (ws && ws.readyState !== WebSocket.CLOSED)
      return

    ws = new WebSocket('ws://localhost:8765')

    ws.onopen = () => {
      isConnected.value = true
      console.log('WS Connected')
    }

    ws.onclose = () => {
      isConnected.value = false
      console.log('WS Disconnected, retrying...')
      if (reconnectTimeout)
        clearTimeout(reconnectTimeout)
      reconnectTimeout = setTimeout(connect, 2000)
    }

    ws.onmessage = (event) => {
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
    if (ws) {
      ws.close()
      ws = null
    }
    if (reconnectTimeout)
      clearTimeout(reconnectTimeout)
  }

  function handlePayload(payload: UIPayload | SessionListPayload | SessionLoadedPayload | PausedStatePayload) {
    if (payload.state === 'paused_state') {
      isPaused.value = payload.isPaused
      return
    }

    if (payload.state === 'sessions_list') {
      sessionsList.value = payload.sessions
      return
    }

    if (payload.state === 'session_loaded') {
      interactions.value = payload.history.map(h => ({
        id: h.id.toString(),
        request: h.user_input,
        response: h.assistant_response,
        state: h.status === 'ok' ? 'success' : 'error',
        timestamp: new Date(h.timestamp).getTime(),
      }))
      currentInteraction.value = null
      return
    }

    const standardPayload = payload as UIPayload

    if (standardPayload.state === 'sleeping') {
      const target = standardPayload.id ? interactions.value.find(i => i.id === standardPayload.id) : currentInteraction.value
      if (target) {
        target.state = 'sleeping'
      }
      if (!standardPayload.id || currentInteraction.value?.id === standardPayload.id) {
        currentInteraction.value = null
      }
      return
    }

    let targetInteraction = standardPayload.id ? interactions.value.find(i => i.id === standardPayload.id) : null

    if (!targetInteraction && !standardPayload.id && currentInteraction.value) {
        targetInteraction = currentInteraction.value;
    }

    if (!targetInteraction) {
      interactions.value.push({
        id: standardPayload.id || Math.random().toString(36).slice(2),
        request: standardPayload.text || '',
        state: standardPayload.state,
        action: standardPayload.action,
        timestamp: Date.now(),
      })
      targetInteraction = interactions.value[interactions.value.length - 1]
    }
    else {
      if (standardPayload.text)
        targetInteraction.request = standardPayload.text
      targetInteraction.state = standardPayload.state
      if (standardPayload.action)
        targetInteraction.action = standardPayload.action
      if (standardPayload.finalResponse)
        targetInteraction.response = standardPayload.finalResponse
    }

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
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ action, ...extra }))
    }
  }

  function startNewSession() {
    interactions.value = []
    currentInteraction.value = null
    sendCommand('new_session')
  }

  function forceCommit() {
    sendCommand('commit')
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
      interactions.value.splice(index, 1)
      if (currentInteraction.value?.id === id) {
        currentInteraction.value = null
      }
    }
  }

  function togglePause() {
    sendCommand('toggle_pause')
  }

  return {
    isConnected,
    isPaused,
    interactions,
    currentInteraction,
    sessionsList,
    connect,
    disconnect,
    startNewSession,
    forceCommit,
    fetchSessions,
    loadSession,
    removeInteraction,
    togglePause,
  }
})
