import { describe, expect, test } from 'bun:test'
import { PROVIDERS, type ProviderName } from '../../src/llm/catalog'
import { createLlmProvider } from '../../src/llm/factory'

// Respuesta mínima válida para cada protocolo.
const REPLY = {
  openai: { choices: [{ message: { role: 'assistant', content: 'ok' } }] },
  anthropic: { content: [{ type: 'text', text: 'ok' }] },
  gemini: { candidates: [{ content: { parts: [{ text: 'ok' }] } }] },
}

const recordingFetch = (respond: (n: number) => Response) => {
  const urls: string[] = []
  const fn = (async (url: string) => {
    urls.push(String(url))
    return respond(urls.length)
  }) as unknown as typeof fetch
  return { fn, urls }
}

const EXPECTED_URL: Record<ProviderName, string> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models/m:generateContent',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/v1/chat/completions',
  xai: 'https://api.x.ai/v1/chat/completions',
  ollama: 'http://localhost:11434/v1/chat/completions',
  'openai-compatible': 'https://mi-servidor.example/v1/chat/completions',
}

describe('createLlmProvider', () => {
  for (const name of Object.keys(PROVIDERS) as ProviderName[]) {
    test(`${name} usa el protocolo ${PROVIDERS[name].protocol} contra su URL`, async () => {
      const preset = PROVIDERS[name]
      const { fn, urls } = recordingFetch(() => Response.json(REPLY[preset.protocol]))
      const baseUrl = preset.baseUrl ?? 'https://mi-servidor.example/v1'
      const llm = createLlmProvider({ provider: name, apiKey: 'k', model: 'm', baseUrl }, { fetch: fn })
      expect(await llm.chat([{ role: 'user', content: 'hola' }])).toEqual({ role: 'assistant', content: 'ok' })
      expect(urls).toEqual([EXPECTED_URL[name]])
    })
  }

  test('el proveedor que entrega ya viene con un reintento', async () => {
    const { fn, urls } = recordingFetch((n) => (n === 1 ? new Response('', { status: 429 }) : Response.json(REPLY.anthropic)))
    const waits: number[] = []
    const llm = createLlmProvider(
      { provider: 'anthropic', apiKey: 'k', model: 'm', baseUrl: PROVIDERS.anthropic.baseUrl! },
      { fetch: fn, sleep: async (ms) => { waits.push(ms) } },
    )
    expect((await llm.chat([{ role: 'user', content: 'hola' }])).content).toBe('ok')
    expect(urls).toHaveLength(2)
    expect(waits).toEqual([1000])
  })
})

describe('catálogo', () => {
  test('solo los servidores locales o propios pueden ir sin clave', () => {
    const keyless = Object.entries(PROVIDERS).filter(([, p]) => !p.requiresApiKey).map(([n]) => n)
    expect(keyless.sort()).toEqual(['ollama', 'openai-compatible'])
  })

  test('openai-compatible no trae URL: hay que darla', () => {
    expect(PROVIDERS['openai-compatible'].baseUrl).toBeUndefined()
  })
})
