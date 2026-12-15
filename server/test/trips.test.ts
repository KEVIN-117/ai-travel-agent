import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { openDb } from '../src/db'

const setup = () => {
  const db = openDb(':memory:')
  const app = createApp({
    config: {
      llm: { provider: 'openai', apiKey: 'k', model: 'm', baseUrl: 'https://llm.example/v1' },
      openweatherApiKey: 'k',
      agentName: '',
    },
    db,
    fetch: (() => { throw new Error('sin red en esta prueba') }) as unknown as typeof fetch,
  })
  const save = (title: string, destination: string, days: number, notes: string | null, createdAt: string) =>
    db
      .query('INSERT INTO trips (title, destination, days, notes, created_at) VALUES ($title, $destination, $days, $notes, $createdAt)')
      .run({ title, destination, days, notes, createdAt })
  return { app, save }
}

describe('GET /api/trips', () => {
  test('sin viajes devuelve una lista vacía', async () => {
    const { app } = setup()
    const res = await app.request('/api/trips')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([])
  })

  test('devuelve los viajes guardados, el más reciente primero', async () => {
    const { app, save } = setup()
    save('Salar en 3 días', 'Uyuni', 3, 'Llevar abrigo', '2026-12-10 10:00:00')
    save('Fin de semana', 'Sucre', 2, null, '2026-12-12 09:00:00')
    expect(await (await app.request('/api/trips')).json()).toEqual([
      { id: 2, title: 'Fin de semana', destination: 'Sucre', days: 2, notes: null, createdAt: '2026-12-12 09:00:00' },
      { id: 1, title: 'Salar en 3 días', destination: 'Uyuni', days: 3, notes: 'Llevar abrigo', createdAt: '2026-12-10 10:00:00' },
    ])
  })
})

describe('DELETE /api/trips/:id', () => {
  test('borra el viaje y responde 204', async () => {
    const { app, save } = setup()
    save('Salar', 'Uyuni', 3, null, '2026-12-10 10:00:00')
    expect((await app.request('/api/trips/1', { method: 'DELETE' })).status).toBe(204)
    expect(await (await app.request('/api/trips')).json()).toEqual([])
  })

  test('404 con forma de error si no existe o el id no es válido', async () => {
    const { app } = setup()
    for (const id of ['99', 'abc', '0']) {
      const res = await app.request(`/api/trips/${id}`, { method: 'DELETE' })
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: { code: 'trip_not_found', message: 'El viaje no existe' } })
    }
  })
})
