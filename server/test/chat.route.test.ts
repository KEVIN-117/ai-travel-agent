import { describe, expect, test } from 'bun:test'
import { openDb } from '../src/db'
import { createConversationStore } from '../src/db/conversations'
import { createChatRoutes } from '../src/routes/chat'
import { LlmError, type ChatMessage, type LlmErrorCode } from '../src/llm'

type AskInput = { message: string; kind: string; lang: string; conversationId: string; history: ChatMessage[] }
type Ask = (input: AskInput) => Promise<{ text: string; weather?: unknown; messages?: ChatMessage[] }>

// Agente falso: por defecto contesta "hola" y devuelve el turno como lo haría runAgent.
const reply = (text: string, extra: object = {}) => async ({ message }: AskInput) => ({
  text,
  ...extra,
  messages: [{ role: 'user', content: message }, { role: 'assistant', content: text }] as ChatMessage[],
})

const mount = (ask: Ask = reply('hola', { weather: { place: 'Uyuni', temp: 14, desc: 'Cielo claro' } })) => {
  const db = openDb(':memory:')
  const store = createConversationStore(db)
  const asked: AskInput[] = []
  const routes = createChatRoutes({
    store,
    ask: async (input) => {
      asked.push(structuredClone(input))
      return { messages: [], ...(await ask(input)) }
    },
  })
  const get = (path: string) => routes.request(path)
  const post = (body: unknown) =>
    routes.request('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  return { db, store, asked, post, get }
}

const UUID = /^[0-9a-f-]{36}$/

describe('POST /api/chat', () => {
  test('conversación nueva: crea el id, guarda el tipo y responde texto y clima', async () => {
    const { db, asked, post } = mount()
    const res = await post({ conversationId: null, message: '  ¿clima en Uyuni?  ', kind: 'tour' })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      conversationId: expect.stringMatching(UUID),
      text: 'hola',
      weather: { place: 'Uyuni', temp: 14, desc: 'Cielo claro' },
    })
    expect(asked).toEqual([{ message: '¿clima en Uyuni?', kind: 'tour', lang: 'es', conversationId: body.conversationId, history: [] }])
    const row = db.query('SELECT kind FROM conversations WHERE id = $id').get({ id: body.conversationId })
    expect(row).toEqual({ kind: 'tour' })
  })

  test('lang elige el idioma de la respuesta: es (por defecto) o en', async () => {
    const { post, asked } = mount(reply('hi'))
    expect((await post({ message: 'hello', lang: 'en' })).status).toBe(200)
    expect(asked[0].lang).toBe('en')
    const bad = await post({ message: 'hola', lang: 'fr' })
    expect(bad.status).toBe(400)
    expect((await bad.json()).error.code).toBe('invalid_lang')
  })

  test('kind es opcional (flight) y weather se omite si no hay', async () => {
    const { post, asked } = mount(reply('sin clima'))
    const body = await (await post({ message: 'hola' })).json()
    expect(body).not.toHaveProperty('weather')
    expect(asked[0]).toMatchObject({ message: 'hola', kind: 'flight' })
  })

  test('reutiliza una conversación existente', async () => {
    const { post } = mount()
    const first = await (await post({ message: 'uno' })).json()
    const second = await (await post({ conversationId: first.conversationId, message: 'dos' })).json()
    expect(second.conversationId).toBe(first.conversationId)
  })

  test('un id desconocido abre una conversación nueva', async () => {
    const { post } = mount()
    const body = await (await post({ conversationId: 'no-existe', message: 'hola' })).json()
    expect(body.conversationId).not.toBe('no-existe')
    expect(body.conversationId).toMatch(UUID)
  })

  const invalid: [string, unknown, string][] = [
    ['mensaje vacío', { message: '   ' }, 'invalid_message'],
    ['sin mensaje', {}, 'invalid_message'],
    ['mensaje que no es texto', { message: 5 }, 'invalid_message'],
    ['más de 2000 caracteres', { message: 'a'.repeat(2001) }, 'message_too_long'],
    ['kind desconocido', { message: 'hola', kind: 'cruise' }, 'invalid_kind'],
    ['cuerpo que no es JSON', '{nope', 'invalid_json'],
  ]
  for (const [name, body, code] of invalid) {
    test(`${name} → 400 ${code} sin llamar al agente`, async () => {
      const { post, asked } = mount()
      const res = await post(body)
      expect(res.status).toBe(400)
      expect((await res.json()).error.code).toBe(code)
      expect(asked).toHaveLength(0)
    })
  }

  test('2000 caracteres justos sí se aceptan', async () => {
    const { post } = mount()
    expect((await post({ message: 'a'.repeat(2000) })).status).toBe(200)
  })

  const llmFailures: [LlmErrorCode, number, string][] = [
    ['auth', 502, 'No pude conectarme al modelo.'],
    ['bad_request', 502, 'No pude conectarme al modelo.'],
    ['rate_limited', 503, 'Estoy con mucha demanda, intenta en un momento.'],
    ['upstream', 503, 'Estoy con mucha demanda, intenta en un momento.'],
    ['not_configured', 503, 'El agente todavía no está configurado.'],
    ['unreachable', 503, 'No pude conectarme al modelo. Revisa la conexión e intenta en un momento.'],
  ]
  for (const [code, status, message] of llmFailures) {
    test(`LlmError ${code} → ${status} con una frase amable`, async () => {
      const { post } = mount(async () => { throw new LlmError(code, 'detalle interno') })
      const res = await post({ message: 'hola' })
      expect(res.status).toBe(status)
      expect(await res.json()).toEqual({ error: { code, message } })
    })
  }

  test('error inesperado → 500 sin detalles', async () => {
    const { post } = mount(async () => { throw new Error('sk-secreto') })
    const res = await post({ message: 'hola' })
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('secreto')
  })
})

describe('historial', () => {
  test('guarda cada turno y se lo pasa al agente en el siguiente mensaje', async () => {
    const { post, asked } = mount()
    const { conversationId } = await (await post({ message: 'voy a Sucre' })).json()
    await post({ conversationId, message: '¿y el clima?' })

    expect(asked[1].history).toEqual([
      { role: 'user', content: 'voy a Sucre' },
      { role: 'assistant', content: 'hola' },
    ])
  })

  test('si el agente falla no se guarda nada', async () => {
    let fail = false
    const { post, asked } = mount(async (input) => {
      if (fail) throw new LlmError('upstream', 'x')
      return reply('ok')(input)
    })
    const { conversationId } = await (await post({ message: 'uno' })).json()
    fail = true
    await post({ conversationId, message: 'perdido' })
    fail = false
    await post({ conversationId, message: 'tres' })
    expect(asked[2].history.map((m) => m.content)).toEqual(['uno', 'ok'])
  })
})

describe('GET /api/conversations/:id/messages', () => {
  test('devuelve las burbujas de user y assistant para recargar el chat', async () => {
    const { post, get } = mount(async ({ message }) => ({
      text: 'En Sucre hay 20 °C.',
      messages: [
        { role: 'user', content: message },
        { role: 'assistant', content: null, tool_calls: [{ id: 'c', type: 'function', function: { name: 'get_weather', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'c', content: '{}' },
        { role: 'assistant', content: 'En Sucre hay 20 °C.' },
      ],
    }))
    const { conversationId } = await (await post({ message: '¿clima en Sucre?' })).json()

    const res = await get(`/conversations/${conversationId}/messages`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.map(({ role, content }: any) => ({ role, content }))).toEqual([
      { role: 'user', content: '¿clima en Sucre?' },
      { role: 'assistant', content: 'En Sucre hay 20 °C.' },
    ])
    expect(body[0]).toHaveProperty('createdAt')
  })

  test('conversación desconocida → 404', async () => {
    const { get } = mount()
    const res = await get('/conversations/no-existe/messages')
    expect(res.status).toBe(404)
    expect((await res.json()).error.code).toBe('conversation_not_found')
  })
})
