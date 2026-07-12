import type { ChatMessage, Config, LlmResponse } from '../types'
import { defaultSystemPrompt } from '../config/prompts'

export async function processCommandWithLLM(
  userText: string,
  history: ChatMessage[],
  config: Config,
): Promise<string> {
  const systemPrompt = defaultSystemPrompt

  const apiUrl = config.llm.provider === 'ollama'
    ? (config.llm.apiUrl.endsWith('/v1') ? config.llm.apiUrl : `${config.llm.apiUrl}/v1`)
    : config.llm.apiUrl

  const endpoint = `${apiUrl}/chat/completions`
  const headers = {
    'Content-Type': 'application/json',
    ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}),
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: userText },
  ]

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.llm.model,
      messages,
    }),
  })

  if (!res.ok)
    throw new Error(`API Error: ${res.status} ${res.statusText}`)

  const data = await res.json() as LlmResponse
  const message = data.choices[0]!.message

  return message.content || 'Готово'
}
