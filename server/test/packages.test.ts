import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { openDb } from '../src/db'

const app = createApp({
  config: {
    llm: { provider: 'openai', apiKey: 'k', model: 'm', baseUrl: 'https://llm.example/v1' },
    openweatherApiKey: 'k',
    agentName: '',
  },
  db: openDb(':memory:'),
  fetch: (() => { throw new Error('sin red en esta prueba') }) as unknown as typeof fetch,
})

describe('GET /api/packages', () => {
  test('devuelve los seis paquetes de la semilla', async () => {
    const res = await app.request('/api/packages')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toHaveLength(6)
    expect(body[0]).toEqual({
      id: 1, type: 'tour', name: 'Sea Pearl Beach Resort & Spa',
      place: 'Inani, Cox’s Bazar', days: 3, image: 'plane-sky.jpg', favorite: false,
    })
  })

  test('filtra por tipo y texto', async () => {
    const hotels = await (await app.request('/api/packages?type=hotel')).json()
    expect(hotels.map((p: any) => p.id)).toEqual([2, 4])
    const sylhet = await (await app.request('/api/packages?q=SYLHET')).json()
    expect(sylhet.map((p: any) => p.id)).toEqual([5])
    const all = await (await app.request('/api/packages?type=all')).json()
    expect(all).toHaveLength(6)
  })

  test('rechaza un tipo inválido', async () => {
    const res = await app.request('/api/packages?type=cruise')
    expect(res.status).toBe(400)
    expect((await res.json()).error.code).toBe('invalid_type')
  })
})

describe('favoritos', () => {
  test('PUT marca y DELETE desmarca', async () => {
    expect((await app.request('/api/favorites/3', { method: 'PUT' })).status).toBe(204)
    expect((await app.request('/api/favorites/3', { method: 'PUT' })).status).toBe(204)
    let p = (await (await app.request('/api/packages')).json()).find((x: any) => x.id === 3)
    expect(p.favorite).toBe(true)

    expect((await app.request('/api/favorites/3', { method: 'DELETE' })).status).toBe(204)
    p = (await (await app.request('/api/packages')).json()).find((x: any) => x.id === 3)
    expect(p.favorite).toBe(false)
  })

  test('404 si el paquete no existe', async () => {
    expect((await app.request('/api/favorites/99', { method: 'PUT' })).status).toBe(404)
    expect((await app.request('/api/favorites/abc', { method: 'DELETE' })).status).toBe(404)
  })
})

describe('GET /api/packages?favorites=1', () => {
  test('filtra solo favoritos; cualquier otro valor no filtra', async () => {
    await app.request('/api/favorites/4', { method: 'PUT' })
    const only = await (await app.request('/api/packages?favorites=1')).json()
    expect(only.map((p: any) => p.id)).toEqual([4])
    expect(await (await app.request('/api/packages?favorites=0')).json()).toHaveLength(6)
    await app.request('/api/favorites/4', { method: 'DELETE' })
  })
})
