// API pública del módulo: el resto del servidor importa solo desde aquí.
export { PROVIDERS, isProviderName, type ProviderName } from './catalog'
export { LlmError, type LlmErrorCode } from './errors'
export { createLlmProvider, type LlmConfig } from './factory'
export type { AssistantMessage, ChatMessage, LlmProvider, ToolCall, ToolDefinition } from './types'
