import { LlmError } from '../errors'
import type { JsonHttp } from '../http'
import type { ChatMessage } from '../types'

// Lo que todo adaptador recibe: la configuración resuelta y el transporte compartido.
export type ProviderOptions = {
  http: JsonHttp
  apiKey: string
  model: string
  baseUrl: string
}

export const joinUrl = (base: string, path: string) => base.replace(/\/+$/, '') + path

export const malformed = (provider: string) => new LlmError('upstream', `${provider} respondió sin la forma esperada`)

// El texto de todos los mensajes de sistema (las APIs que lo piden aparte reciben uno solo).
export const systemText = (messages: ChatMessage[]) =>
  messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n')

// Los argumentos de una herramienta como objeto; si el modelo mandó JSON roto, un objeto vacío.
export const parseArgs = (text: string): Record<string, unknown> => {
  try {
    const value = JSON.parse(text || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

export type ConversationMessage = Exclude<ChatMessage, { role: 'system' }>
export type ToolMessage = Extract<ChatMessage, { role: 'tool' }>

// Quita los mensajes de sistema y junta los resultados de herramientas seguidos en un solo grupo:
// Anthropic y Gemini los esperan todos juntos en un único mensaje del usuario.
export const groupToolResults = (messages: ChatMessage[]): (ConversationMessage | ToolMessage[])[] =>
  messages.reduce<(ConversationMessage | ToolMessage[])[]>((out, m) => {
    if (m.role === 'system') return out
    if (m.role !== 'tool') return [...out, m]
    const last = out.at(-1)
    if (Array.isArray(last)) last.push(m)
    else out.push([m])
    return out
  }, [])
