// Adaptador para la Messages API de Anthropic (Claude).
import type { AssistantMessage, ChatMessage, LlmProvider, ToolCall, ToolDefinition } from '../types'
import { groupToolResults, joinUrl, malformed, parseArgs, systemText, type ProviderOptions } from './shared'

const API_VERSION = '2023-06-01'
const MAX_TOKENS = 1024

const toWireTool = ({ function: fn }: ToolDefinition) => ({
  name: fn.name,
  description: fn.description,
  input_schema: fn.parameters,
})

const toWireAssistant = (m: Extract<ChatMessage, { role: 'assistant' }>) => {
  if (!m.tool_calls?.length) return { role: 'assistant', content: m.content ?? '' }
  return {
    role: 'assistant',
    content: [
      ...(m.content ? [{ type: 'text', text: m.content }] : []),
      ...m.tool_calls.map((c) => ({ type: 'tool_use', id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) })),
    ],
  }
}

// Los resultados de herramientas viajan como bloques tool_result dentro de UN mensaje del usuario.
const toWireMessages = (messages: ChatMessage[]) =>
  groupToolResults(messages).map((item) => {
    if (Array.isArray(item)) {
      return { role: 'user', content: item.map((t) => ({ type: 'tool_result', tool_use_id: t.tool_call_id, content: t.content })) }
    }
    return item.role === 'assistant' ? toWireAssistant(item) : { role: 'user', content: item.content }
  })

const fromWire = (data: any): AssistantMessage => {
  if (!Array.isArray(data?.content)) throw malformed('Anthropic')
  const text = data.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('')
  const calls: ToolCall[] = data.content
    .filter((b: any) => b.type === 'tool_use')
    .map((b: any) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }))
  return { role: 'assistant', content: text || null, ...(calls.length && { tool_calls: calls }) }
}

export const createAnthropicProvider = ({ http, apiKey, model, baseUrl }: ProviderOptions): LlmProvider => ({
  async chat(messages, tools) {
    const system = systemText(messages)
    const data = await http.post(joinUrl(baseUrl, '/messages'), {
      headers: { 'x-api-key': apiKey, 'anthropic-version': API_VERSION },
      body: {
        model,
        max_tokens: MAX_TOKENS,
        ...(system && { system }),
        messages: toWireMessages(messages),
        ...(tools?.length && { tools: tools.map(toWireTool) }),
      },
    })
    return fromWire(data)
  },
})
