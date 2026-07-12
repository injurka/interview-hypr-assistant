export type LlmProvider = 'openai' | 'ollama'
export type SttProvider = 'openai' | 'groq' | 'none'

export interface LlmConfig {
  provider: LlmProvider
  apiKey: string
  apiUrl: string
  model: string
}

export interface SttConfig {
  provider: SttProvider
  apiKey: string
  apiUrl: string
  model: string
}

export interface Config {
  uiMode?: 'native' | 'external'
  llm: LlmConfig
  stt?: SttConfig
}

export interface VoskResult {
  text?: string
  partial?: string
}

export type UIState = 'sleeping' | 'listening' | 'thinking' | 'executing' | 'success' | 'error'

export interface UIPayload {
  id?: string
  state: UIState
  text?: string
  action?: string
  finalResponse?: string
}

export type MessageRole = 'system' | 'user' | 'assistant'

export interface ChatMessage {
  role: MessageRole
  content: string | null
  name?: string
}

export interface LlmResponse {
  choices: {
    message: ChatMessage
  }[]
}
