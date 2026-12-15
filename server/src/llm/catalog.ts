// Catálogo de proveedores: solo datos. Cada uno dice qué protocolo habla y dónde.
// Agregar un proveedor compatible con Chat Completions es agregar una línea aquí (abierto/cerrado).

export type Protocol = 'openai' | 'anthropic' | 'gemini'

export type ProviderPreset = {
  protocol: Protocol
  baseUrl?: string // sin valor: LLM_BASE_URL es obligatoria
  requiresApiKey: boolean
}

const PRESETS = {
  openai: { protocol: 'openai', baseUrl: 'https://api.openai.com/v1', requiresApiKey: true },
  anthropic: { protocol: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', requiresApiKey: true },
  gemini: { protocol: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', requiresApiKey: true },
  groq: { protocol: 'openai', baseUrl: 'https://api.groq.com/openai/v1', requiresApiKey: true },
  openrouter: { protocol: 'openai', baseUrl: 'https://openrouter.ai/api/v1', requiresApiKey: true },
  mistral: { protocol: 'openai', baseUrl: 'https://api.mistral.ai/v1', requiresApiKey: true },
  deepseek: { protocol: 'openai', baseUrl: 'https://api.deepseek.com/v1', requiresApiKey: true },
  xai: { protocol: 'openai', baseUrl: 'https://api.x.ai/v1', requiresApiKey: true },
  ollama: { protocol: 'openai', baseUrl: 'http://localhost:11434/v1', requiresApiKey: false },
  'openai-compatible': { protocol: 'openai', requiresApiKey: false },
} satisfies Record<string, ProviderPreset>

export type ProviderName = keyof typeof PRESETS

export const PROVIDERS: Readonly<Record<ProviderName, ProviderPreset>> = PRESETS

export const isProviderName = (name: string): name is ProviderName => Object.hasOwn(PROVIDERS, name)
