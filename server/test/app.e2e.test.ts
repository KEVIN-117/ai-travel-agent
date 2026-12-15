// De punta a punta: la app completa con el LLM y OpenWeatherMap simulados en un solo fetch falso.
// El mismo escenario corre con OpenAI, Anthropic y Gemini: entre uno y otro solo cambia la configuración.
import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import type { Config } from '../src/config'
import { openDb } from '../src/db'
import { PROVIDERS, type ProviderName } from '../src/llm'

// Un servidor falso por protocolo. Si el último mensaje es del usuario, pide get_weather;
// si es el resultado de la herramienta, contesta con la temperatura que recibió.
type FakeServer = {
  respond: (body: any) => unknown
  system: (body: any) => string
  toolCount: (body: any) => number
}

const SERVERS: Record<'openai' | 'anthropic' | 'gemini', FakeServer> = {
  openai: {
    respond: (body) => {
      const last = body.messages.at(-1)
      const message = last.role === 'tool'
        ? { role: 'assistant', content: `Clima: ${JSON.parse(last.content).temp} °C.` }
        : { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Sucre, BO"}' } }] }
      return { choices: [{ message }] }
    },
    system: (body) => body.messages[0].content,
    toolCount: (body) => body.tools.length,
  },
  anthropic: {
    respond: (body) => {
      const result = [body.messages.at(-1).content].flat().find((b: any) => b?.type === 'tool_result')
      return result
        ? { content: [{ type: 'text', text: `Clima: ${JSON.parse(result.content).temp} °C.` }], stop_reason: 'end_turn' }
        : { content: [{ type: 'tool_use', id: 'toolu_1', name: 'get_weather', input: { place: 'Sucre, BO' } }], stop_reason: 'tool_use' }
    },
    system: (body) => body.system,
    toolCount: (body) => body.tools.length,
  },
  gemini: {
    respond: (body) => {
      const result = body.contents.at(-1).parts.find((p: any) => p.functionResponse)
      const parts = result
        ? [{ text: `Clima: ${result.functionResponse.response.temp} °C.` }]
        : [{ functionCall: { name: 'get_weather', args: { place: 'Sucre, BO' } }, thoughtSignature: 'sig' }]
      return { candidates: [{ content: { role: 'model', parts } }] }
    },
    system: (body) => body.systemInstruction.parts[0].text,
    toolCount: (body) => body.tools[0].functionDeclarations.length,
  },
}

const OWM: Record<string, unknown> = {
  '/geo/1.0/direct': [{ name: 'Sucre', lat: -19.04, lon: -65.26, country: 'BO' }],
  '/data/2.5/weather': { main: { temp: 20.2, humidity: 40 }, weather: [{ description: 'cielo claro' }] },
  '/data/2.5/forecast': { city: { timezone: -14400 }, list: [] },
}

const setup = (provider: ProviderName = 'openai') => {
  const { protocol, baseUrl } = PROVIDERS[provider]
  const llmHost = new URL(baseUrl!).host
  const server = SERVERS[protocol]
  const config: Config = {
    llm: { provider, apiKey: 'sk-test', model: 'modelo-x', baseUrl: baseUrl! },
    openweatherApiKey: 'owm-test',
    agentName: 'Wayra',
  }
  const net = { online: true }
  const requests: { url: URL; body?: any }[] = []
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    requests.push({ url, body })
    if (!net.online) throw new TypeError('fetch failed')
    if (url.host === llmHost) return Response.json(server.respond(body))
    return Response.json(OWM[url.pathname])
  }) as unknown as typeof globalThis.fetch

  const db = openDb(':memory:')
  const app = createApp({ config, db, fetch, sleep: async () => {} })
  const llmRequests = () => requests.filter((r) => r.url.host === llmHost)
  const chat = (body: object) =>
    app.request('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { app, db, net, requests, chat, server, llmRequests }
}

for (const provider of ['openai', 'anthropic', 'gemini'] as const) {
  describe(`el agente de punta a punta con ${provider}`, () => {
    test('«¿qué clima hay en Sucre?» responde con la tarjeta de clima real', async () => {
      const { chat, server, llmRequests } = setup(provider)
      const res = await chat({ message: '¿qué clima hay en Sucre?', kind: 'tour' })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        conversationId: expect.any(String),
        text: 'Clima: 20 °C.',
        weather: { place: 'Sucre', temp: 20, desc: 'Cielo claro', humidity: 40 },
      })

      // El modelo recibió el nombre del agente y las tres herramientas; nunca vio la clave de OpenWeatherMap.
      const [first] = llmRequests()
      expect(server.system(first.body)).toContain('Te llamas Wayra.')
      expect(server.system(first.body)).toContain('Responde siempre en español')
      expect(server.toolCount(first.body)).toBe(3)
      expect(JSON.stringify(llmRequests().map((r) => r.body))).not.toContain('owm-test')
    })

    test('con lang=en el modelo recibe la orden de responder en inglés', async () => {
      const { chat, server, llmRequests } = setup(provider)
      expect((await chat({ message: 'weather in Sucre?', lang: 'en' })).status).toBe(200)
      expect(server.system(llmRequests()[0].body)).toContain('Responde siempre en inglés (English)')
    })

    test('recargar la página mantiene la conversación, y el historial sigue sirviendo al modelo', async () => {
      const { app, chat } = setup(provider)
      const { conversationId } = await (await chat({ message: '¿qué clima hay en Sucre?' })).json()
      const second = await chat({ conversationId, message: '¿y mañana?' })
      expect(second.status).toBe(200)

      const res = await app.request(`/api/conversations/${conversationId}/messages`)
      expect((await res.json()).map((m: any) => m.content)).toEqual([
        '¿qué clima hay en Sucre?', 'Clima: 20 °C.', '¿y mañana?', 'Clima: 20 °C.',
      ])
    })

    test('sin red: un mensaje amable, tras un solo reintento, y nada guardado', async () => {
      const { chat, net, app, llmRequests } = setup(provider)
      net.online = false
      const res = await chat({ message: '¿qué clima hay en Sucre?' })
      expect(res.status).toBe(503)
      expect(await res.json()).toEqual({
        error: { code: 'unreachable', message: 'No pude conectarme al modelo. Revisa la conexión e intenta en un momento.' },
      })
      expect(llmRequests()).toHaveLength(2)

      net.online = true
      const ok = await (await chat({ message: 'hola' })).json()
      const history = await (await app.request(`/api/conversations/${ok.conversationId}/messages`)).json()
      expect(history[0].content).toBe('hola')
    })
  })
}

describe('la app', () => {
  test('GET /api/health', async () => {
    expect(await (await setup().app.request('/api/health')).json()).toEqual({ ok: true })
  })

  test('sirve la UI en /', async () => {
    const res = await setup().app.request('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('id="composer"')
  })

  test('sirve los módulos JS de la UI como JavaScript (si no, el navegador no los carga)', async () => {
    const { app } = setup()
    for (const file of ['/app.js', '/explore.js', '/markdown.js', '/trips.js', '/agent.js', '/i18n.js', '/router.js', '/chat.js']) {
      const res = await app.request(file)
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type')).toMatch(/javascript/)
    }
    expect(await (await app.request('/')).text()).toContain('<script type="module" src="app.js">')
  })

  test('una ruta /api desconocida responde 404 con la forma de error común', async () => {
    const res = await setup().app.request('/api/nada')
    expect(res.status).toBe(404)
    expect((await res.json()).error.code).toBe('not_found')
  })

  test('un error no previsto responde 500 con la forma de error común', async () => {
    const { app, db } = setup()
    db.close() // cualquier consulta lanza
    const res = await app.request('/api/packages')
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: { code: 'internal_error', message: 'Algo falló, intenta de nuevo.' } })
  })
})
