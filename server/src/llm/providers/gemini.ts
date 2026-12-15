// Adaptador para generateContent de la API de Gemini (Google).
import type { AssistantMessage, ChatMessage, LlmProvider, ToolCall, ToolDefinition } from '../types'
import { groupToolResults, joinUrl, malformed, parseArgs, systemText, type ProviderOptions } from './shared'

const toWireTools = (tools: ToolDefinition[]) => [
  {
    functionDeclarations: tools.map(({ function: fn }) => ({
      name: fn.name,
      description: fn.description,
      parameters: fn.parameters,
    })),
  },
]

// functionResponse.response debe ser un objeto JSON.
const toResponseObject = (content: string): Record<string, unknown> => {
  try {
    const value = JSON.parse(content)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : { result: value }
  } catch {
    return { result: content }
  }
}

const toWireCall = (c: ToolCall) => ({
  functionCall: { name: c.function.name, args: parseArgs(c.function.arguments) },
  ...(c.signature && { thoughtSignature: c.signature }), // Gemini exige recibirlo de vuelta
})

// Gemini identifica cada respuesta por el NOMBRE de la función, así que se recuerda id → nombre.
const toWireContents = (messages: ChatMessage[]) => {
  const nameById = new Map<string, string>()

  return groupToolResults(messages).map((item) => {
    if (Array.isArray(item)) {
      return {
        role: 'user',
        parts: item.map((t) => ({
          functionResponse: { name: nameById.get(t.tool_call_id) ?? 'unknown', response: toResponseObject(t.content) },
        })),
      }
    }
    if (item.role === 'assistant') {
      item.tool_calls?.forEach((c) => nameById.set(c.id, c.function.name))
      return { role: 'model', parts: [...(item.content ? [{ text: item.content }] : []), ...(item.tool_calls ?? []).map(toWireCall)] }
    }
    return { role: 'user', parts: [{ text: item.content }] }
  })
}

const fromWire = (data: any): AssistantMessage => {
  const candidate = data?.candidates?.[0]
  if (!candidate) throw malformed('Gemini')
  const parts: any[] = candidate.content?.parts ?? []
  const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('')
  const calls: ToolCall[] = parts
    .filter((p) => p.functionCall)
    .map((p) => ({
      id: p.functionCall.id ?? `call_${crypto.randomUUID()}`, // Gemini no siempre da un id
      type: 'function',
      function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args ?? {}) },
      ...(p.thoughtSignature && { signature: p.thoughtSignature }),
    }))
  return { role: 'assistant', content: text || null, ...(calls.length && { tool_calls: calls }) }
}

export const createGeminiProvider = ({ http, apiKey, model, baseUrl }: ProviderOptions): LlmProvider => ({
  async chat(messages, tools) {
    const system = systemText(messages)
    const data = await http.post(joinUrl(baseUrl, `/models/${encodeURIComponent(model)}:generateContent`), {
      headers: { 'x-goog-api-key': apiKey },
      body: {
        ...(system && { systemInstruction: { parts: [{ text: system }] } }),
        contents: toWireContents(messages),
        ...(tools?.length && { tools: toWireTools(tools) }),
      },
    })
    return fromWire(data)
  },
})
