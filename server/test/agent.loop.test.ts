import { describe, expect, test } from 'bun:test'
import { runAgent } from '../src/agent/loop'
import { systemPrompt } from '../src/agent/prompt'
import type { AssistantMessage, ChatMessage, ToolDefinition } from '../src/llm'

const UYUNI = { place: 'Uyuni', temp: 14, desc: 'Cielo claro', humidity: 30, daily: [] }
const DEFS: ToolDefinition[] = [{ type: 'function', function: { name: 'get_weather', description: 'd', parameters: {} } }]

const call = (id: string, name: string, args: unknown) => ({
  id, type: 'function' as const, function: { name, arguments: JSON.stringify(args) },
})
const asks = (...tool_calls: ReturnType<typeof call>[]): AssistantMessage => ({ role: 'assistant', content: null, tool_calls })
const says = (content: string | null): AssistantMessage => ({ role: 'assistant', content })

// Modelo falso: devuelve las respuestas del guion en orden y guarda una copia de lo que recibió.
const scriptedChat = (script: AssistantMessage[] | (() => AssistantMessage)) => {
  const seen: { messages: ChatMessage[]; tools?: ToolDefinition[] }[] = []
  const chat = async (messages: ChatMessage[], tools?: ToolDefinition[]) => {
    seen.push({ messages: structuredClone(messages), tools })
    return typeof script === 'function' ? script() : script[seen.length - 1]
  }
  return { chat, seen }
}

const fakeTools = (results: Record<string, unknown> = { get_weather: UYUNI }) => {
  const executed: [string, string][] = []
  return {
    executed,
    tools: {
      definitions: DEFS,
      execute: async (name: string, args: string) => { executed.push([name, args]); return results[name] as any },
    },
  }
}

const SYSTEM = 'eres un agente de viajes'

describe('runAgent', () => {
  test('sin herramientas: la respuesta del modelo es el texto final', async () => {
    const { chat, seen } = scriptedChat([says('¡Hola! ¿A dónde viajas?')])
    const { tools } = fakeTools()
    const r = await runAgent({ chat, tools, system: SYSTEM, message: 'hola' })

    expect(r).toMatchObject({ text: '¡Hola! ¿A dónde viajas?' })
    expect(r.weather).toBeUndefined()
    expect(seen[0].messages).toEqual([
      { role: 'system', content: SYSTEM },
      { role: 'user', content: 'hola' },
    ])
    expect(seen[0].tools).toBe(DEFS)
  })

  test('ejecuta get_weather, devuelve el resultado al modelo y arma la tarjeta del clima', async () => {
    const pedido = call('call_1', 'get_weather', { place: 'Uyuni, BO' })
    const { chat, seen } = scriptedChat([asks(pedido), says('En Uyuni hay 14 °C y cielo claro.')])
    const { tools, executed } = fakeTools()
    const r = await runAgent({ chat, tools, system: SYSTEM, message: '¿clima en Uyuni?' })

    expect(executed).toEqual([['get_weather', '{"place":"Uyuni, BO"}']])
    expect(seen).toHaveLength(2)
    expect(seen[1].messages.slice(2)).toEqual([
      asks(pedido),
      { role: 'tool', tool_call_id: 'call_1', content: JSON.stringify(UYUNI) },
    ])
    expect(r.text).toBe('En Uyuni hay 14 °C y cielo claro.')
    expect(r.weather).toEqual({ place: 'Uyuni', temp: 14, desc: 'Cielo claro', humidity: 30 }) // la UI escribe «humedad» en su idioma
  })

  test('varias llamadas en una vuelta se ejecutan todas, en orden', async () => {
    const a = call('a', 'get_weather', { place: 'Sucre' })
    const b = call('b', 'get_weather', { place: 'Uyuni' })
    const { chat, seen } = scriptedChat([asks(a, b), says('listo')])
    const { tools, executed } = fakeTools()
    await runAgent({ chat, tools, system: SYSTEM, message: 'compara' })

    expect(executed.map(([, args]) => JSON.parse(args).place)).toEqual(['Sucre', 'Uyuni'])
    expect(seen[1].messages.filter((m) => m.role === 'tool').map((m: any) => m.tool_call_id)).toEqual(['a', 'b'])
  })

  test('si get_weather devuelve { error } no hay tarjeta', async () => {
    const { chat } = scriptedChat([asks(call('c', 'get_weather', { place: 'Atlantis' })), says('No encontré ese lugar.')])
    const { tools } = fakeTools({ get_weather: { error: 'lugar no encontrado' } })
    const r = await runAgent({ chat, tools, system: SYSTEM, message: 'clima en Atlantis' })
    expect(r.weather).toBeUndefined()
  })

  test('corta a las 5 vueltas con una respuesta honesta y conserva el clima obtenido', async () => {
    let n = 0
    const { chat, seen } = scriptedChat(() => asks(call(`c${n++}`, 'get_weather', { place: 'Uyuni' })))
    const { tools } = fakeTools()
    const r = await runAgent({ chat, tools, system: SYSTEM, message: 'bucle' })

    expect(seen).toHaveLength(5)
    expect(r.text).toContain('No pude terminar')
    expect(r.weather?.place).toBe('Uyuni')
  })

  test('respuesta final vacía → texto de respaldo', async () => {
    const { chat } = scriptedChat([says(null)])
    const r = await runAgent({ chat, tools: fakeTools().tools, system: SYSTEM, message: 'hola' })
    expect(r.text.length).toBeGreaterThan(0)
  })

  test('devuelve los mensajes nuevos (sin el de sistema) para guardarlos después', async () => {
    const pedido = call('x', 'get_weather', { place: 'Sucre' })
    const { chat } = scriptedChat([asks(pedido), says('ok')])
    const r = await runAgent({ chat, tools: fakeTools().tools, system: SYSTEM, message: 'hola' })
    expect(r.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant'])
    expect(r.messages.at(-1)).toEqual(says('ok'))
  })
})

describe('historial', () => {
  test('el historial va entre el sistema y el mensaje nuevo', async () => {
    const history: ChatMessage[] = [
      { role: 'user', content: 'voy a Sucre' },
      { role: 'assistant', content: '¡Genial!' },
    ]
    const { chat, seen } = scriptedChat([says('Sí, hace sol.')])
    const r = await runAgent({ chat, tools: fakeTools().tools, system: SYSTEM, history, message: '¿y el clima?' })
    expect(seen[0].messages).toEqual([
      { role: 'system', content: SYSTEM },
      ...history,
      { role: 'user', content: '¿y el clima?' },
    ])
    expect(r.messages).toEqual([{ role: 'user', content: '¿y el clima?' }, says('Sí, hace sol.')])
  })

  test('el texto de respaldo queda guardado como último mensaje del asistente', async () => {
    let n = 0
    const looping = scriptedChat(() => asks(call(`c${n++}`, 'get_weather', { place: 'Uyuni' })))
    const cut = await runAgent({ chat: looping.chat, tools: fakeTools().tools, system: SYSTEM, message: 'x' })
    expect(cut.messages.at(-1)).toEqual({ role: 'assistant', content: cut.text })

    const empty = scriptedChat([says('  ')])
    const r = await runAgent({ chat: empty.chat, tools: fakeTools().tools, system: SYSTEM, message: 'x' })
    expect(r.messages.at(-1)).toEqual({ role: 'assistant', content: r.text })
  })
})

describe('idioma de los textos de respaldo', () => {
  test('en inglés, la respuesta vacía y el corte salen en inglés', async () => {
    const empty = await runAgent({ chat: scriptedChat([says(null)]).chat, tools: fakeTools().tools, system: SYSTEM, message: 'hi', lang: 'en' })
    expect(empty.text).toStartWith('I don’t have an answer')
    let n = 0
    const { chat } = scriptedChat(() => asks(call(`c${n++}`, 'get_weather', { place: 'Uyuni' })))
    const cut = await runAgent({ chat, tools: fakeTools().tools, system: SYSTEM, message: 'loop', lang: 'en' })
    expect(cut.text).toStartWith('I couldn’t finish')
  })
})

describe('systemPrompt', () => {
  test('solo pide más detalle si no encontró el lugar; si el clima no está disponible, sigue sin él', () => {
    const p = systemPrompt({ kind: 'tour', today: '2026-12-14' })
    expect(p).toContain('Si get_weather dice «lugar no encontrado», pide el lugar con más detalle.')
    expect(p).toContain('Si dice «servicio de clima no disponible», avísalo y sigue con el plan sin clima; no pidas otro lugar.')
    expect(p).not.toContain('si la herramienta devuelve un error, dilo y pide el lugar con más detalle')
  })

  test('obliga a responder en el idioma elegido en la UI (español por defecto)', () => {
    expect(systemPrompt({ kind: 'tour', today: '2026-12-14' })).toContain('Responde siempre en español')
    expect(systemPrompt({ kind: 'tour', today: '2026-12-14', lang: 'es' })).toContain('Responde siempre en español')
    const en = systemPrompt({ kind: 'tour', today: '2026-12-14', lang: 'en' })
    expect(en).toContain('Responde siempre en inglés (English)')
    expect(en).not.toContain('idioma del usuario')
  })

  test('con AGENT_NAME el agente se presenta con ese nombre', () => {
    expect(systemPrompt({ kind: 'tour', today: '2026-12-14', agentName: 'Wayra' })).toContain('Te llamas Wayra.')
  })

  test('permite Markdown breve, que la UI sabe pintar', () => {
    expect(systemPrompt({ kind: 'tour', today: '2026-12-14' })).toContain('Markdown')
  })

  test('sin nombre no inventa uno', () => {
    for (const agentName of [undefined, '']) {
      expect(systemPrompt({ kind: 'tour', today: '2026-12-14', agentName })).not.toContain('Te llamas')
    }
  })

  test('menciona las herramientas nuevas y que save_trip va solo si el usuario lo pide', () => {
    const p = systemPrompt({ kind: 'hotel', today: '2026-12-14' })
    expect(p).toContain('search_packages')
    expect(p).toContain('save_trip')
    expect(p).toMatch(/save_trip[^\n]*solo cuando el usuario/i)
  })

  test('incluye la fecha y el tipo de paquete en español, y pide no inventar el clima', () => {
    const p = systemPrompt({ kind: 'tour', today: '2026-12-14' })
    expect(p).toContain('2026-12-14')
    expect(p).toContain('tour')
    expect(p).toContain('get_weather')
    expect(p.toLowerCase()).toContain('no inventes')
  })
})
