// Lee y valida el .env (Bun lo carga solo). Es mejor fallar al arrancar que a mitad de una charla.
import { PROVIDERS, isProviderName, type LlmConfig } from './llm'

export type Config = {
  llm: LlmConfig
  openweatherApiKey: string
  agentName: string
}

export class ConfigError extends Error {
  constructor(public readonly missing: string[], problems: string[]) {
    super(problems.join('\n'))
    this.name = 'ConfigError'
  }
}

type Env = Record<string, string | undefined>

const isHttpUrl = (url: string) => /^https?:\/\/\S+$/.test(url)

// Los mensajes nombran variables, nunca sus valores: podrían ser claves.
export const loadConfig = (env: Env): Config => {
  const read = (name: string) => env[name]?.trim() ?? ''
  const problems: string[] = []

  const providerName = (read('LLM_PROVIDER') || 'openai').toLowerCase()
  const provider = isProviderName(providerName) ? providerName : undefined
  const preset = provider && PROVIDERS[provider]
  if (!preset) {
    problems.push(`LLM_PROVIDER "${providerName}" no existe. Usa uno de: ${Object.keys(PROVIDERS).join(', ')}.`)
  }

  const required = [
    ...(preset?.requiresApiKey === false ? [] : ['LLM_API_KEY']),
    'LLM_MODEL',
    'OPENWEATHER_API_KEY',
    ...(preset && !preset.baseUrl ? ['LLM_BASE_URL'] : []),
  ]
  const missing = required.filter((name) => !read(name))
  if (missing.length) {
    problems.push(`Faltan variables en server/.env: ${missing.join(', ')}. Copia .env.example a .env y llénalas.`)
  }

  const baseUrl = read('LLM_BASE_URL') || preset?.baseUrl || ''
  if (baseUrl && !isHttpUrl(baseUrl)) problems.push('LLM_BASE_URL debe empezar con http:// o https://')

  if (problems.length || !provider) throw new ConfigError(missing, problems)

  return {
    llm: { provider, apiKey: read('LLM_API_KEY'), model: read('LLM_MODEL'), baseUrl },
    openweatherApiKey: read('OPENWEATHER_API_KEY'),
    agentName: read('AGENT_NAME'),
  }
}
