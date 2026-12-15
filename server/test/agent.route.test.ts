import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { openDb } from '../src/db'

const appWith = (agentName: string) =>
  createApp({
    config: {
      llm: { provider: 'openai', apiKey: 'k', model: 'm', baseUrl: 'https://llm.example/v1' },
      openweatherApiKey: 'k',
      agentName,
    },
    db: openDb(':memory:'),
    fetch: (() => { throw new Error('sin red en esta prueba') }) as unknown as typeof fetch,
  })

describe('GET /api/agent', () => {
  test('devuelve el nombre configurado en AGENT_NAME', async () => {
    const res = await appWith('Hermes').request('/api/agent')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'Hermes' })
  })

  test('sin nombre devuelve null', async () => {
    expect(await (await appWith('').request('/api/agent')).json()).toEqual({ name: null })
  })
})
