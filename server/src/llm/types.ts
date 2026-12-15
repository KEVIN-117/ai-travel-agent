// Formato interno de los mensajes: el mismo que se guarda en SQLite.
// Cada proveedor lo traduce al formato de su API (ver providers/).

export type ToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string } // arguments es texto JSON
  // Dato opaco que algunos proveedores exigen recibir de vuelta (p. ej. el thoughtSignature de Gemini).
  signature?: string
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export type AssistantMessage = Extract<ChatMessage, { role: 'assistant' }>

export type ToolDefinition = {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

// La única dependencia que el agente tiene de un modelo de lenguaje (Strategy).
export interface LlmProvider {
  chat(messages: ChatMessage[], tools?: ToolDefinition[]): Promise<AssistantMessage>
}
