import { describe, expect, test } from 'bun:test'
import { createAnthropicProvider } from '../../src/llm/providers/anthropic'
import { fakeHttp } from './fakes'
import { CONVERSATION, TOOLS } from './shared'

const OK = { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }
const make = (http: ReturnType<typeof fakeHttp>['http']) =>
  createAnthropicProvider({ http, apiKey: 'sk-ant', model: 'claude-x', baseUrl: 'https://api.anthropic.com/v1' })

describe('Anthropic (Messages API)', () => {
  test('POST {baseUrl}/messages con x-api-key, versión y max_tokens', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION, TOOLS)
    expect(sent[0].url).toBe('https://api.anthropic.com/v1/messages')
    expect(sent[0].headers).toEqual({ 'x-api-key': 'sk-ant', 'anthropic-version': '2023-06-01' })
    expect(sent[0].body).toMatchObject({ model: 'claude-x', max_tokens: 1024 })
  })

  test('el mensaje de sistema va aparte, en system', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION)
    expect(sent[0].body.system).toBe('Eres un agente.')
    expect(sent[0].body.messages.some((m: any) => m.role === 'system')).toBe(false)
  })

  test('herramientas con input_schema', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION, TOOLS)
    expect(sent[0].body.tools).toEqual([{ name: 'get_weather', description: 'Clima', input_schema: TOOLS[0].function.parameters }])
  })

  test('tool_use en el asistente y todos los tool_result juntos en un solo mensaje del usuario', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION)
    expect(sent[0].body.messages).toEqual([
      { role: 'user', content: '¿clima?' },
      {
        role: 'assistant', content: [
          { type: 'text', text: 'Consulto.' },
          { type: 'tool_use', id: 'a', name: 'get_weather', input: { place: 'Sucre' } },
          { type: 'tool_use', id: 'b', name: 'get_weather', input: { place: 'Uyuni' } },
        ],
      },
      {
        role: 'user', content: [
          { type: 'tool_result', tool_use_id: 'a', content: '{"temp":20}' },
          { type: 'tool_result', tool_use_id: 'b', content: '{"error":"lugar no encontrado"}' },
        ],
      },
      { role: 'assistant', content: 'Listo.' },
      { role: 'user', content: 'gracias' },
    ])
  })

  test('argumentos que no son JSON viajan como input vacío (la API exige un objeto)', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat([
      { role: 'user', content: 'x' },
      { role: 'assistant', content: null, tool_calls: [{ id: 'z', type: 'function', function: { name: 'get_weather', arguments: '{roto' } }] },
      { role: 'tool', tool_call_id: 'z', content: '{"error":"JSON inválido"}' },
    ])
    expect(sent[0].body.messages[1].content).toEqual([{ type: 'tool_use', id: 'z', name: 'get_weather', input: {} }])
  })

  test('sin herramientas ni sistema no envía esos campos', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat([{ role: 'user', content: 'hola' }])
    expect(sent[0].body).not.toHaveProperty('tools')
    expect(sent[0].body).not.toHaveProperty('system')
  })
})
