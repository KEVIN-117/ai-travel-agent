import { describe, expect, test } from 'bun:test'
import { createOpenAiProvider } from '../../src/llm/providers/openai'
import { fakeHttp } from './fakes'
import { CONVERSATION, TOOLS } from './shared'

const OK = { choices: [{ message: { role: 'assistant', content: 'ok', refusal: null } }] }

describe('OpenAI (Chat Completions)', () => {
  test('POST {baseUrl}/chat/completions con Bearer, modelo, mensajes y herramientas', async () => {
    const { http, sent } = fakeHttp(OK)
    await createOpenAiProvider({ http, apiKey: 'sk', model: 'gpt-x', baseUrl: 'https://api.groq.com/openai/v1/' }).chat(CONVERSATION, TOOLS)

    expect(sent[0].url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(sent[0].headers).toEqual({ Authorization: 'Bearer sk' })
    expect(sent[0].body.model).toBe('gpt-x')
    expect(sent[0].body.tools).toEqual(TOOLS)
  })

  test('envía los mensajes en su formato, sin campos internos como signature', async () => {
    const { http, sent } = fakeHttp(OK)
    await createOpenAiProvider({ http, apiKey: 'sk', model: 'm', baseUrl: 'https://x/v1' }).chat(CONVERSATION)
    expect(sent[0].body.messages[2]).toEqual({
      role: 'assistant', content: 'Consulto.', tool_calls: [
        { id: 'a', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Sucre"}' } },
        { id: 'b', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Uyuni"}' } },
      ],
    })
    expect(sent[0].body.messages[3]).toEqual({ role: 'tool', tool_call_id: 'a', content: '{"temp":20}' })
    expect(sent[0].body).not.toHaveProperty('tools')
  })

  test('sin clave (p. ej. Ollama local) no envía Authorization', async () => {
    const { http, sent } = fakeHttp(OK)
    await createOpenAiProvider({ http, apiKey: '', model: 'llama3', baseUrl: 'http://localhost:11434/v1' }).chat(CONVERSATION)
    expect(sent[0].headers).toEqual({})
  })

  test('descarta campos extra de la respuesta (refusal, etc.)', async () => {
    const { http } = fakeHttp(OK)
    expect(await createOpenAiProvider({ http, apiKey: 'k', model: 'm', baseUrl: 'https://x/v1' }).chat(CONVERSATION)).toEqual({
      role: 'assistant', content: 'ok',
    })
  })
})
