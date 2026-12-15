// Adaptador para Chat Completions. Sirve también para cualquier API compatible:
// Groq, OpenRouter, Mistral, DeepSeek, Ollama… (ver catalog.ts).
import type { AssistantMessage, ChatMessage, LlmProvider, ToolCall } from '../types'
import { joinUrl, malformed, type ProviderOptions } from './shared'

const toWireCall = ({ id, type, function: fn }: ToolCall) => ({ id, type, function: { name: fn.name, arguments: fn.arguments } })

// Se arma cada mensaje campo por campo: los datos internos (como signature) no salen.
const toWire = (m: ChatMessage) => {
  switch (m.role) {
    case 'assistant':
      return { role: m.role, content: m.content, ...(m.tool_calls?.length && { tool_calls: m.tool_calls.map(toWireCall) }) }
    case 'tool':
      return { role: m.role, tool_call_id: m.tool_call_id, content: m.content }
    default:
      return { role: m.role, content: m.content }
  }
}

const fromWire = (data: any): AssistantMessage => {
  const message = data?.choices?.[0]?.message
  if (!message) throw malformed('Chat Completions')
  const calls: ToolCall[] = (message.tool_calls ?? []).map(toWireCall)
  return { role: 'assistant', content: message.content ?? null, ...(calls.length && { tool_calls: calls }) }
}

export const createOpenAiProvider = ({ http, apiKey, model, baseUrl }: ProviderOptions): LlmProvider => ({
  async chat(messages, tools) {
    const data = await http.post(joinUrl(baseUrl, '/chat/completions'), {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      body: { model, messages: messages.map(toWire), ...(tools?.length && { tools }) },
    })
    return fromWire(data)
  },
})
