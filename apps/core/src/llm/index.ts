import type { ChatMessage, ChatMessageContentPart, Config, LlmResponse } from '../types'
import { getSystemPrompt } from '../config/prompts'

export async function processCommandWithLLM(
  userText: string | ChatMessageContentPart[],
  history: ChatMessage[],
  config: Config,
): Promise<{ text: string, model: string | null, tokensIn: number | null, tokensOut: number | null }> {
  if (config.llm.apiUrl === 'https://aihubmix.com/v1' && (!config.llm.apiKey?.trim() || config.llm.apiKey === '...'))
    throw new Error('Внесите ключ AIHubMix в llm.apiKey в apps/core/config.json и перезапустите ядро')

  const systemPrompt = getSystemPrompt(config.skillsProfile, config.customPrompt)

  const base = config.llm.apiUrl.replace(/\/+$/, '')
  const apiUrl = config.llm.provider === 'ollama' && !base.endsWith('/v1') ? `${base}/v1` : base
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
    signal: AbortSignal.timeout(180000),
    headers,
    body: JSON.stringify({
      model: config.llm.model,
      messages,
    }),
  })

  if (!res.ok)
    throw new Error(`API Error: ${res.status} ${res.statusText}`)

  const data = await res.json() as LlmResponse
  const message = data.choices?.[0]?.message
  if (!message)
    throw new Error('LLM не вернула сообщение')

  let textContent = ''
  if (typeof message.content === 'string') {
    textContent = message.content
  }
  else if (Array.isArray(message.content)) {
    textContent = message.content.find(c => c.type === 'text')?.text || ''
  }

  if (!textContent.trim())
    throw new Error('LLM вернула пустой ответ')

  return {
    text: textContent,
    model: data.model || config.llm.model || null,
    tokensIn: data.usage?.prompt_tokens ?? null,
    tokensOut: data.usage?.completion_tokens ?? null,
  }
}
