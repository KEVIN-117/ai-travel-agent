import { describe, expect, test } from 'bun:test'
import { openDb } from '../src/db'
import { createConversationStore } from '../src/db/conversations'
import type { ChatMessage } from '../src/llm'

const setup = () => {
  const db = openDb(':memory:')
  return { db, store: createConversationStore(db) }
}

const TOOL_CALL = { id: 'call_1', type: 'function' as const, function: { name: 'get_weather', arguments: '{"place":"Sucre"}' } }
const TURN: ChatMessage[] = [
  { role: 'user', content: '¿clima en Sucre?' },
  { role: 'assistant', content: null, tool_calls: [TOOL_CALL] },
  { role: 'tool', tool_call_id: 'call_1', content: '{"temp":20}' },
  { role: 'assistant', content: 'En Sucre hay 20 °C.' },
]

describe('ensure', () => {
  test('sin id crea una conversación nueva con su tipo', () => {
    const { db, store } = setup()
    const id = store.ensure(null, 'hotel')
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(db.query('SELECT kind FROM conversations WHERE id = $id').get({ id })).toEqual({ kind: 'hotel' })
  })

  test('con un id existente lo reutiliza; con uno desconocido crea otro', () => {
    const { store } = setup()
    const id = store.ensure(undefined, 'tour')
    expect(store.ensure(id, 'tour')).toBe(id)
    expect(store.ensure('no-existe', 'tour')).not.toBe('no-existe')
  })
})

describe('append + history', () => {
  test('guarda y devuelve los mensajes en formato Chat Completions, sin transformar', () => {
    const { store } = setup()
    const id = store.ensure(null, 'flight')
    store.append(id, TURN)
    expect(store.history(id)).toEqual(TURN)
  })

  test('cada conversación tiene su propio historial', () => {
    const { store } = setup()
    const a = store.ensure(null, 'flight')
    const b = store.ensure(null, 'flight')
    store.append(a, TURN)
    expect(store.history(b)).toEqual([])
  })

  test('recorta a los últimos N sin empezar en medio de una llamada a herramientas', () => {
    const { store } = setup()
    const id = store.ensure(null, 'flight')
    store.append(id, [...TURN, ...TURN]) // 8 mensajes
    // Los últimos 3 serían [assistant(tool_calls), tool, assistant]: empezar ahí rompe la secuencia.
    // Se descartan hasta el primer mensaje del usuario → queda vacío con N=3, el turno completo con N=4.
    expect(store.history(id, 3)).toEqual([])
    expect(store.history(id, 4)).toEqual(TURN)
    expect(store.history(id, 6)).toEqual(TURN)
  })
})

describe('transcript', () => {
  test('solo user y assistant con texto, con fecha', () => {
    const { store } = setup()
    const id = store.ensure(null, 'flight')
    store.append(id, TURN)
    const t = store.transcript(id)!
    expect(t.map(({ role, content }) => ({ role, content }))).toEqual([
      { role: 'user', content: '¿clima en Sucre?' },
      { role: 'assistant', content: 'En Sucre hay 20 °C.' },
    ])
    expect(t[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  })

  test('la respuesta lleva la tarjeta del clima que se pidió en ese turno (igual que en vivo)', () => {
    const { store } = setup()
    const id = store.ensure(null, 'flight')
    store.append(id, [
      { role: 'user', content: '¿clima en Sucre?' },
      { role: 'assistant', content: null, tool_calls: [TOOL_CALL] },
      { role: 'tool', tool_call_id: 'call_1', content: '{"place":"Sucre, BO","temp":20,"desc":"cielo claro","humidity":40}' },
      { role: 'assistant', content: 'En Sucre hay 20 °C.' },
      { role: 'user', content: 'gracias' },
      { role: 'assistant', content: 'De nada.' },
    ])
    const t = store.transcript(id)!
    expect(t[1].weather).toEqual({ place: 'Sucre, BO', temp: 20, desc: 'cielo claro', humidity: 40 })
    expect(t[0]).not.toHaveProperty('weather')
    expect(t[3]).not.toHaveProperty('weather') // el clima no se arrastra al turno siguiente
  })

  test('si get_weather falló, no hay tarjeta', () => {
    const { store } = setup()
    const id = store.ensure(null, 'flight')
    store.append(id, [
      { role: 'user', content: '¿clima en Xyz?' },
      { role: 'assistant', content: null, tool_calls: [TOOL_CALL] },
      { role: 'tool', tool_call_id: 'call_1', content: '{"error":"lugar no encontrado"}' },
      { role: 'assistant', content: 'No encontré ese lugar.' },
    ])
    expect(store.transcript(id)![1]).not.toHaveProperty('weather')
  })

  test('conversación desconocida → null', () => {
    const { store } = setup()
    expect(store.transcript('no-existe')).toBeNull()
  })
})
