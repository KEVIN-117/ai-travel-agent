import { describe, expect, test } from 'bun:test'
import { createGeminiProvider } from '../../src/llm/providers/gemini'
import { fakeHttp } from './fakes'
import { CONVERSATION, TOOLS } from './shared'

const OK = { candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] } }] }
const make = (http: ReturnType<typeof fakeHttp>['http']) =>
  createGeminiProvider({ http, apiKey: 'AIza', model: 'gemini-x', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' })

describe('Gemini (generateContent)', () => {
  test('POST {baseUrl}/models/{modelo}:generateContent con x-goog-api-key (la clave no va en la URL)', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION)
    expect(sent[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent')
    expect(sent[0].headers).toEqual({ 'x-goog-api-key': 'AIza' })
  })

  test('sistema en systemInstruction y herramientas en functionDeclarations', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION, TOOLS)
    expect(sent[0].body.systemInstruction).toEqual({ parts: [{ text: 'Eres un agente.' }] })
    expect(sent[0].body.tools).toEqual([
      { functionDeclarations: [{ name: 'get_weather', description: 'Clima', parameters: TOOLS[0].function.parameters }] },
    ])
  })

  test('el asistente es "model"; las respuestas de herramientas llevan el nombre de la función y van juntas', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat(CONVERSATION)
    expect(sent[0].body.contents).toEqual([
      { role: 'user', parts: [{ text: '¿clima?' }] },
      {
        role: 'model', parts: [
          { text: 'Consulto.' },
          { functionCall: { name: 'get_weather', args: { place: 'Sucre' } }, thoughtSignature: 'sig-a' },
          { functionCall: { name: 'get_weather', args: { place: 'Uyuni' } } },
        ],
      },
      {
        role: 'user', parts: [
          { functionResponse: { name: 'get_weather', response: { temp: 20 } } },
          { functionResponse: { name: 'get_weather', response: { error: 'lugar no encontrado' } } },
        ],
      },
      { role: 'model', parts: [{ text: 'Listo.' }] },
      { role: 'user', parts: [{ text: 'gracias' }] },
    ])
  })

  test('un resultado que no es un objeto JSON se envuelve en { result }', async () => {
    const { http, sent } = fakeHttp(OK)
    await make(http).chat([
      { role: 'user', content: 'x' },
      { role: 'assistant', content: null, tool_calls: [{ id: 'z', type: 'function', function: { name: 't', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'z', content: 'texto plano' },
    ])
    expect(sent[0].body.contents[2].parts[0]).toEqual({ functionResponse: { name: 't', response: { result: 'texto plano' } } })
  })

  test('conserva el thoughtSignature de la respuesta para devolverlo en la próxima vuelta', async () => {
    const { http } = fakeHttp({
      candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_weather', args: { place: 'Sucre' } }, thoughtSignature: 'sig-1' }] } }],
    })
    const r = await make(http).chat(CONVERSATION, TOOLS)
    expect(r.tool_calls![0].signature).toBe('sig-1')
  })

  test('ignora las partes de razonamiento (thought) en el texto', async () => {
    const { http } = fakeHttp({ candidates: [{ content: { parts: [{ text: 'pensando…', thought: true }, { text: 'Hola' }] } }] })
    expect((await make(http).chat(CONVERSATION)).content).toBe('Hola')
  })

  test('un candidato sin contenido (p. ej. bloqueado por seguridad) → respuesta vacía', async () => {
    const { http } = fakeHttp({ candidates: [{ finishReason: 'SAFETY' }] })
    expect(await make(http).chat(CONVERSATION)).toEqual({ role: 'assistant', content: null })
  })
})
