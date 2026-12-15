// Lógica de la vista Guardados (ui/trips.js): sin DOM, con un fetch falso.
import { describe, expect, test } from 'bun:test'
import { createTrips, tripsHtml } from '../../ui/trips.js'

const TRIP = (id: number, over: Record<string, unknown> = {}): any => ({
  id, title: `Viaje ${id}`, destination: 'Uyuni', days: 3, notes: 'Llevar abrigo', createdAt: '2026-12-14 10:00:00', ...over,
})

const instantFetch = (respond: (method: string, url: string) => Response) => {
  const calls: string[] = []
  const fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${url}`)
    return respond(method, url)
  }) as unknown as typeof globalThis.fetch
  return { fetch, calls }
}

describe('createTrips', () => {
  test('load pasa de loading a ready con los viajes de GET /api/trips', async () => {
    const { fetch, calls } = instantFetch(() => Response.json([TRIP(2), TRIP(1)]))
    const seen: string[] = []
    const trips = createTrips({ fetch, render: (s: any) => seen.push(s.status) })
    await trips.load()
    expect(trips.state.trips.map((t: any) => t.id)).toEqual([2, 1])
    expect(seen).toEqual(['loading', 'ready'])
    expect(calls).toEqual(['GET /api/trips'])
  })

  test('si la API falla, queda en error', async () => {
    const trips = createTrips({ fetch: instantFetch(() => new Response('', { status: 500 })).fetch, render: () => {} })
    await trips.load()
    expect(trips.state.status).toBe('error')
  })

  test('remove saca el viaje al instante y envía DELETE', async () => {
    const { fetch, calls } = instantFetch((method) =>
      method === 'GET' ? Response.json([TRIP(1), TRIP(2)]) : new Response(null, { status: 204 }))
    const trips = createTrips({ fetch, render: () => {} })
    await trips.load()
    const done = trips.remove(1)
    expect(trips.state.trips.map((t: any) => t.id)).toEqual([2])
    await done
    expect(calls.at(-1)).toBe('DELETE /api/trips/1')
  })

  test('si borrar falla, el viaje vuelve a su lugar', async () => {
    for (const fail of [() => new Response('', { status: 500 }), () => { throw new TypeError('offline') }]) {
      const { fetch } = instantFetch((method) => (method === 'GET' ? Response.json([TRIP(1), TRIP(2), TRIP(3)]) : fail()))
      const trips = createTrips({ fetch, render: () => {} })
      await trips.load()
      await trips.remove(2)
      expect(trips.state.trips.map((t: any) => t.id)).toEqual([1, 2, 3])
    }
  })
})

describe('tripsHtml', () => {
  const ready = (trips: any[]) => ({ status: 'ready' as const, trips })

  test('una tarjeta por viaje con título, destino, días, notas, fecha y acciones', () => {
    const html = tripsHtml(ready([TRIP(4, { days: 1 })]))
    expect(html.match(/<article/g)).toHaveLength(1)
    expect(html).toContain('Viaje 4')
    expect(html).toContain('Uyuni')
    expect(html).toContain('1 día<')
    expect(html).toContain('Llevar abrigo')
    expect(html).toContain('14 dic 2026')
    expect(html).toContain('datetime="2026-12-14 10:00:00"')
    expect(html).toContain('Planificar de nuevo con IA')
    expect(html).toContain('aria-label="Borrar viaje guardado"')
    expect(html).toContain('data-del="4"')
    expect(html).toContain('data-ask="Uyuni"')
    expect(tripsHtml(ready([TRIP(1)]))).toContain('3 días<')
  })

  test('en inglés: días, fecha, acciones y mensajes', () => {
    const html = tripsHtml(ready([TRIP(4, { days: 1 })]), 'en')
    expect(html).toContain('1 day<')
    expect(html).toContain('Dec 14, 2026')
    expect(html).toContain('Plan again with AI')
    expect(html).toContain('aria-label="Delete saved trip"')
    expect(tripsHtml(ready([]), 'en')).toContain('No saved trips yet')
  })

  test('sin notas no pinta el párrafo de notas', () => {
    expect(tripsHtml(ready([TRIP(1, { notes: null })]))).not.toContain('trip-notes')
  })

  test('escapa el texto que viene de la API', () => {
    const html = tripsHtml(ready([TRIP(1, { title: '<script>x</script>', destination: '"a"', notes: '<b>' })]))
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&quot;a&quot;')
    expect(html).toContain('&lt;b&gt;')
  })

  test('mensajes de lista vacía, carga y error', () => {
    expect(tripsHtml(ready([]))).toContain('Aún no hay viajes guardados')
    expect(tripsHtml({ status: 'loading' as const, trips: [] })).toContain('Cargando')
    expect(tripsHtml({ status: 'error' as const, trips: [] })).toContain('No se pudieron cargar')
  })
})
