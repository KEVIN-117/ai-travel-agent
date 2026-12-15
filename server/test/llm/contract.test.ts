// Prueba de contrato (principio de sustitución de Liskov): cualquier proveedor puede reemplazar a otro.
// Cada uno solo aporta cómo se ve una respuesta en el formato de su API.
import { describe, expect, test } from 'bun:test'
import { createAnthropicProvider } from '../../src/llm/providers/anthropic'
import { createGeminiProvider } from '../../src/llm/providers/gemini'
import { createOpenAiProvider } from '../../src/llm/providers/openai'
import type { JsonHttp } from '../../src/llm/http'
import type { ChatMessage, LlmProvider, ToolDefinition } from '../../src/llm/types'
import { fakeHttp } from './fakes'

type Call = { id: string; name: string; args: Record<string, unknown> }

type Fixture = {
  name: string
  create: (http: JsonHttp) => LlmProvider
  reply: (text: string | null, calls?: Call[]) => unknown
  malformed: unknown
}

const opts = { apiKey: 'k', model: 'm' }

const FIXTURES: Fixture[] = [
  {
    name: 'openai',
    create: (http) => createOpenAiProvider({ http, ...opts, baseUrl: 'https://api.openai.com/v1' }),
    reply: (text, calls = []) => ({
      choices: [{
        message: {
          role: 'assistant',
          content: text,
          ...(calls.length && {
            tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })),
          }),
        },
      }],
    }),
    malformed: { choices: [] },
  },
  {
    name: 'anthropic',
    create: (http) => createAnthropicProvider({ http, ...opts, baseUrl: 'https://api.anthropic.com/v1' }),
    reply: (text, calls = []) => ({
      content: [
        ...(text ? [{ type: 'text', text }] : []),
        ...calls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.args })),
      ],
      stop_reason: calls.length ? 'tool_use' : 'end_turn',
    }),
    malformed: { type: 'message' },
  },
  {
    name: 'gemini',
    create: (http) => createGeminiProvider({ http, ...opts, baseUrl: 'https://generativelanguage.googleapis.com/v1beta' }),
    reply: (text, calls = []) => ({
      candidates: [{
        content: {
          role: 'model',
          parts: [...(text ? [{ text }] : []), ...calls.map((c) => ({ functionCall: { name: c.name, args: c.args } }))],
        },
      }],
    }),
    malformed: { candidates: [] },
  },
]

const TOOLS: ToolDefinition[] = [{
  type: 'function',
  function: { name: 'get_weather', description: 'Clima', parameters: { type: 'object', properties: { place: { type: 'string' } }, required: ['place'] } },
}]

// Una conversación con todo: sistema, usuario, llamada a herramienta, resultado y respuesta.
const FULL: ChatMessage[] = [
  { role: 'system', content: 'Eres un agente de viajes.' },
  { role: 'user', content: '¿clima en Sucre y Uyuni?' },
  {
    role: 'assistant', content: null, tool_calls: [
      { id: 'a', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Sucre"}' } },
      { id: 'b', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Uyuni"}' } },
    ],
  },
  { role: 'tool', tool_call_id: 'a', content: '{"temp":20}' },
  { role: 'tool', tool_call_id: 'b', content: '{"temp":14}' },
  { role: 'assistant', content: 'Sucre 20 °C, Uyuni 14 °C.' },
  { role: 'user', content: 'gracias' },
]

for (const f of FIXTURES) {
  describe(`contrato LlmProvider: ${f.name}`, () => {
    test('una respuesta de texto', async () => {
      const { http, sent } = fakeHttp(f.reply('¡Hola!'))
      expect(await f.create(http).chat([{ role: 'user', content: 'hola' }])).toEqual({ role: 'assistant', content: '¡Hola!' })
      expect(sent).toHaveLength(1)
    })

    test('un pedido de herramientas con sus argumentos como texto JSON', async () => {
      const { http } = fakeHttp(f.reply(null, [
        { id: 'call_1', name: 'get_weather', args: { place: 'Sucre' } },
        { id: 'call_2', name: 'get_weather', args: { place: 'Uyuni', days: 2 } },
      ]))
      const r = await f.create(http).chat([{ role: 'user', content: 'clima' }], TOOLS)
      expect(r.content).toBeNull()
      expect(r.tool_calls!.map((c) => [c.type, c.function.name, JSON.parse(c.function.arguments)])).toEqual([
        ['function', 'get_weather', { place: 'Sucre' }],
        ['function', 'get_weather', { place: 'Uyuni', days: 2 }],
      ])
      const ids = r.tool_calls!.map((c) => c.id)
      expect(new Set(ids).size).toBe(2)
      expect(ids.every((id) => id.length > 0)).toBe(true)
    })

    test('texto y herramientas en la misma respuesta', async () => {
      const { http } = fakeHttp(f.reply('Déjame ver.', [{ id: 'x', name: 'get_weather', args: { place: 'Sucre' } }]))
      const r = await f.create(http).chat([{ role: 'user', content: 'clima' }], TOOLS)
      expect(r.content).toBe('Déjame ver.')
      expect(r.tool_calls).toHaveLength(1)
    })

    test('traduce una conversación completa sin perder nada en el camino', async () => {
      const { http, sent } = fakeHttp(f.reply('De nada.'))
      expect((await f.create(http).chat(FULL, TOOLS)).content).toBe('De nada.')
      const wire = JSON.stringify(sent[0].body)
      for (const text of ['Eres un agente de viajes.', '¿clima en Sucre y Uyuni?', 'Uyuni', '20', '14', 'Sucre 20 °C, Uyuni 14 °C.', 'gracias', 'get_weather']) {
        expect(wire).toContain(text)
      }
    })

    test('una respuesta sin la forma esperada → LlmError upstream', async () => {
      const { http } = fakeHttp(f.malformed)
      await expect(f.create(http).chat([{ role: 'user', content: 'hola' }])).rejects.toMatchObject({ name: 'LlmError', code: 'upstream' })
    })
  })
}
