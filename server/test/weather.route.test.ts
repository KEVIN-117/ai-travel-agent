import { describe, expect, test } from 'bun:test'
import { createWeatherRoutes } from '../src/routes/weather'
import { WeatherError } from '../src/services/weather'

const UYUNI = {
  place: 'Uyuni', temp: 14, desc: 'Cielo claro', humidity: 30,
  daily: [{ date: '2026-12-14', min: 2, max: 15, desc: 'Cielo claro' }],
}

// Monta la ruta con un getWeather falso que anota con qué se llamó.
const mount = (impl: (place: string, days?: number) => Promise<unknown>) => {
  const calls: unknown[][] = []
  const routes = createWeatherRoutes(async (...args) => {
    calls.push(args)
    return impl(...args) as any
  })
  return { routes, calls }
}

describe('GET /api/weather', () => {
  test('devuelve el clima del lugar', async () => {
    const { routes, calls } = mount(async () => UYUNI)
    const res = await routes.request('/weather?place=Uyuni')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(UYUNI)
    expect(calls).toEqual([['Uyuni', 5]])
  })

  test('pasa days como número', async () => {
    const { routes, calls } = mount(async () => UYUNI)
    await routes.request('/weather?place=Uyuni&days=2')
    expect(calls).toEqual([['Uyuni', 2]])
  })

  test('sin place → 400 invalid_place', async () => {
    const { routes, calls } = mount(async () => UYUNI)
    for (const qs of ['', '?place=', '?place=%20%20']) {
      const res = await routes.request('/weather' + qs)
      expect(res.status).toBe(400)
      expect((await res.json()).error.code).toBe('invalid_place')
    }
    expect(calls).toHaveLength(0)
  })

  const cases: [string, number][] = [
    ['invalid_days', 400],
    ['place_not_found', 404],
    ['upstream_error', 502],
    ['not_configured', 503],
    ['unauthorized', 503],
    ['timeout', 504],
  ]
  for (const [code, status] of cases) {
    test(`${code} → ${status} con { error: { code, message } }`, async () => {
      const { routes } = mount(async () => { throw new WeatherError(code, 'detalle') })
      const res = await routes.request('/weather?place=X')
      expect(res.status).toBe(status)
      expect(await res.json()).toEqual({ error: { code, message: 'detalle' } })
    })
  }

  test('un error inesperado → 500 sin filtrar detalles', async () => {
    const { routes } = mount(async () => { throw new Error('appid=secreto') })
    const res = await routes.request('/weather?place=X')
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('secreto')
  })
})
