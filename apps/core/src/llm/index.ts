import type { ChatMessage, ChatMessageContentPart, Config, LlmResponse } from '../types'
import { getSystemPrompt } from '../config/prompts'

export async function processCommandWithLLM(
  userText: string | ChatMessageContentPart[],
  history: ChatMessage[],
  config: Config,
): Promise<{ text: string, model: string | null, tokensIn: number | null, tokensOut: number | null }> {
  const systemPrompt = getSystemPrompt(config.skillsProfile, config.customPrompt)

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

  let textContent = ''
  if (typeof message.content === 'string') {
    textContent = message.content
  }
  else if (Array.isArray(message.content)) {
    textContent = message.content.find(c => c.type === 'text')?.text || 'Готово'
  }

  return {
    text: textContent || 'Готово',
    model: data.model || config.llm.model || null,
    tokensIn: data.usage?.prompt_tokens ?? null,
    tokensOut: data.usage?.completion_tokens ?? null,
  }
}
