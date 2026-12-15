// Cliente del chat (ui/chat.js): habla con POST /api/chat y recuerda la conversación, sin DOM.
import { describe, expect, test } from 'bun:test'
import { createChatClient } from '../../ui/chat.js'

type Reply = Response | Error | (() => Promise<Response>)
const fakeFetch = (replies: Reply[]) => {
  const calls: { url: string; body?: any }[] = []
  const fn = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const r = replies.shift()!
    if (r instanceof Error) throw r
    return typeof r === 'function' ? r() : r
  }
  return { fn: fn as unknown as typeof fetch, calls }
}
const setup = (replies: Reply[], storage: Record<string, string> = {}) => {
  const f = fakeFetch(replies)
  return { chat: createChatClient({ fetch: f.fn, storage }), calls: f.calls, storage }
}
const OK = (body: unknown, status = 200) => Response.json(body, { status })

describe('send', () => {
  test('envía mensaje, tipo, idioma y conversación; guarda el id que devuelve el servidor', async () => {
    const { chat, calls, storage } = setup([OK({ conversationId: 'c1', text: 'Hola' }), OK({ conversationId: 'c1', text: 'Otra' })])
    expect(await chat.send({ text: 'hola', kind: 'tour', lang: 'en' })).toEqual({ conversationId: 'c1', text: 'Hola' })
    expect(calls[0]).toEqual({ url: '/api/chat', body: { conversationId: null, message: 'hola', kind: 'tour', lang: 'en' } })
    expect(storage.convId).toBe('c1')
    await chat.send({ text: 'y mañana?', kind: 'tour', lang: 'en' })
    expect(calls[1].body.conversationId).toBe('c1')
  })

  test('un error del servidor se muestra en el idioma de la UI, sin tocar la conversación', async () => {
    const { chat, storage } = setup([OK({ error: { code: 'rate_limited', message: 'Estoy con mucha demanda…' } }, 503)], { convId: 'c1' })
    expect(await chat.send({ text: 'hola', kind: 'tour', lang: 'en' })).toEqual({ text: 'I’m getting a lot of requests, try again in a moment.' })
    expect(storage.convId).toBe('c1')
  })

  test('sin red → mensaje de conexión', async () => {
    const { chat } = setup([new TypeError('Failed to fetch')])
    expect((await chat.send({ text: 'hola', kind: 'tour', lang: 'es' })).text).toContain('No pude conectarme con el servidor')
  })

  test('una respuesta que llega después de «nueva conversación» no revive la anterior', async () => {
    let answer!: (r: Response) => void
    const { chat, storage } = setup([() => new Promise<Response>((r) => { answer = r })], { convId: 'vieja' })
    const pending = chat.send({ text: 'hola', kind: 'tour', lang: 'es' })
    chat.newConversation()
    expect(storage.convId).toBeUndefined()
    answer(OK({ conversationId: 'vieja', text: 'tarde' }))
    await pending
    expect(storage.convId).toBeUndefined()
  })
})

describe('restore', () => {
  test('sin conversación guardada no llama al servidor', async () => {
    const { chat, calls } = setup([])
    expect(await chat.restore()).toEqual([])
    expect(calls).toHaveLength(0)
  })

  test('devuelve el historial de la conversación guardada', async () => {
    const history = [{ role: 'user', content: 'hola' }, { role: 'assistant', content: 'Hola', weather: { place: 'Sucre', temp: 20, desc: 'Sol' } }]
    const { chat, calls } = setup([OK(history)], { convId: 'a b' })
    expect(await chat.restore()).toEqual(history)
    expect(calls[0].url).toBe('/api/conversations/a%20b/messages')
  })

  test('404: el servidor ya no la tiene → olvida el id', async () => {
    const { chat, storage } = setup([OK({ error: { code: 'not_found' } }, 404)], { convId: 'c1' })
    expect(await chat.restore()).toEqual([])
    expect(storage.convId).toBeUndefined()
  })

  test('otro error o sin red → vacío, pero conserva el id para la próxima vez', async () => {
    for (const reply of [OK({}, 500), new TypeError('offline')]) {
      const { chat, storage } = setup([reply], { convId: 'c1' })
      expect(await chat.restore()).toEqual([])
      expect(storage.convId).toBe('c1')
    }
  })
})
