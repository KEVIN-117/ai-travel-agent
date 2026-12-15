import { PROVIDERS, type Protocol, type ProviderName } from './catalog'
import { createJsonHttp } from './http'
import { createAnthropicProvider } from './providers/anthropic'
import { createGeminiProvider } from './providers/gemini'
import { createOpenAiProvider } from './providers/openai'
import type { ProviderOptions } from './providers/shared'
import { withRetry } from './retry'
import type { LlmProvider } from './types'

// Configuración ya validada y resuelta (ver config.ts): baseUrl siempre tiene valor.
export type LlmConfig = {
  provider: ProviderName
  apiKey: string
  model: string
  baseUrl: string
}

type FactoryDeps = {
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<unknown>
  timeoutMs?: number
}

// Un adaptador por protocolo; los proveedores del catálogo eligen uno.
const ADAPTERS: Record<Protocol, (options: ProviderOptions) => LlmProvider> = {
  openai: createOpenAiProvider,
  anthropic: createAnthropicProvider,
  gemini: createGeminiProvider,
}

// Factory: arma el proveedor que pide la configuración, con transporte y reintento ya puestos.
export const createLlmProvider = ({ provider, apiKey, model, baseUrl }: LlmConfig, deps: FactoryDeps = {}): LlmProvider => {
  const adapter = ADAPTERS[PROVIDERS[provider].protocol]
  const http = createJsonHttp({ fetch: deps.fetch, timeoutMs: deps.timeoutMs })
  return withRetry(adapter({ http, apiKey, model, baseUrl }), { sleep: deps.sleep })
}
