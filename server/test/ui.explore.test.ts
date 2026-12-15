// Lógica de la pantalla Explorar (ui/explore.js): sin DOM, con un fetch falso.
import { describe, expect, test } from 'bun:test'
import { TYPES, cardsHtml, createExplore, packagesUrl, typeLabel } from '../../ui/explore.js'

const PKG = (id: number, over: Record<string, unknown> = {}): any => ({
  id, type: 'hotel', name: `Hotel ${id}`, place: 'Cox’s Bazar', days: 3, image: 'hotel.jpg', favorite: false, ...over,
})

// fetch falso: cada petición queda pendiente hasta que la prueba la resuelve.
const controllableFetch = () => {
  const pending: { url: string; method: string; resolve: (r: Response) => void; reject: (e: Error) => void }[] = []
  const fetch = ((url: string, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => pending.push({ url, method: init?.method ?? 'GET', resolve, reject }))) as unknown as typeof globalThis.fetch
  const tick = () => new Promise((r) => setTimeout(r, 0))
  return { fetch, pending, tick }
}

// fetch falso que responde de inmediato según método y URL.
const instantFetch = (respond: (method: string, url: string) => Response) => {
  const calls: string[] = []
  const fetch = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${url}`)
    return respond(method, url)
  }) as unknown as typeof globalThis.fetch
  return { fetch, calls }
}

describe('TYPES', () => {
  test('etiquetas de los chips en cada idioma', () => {
    expect(TYPES.map((id: string) => typeLabel(id))).toEqual(['Todos', 'Vuelos', 'Hoteles', 'Tours'])
    expect(TYPES.map((id: string) => typeLabel(id, 'en'))).toEqual(['All', 'Flights', 'Hotels', 'Tours'])
  })
})

describe('packagesUrl', () => {
  test('sin filtros no agrega parámetros', () => {
    expect(packagesUrl({ filter: 'all', query: '' })).toBe('/api/packages')
    expect(packagesUrl({ filter: 'all', query: '   ' })).toBe('/api/packages')
  })

  test('tipo y texto, codificados', () => {
    expect(packagesUrl({ filter: 'hotel', query: " cox's bazar " })).toBe("/api/packages?type=hotel&q=cox%27s+bazar")
  })
})

describe('packagesUrl · favoritos', () => {
  test('favorites agrega favorites=1 y se combina con los demás filtros', () => {
    expect(packagesUrl({ filter: 'all', query: '', favorites: true })).toBe('/api/packages?favorites=1')
    expect(packagesUrl({ filter: 'hotel', query: 'sea', favorites: true })).toBe('/api/packages?type=hotel&q=sea&favorites=1')
    expect(packagesUrl({ filter: 'all', query: '', favorites: false })).toBe('/api/packages')
  })
})

describe('createExplore · solo favoritos', () => {
  test('setFavoritesOnly cambia el modo y vuelve a consultar', async () => {
    const { fetch, calls } = instantFetch(() => Response.json([]))
    const explore = createExplore({ fetch, render: () => {} })
    expect(explore.state.favorites).toBe(false)
    await explore.setFavoritesOnly(true)
    expect(explore.state.favorites).toBe(true)
    await explore.setFavoritesOnly(false)
    expect(calls).toEqual(['GET /api/packages?favorites=1', 'GET /api/packages'])
  })

  test('en modo favoritos, quitar el corazón saca la tarjeta al instante', async () => {
    const { fetch, calls } = instantFetch((method) =>
      method === 'GET' ? Response.json([PKG(1, { favorite: true }), PKG(2, { favorite: true })]) : new Response(null, { status: 204 }))
    const explore = createExplore({ fetch, render: () => {} })
    await explore.setFavoritesOnly(true)
    const off = explore.toggleFavorite(1)
    expect(explore.state.packages.map((p: any) => p.id)).toEqual([2])
    await off
    expect(calls.at(-1)).toBe('DELETE /api/favorites/1')
  })

  test('si falla, la tarjeta vuelve a su lugar con el corazón puesto', async () => {
    const { fetch } = instantFetch((method) =>
      method === 'GET'
        ? Response.json([PKG(1, { favorite: true }), PKG(2, { favorite: true }), PKG(3, { favorite: true })])
        : new Response('', { status: 500 }))
    const explore = createExplore({ fetch, render: () => {} })
    await explore.setFavoritesOnly(true)
    await explore.toggleFavorite(2)
    expect(explore.state.packages.map((p: any) => [p.id, p.favorite])).toEqual([[1, true], [2, true], [3, true]])
  })
})

describe('createExplore', () => {
  test('load pasa de loading a ready con los paquetes de la API y avisa en cada cambio', async () => {
    const { fetch, calls } = instantFetch(() => Response.json([PKG(1), PKG(2)]))
    const seen: string[] = []
    const explore = createExplore({ fetch, render: (s: any) => seen.push(s.status) })
    const loading = explore.load()
    expect(explore.state.status).toBe('loading')
    await loading
    expect(explore.state).toMatchObject({ status: 'ready', filter: 'all', query: '' })
    expect(explore.state.packages.map((p: any) => p.id)).toEqual([1, 2])
    expect(seen).toEqual(['loading', 'ready'])
    expect(calls).toEqual(['GET /api/packages'])
  })

  test('setFilter y setQuery vuelven a consultar con los filtros', async () => {
    const { fetch, calls } = instantFetch(() => Response.json([]))
    const explore = createExplore({ fetch, render: () => {} })
    await explore.setFilter('tour')
    await explore.setQuery('  Sylhet ')
    expect(calls).toEqual(['GET /api/packages?type=tour', 'GET /api/packages?type=tour&q=Sylhet'])
    expect(explore.state.query).toBe('Sylhet')
  })

  test('si llegan respuestas desordenadas, gana la de la última búsqueda', async () => {
    const { fetch, pending, tick } = controllableFetch()
    const explore = createExplore({ fetch, render: () => {} })
    const first = explore.setQuery('s')
    const second = explore.setQuery('sylhet')
    pending[1].resolve(Response.json([PKG(5)]))
    await second
    pending[0].resolve(Response.json([PKG(1), PKG(2), PKG(5)]))
    await first
    await tick()
    expect(explore.state.packages.map((p: any) => p.id)).toEqual([5])
  })

  test('si la API falla, queda en error', async () => {
    for (const fetch of [
      instantFetch(() => new Response('', { status: 500 })).fetch,
      (async () => { throw new TypeError('fetch failed') }) as unknown as typeof globalThis.fetch,
    ]) {
      const explore = createExplore({ fetch, render: () => {} })
      await explore.load()
      expect(explore.state.status).toBe('error')
    }
  })

  test('toggleFavorite cambia al instante y envía PUT o DELETE', async () => {
    const { fetch, calls } = instantFetch((method) =>
      method === 'GET' ? Response.json([PKG(1), PKG(2, { favorite: true })]) : new Response(null, { status: 204 }))
    const explore = createExplore({ fetch, render: () => {} })
    await explore.load()

    const on = explore.toggleFavorite(1)
    expect(explore.state.packages[0].favorite).toBe(true) // optimista: no espera al servidor
    await on
    await explore.toggleFavorite(2)
    expect(explore.state.packages.map((p: any) => p.favorite)).toEqual([true, false])
    expect(calls.slice(1)).toEqual(['PUT /api/favorites/1', 'DELETE /api/favorites/2'])
  })

  test('si guardar el favorito falla, vuelve atrás', async () => {
    for (const fail of [() => new Response('', { status: 500 }), () => { throw new TypeError('offline') }]) {
      const { fetch } = instantFetch((method) => (method === 'GET' ? Response.json([PKG(1)]) : fail()))
      const explore = createExplore({ fetch, render: () => {} })
      await explore.load()
      await explore.toggleFavorite(1)
      expect(explore.state.packages[0].favorite).toBe(false)
    }
  })
})

describe('cardsHtml', () => {
  const ready = (packages: any[], query = '') => ({ status: 'ready' as const, filter: 'all', query, packages })

  test('una tarjeta por paquete con su imagen, días, tipo, favorito y botón de chat', () => {
    const html = cardsHtml(ready([PKG(7, { favorite: true, days: 1, type: 'flight', image: 'plane-front.jpg' })]))
    expect(html).toContain('src="assets/plane-front.jpg"')
    expect(html).toContain('1 día<')
    expect(html).toContain('>Vuelo<')
    expect(html).toContain('>IA<')
    expect(html).toContain('data-fav="7"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('class="circ glass fav on"')
    expect(html).toContain('data-ask="Hotel 7"')
    expect(html.match(/<article/g)).toHaveLength(1)
    expect(cardsHtml(ready([PKG(1), PKG(2)]))).toContain('3 días<')
    expect(html).toContain('aria-label="Guardar en favoritos"')
    expect(html).toContain('aria-label="Planificar este viaje con IA"')
  })

  test('escapa el texto que viene de la API', () => {
    const html = cardsHtml(ready([PKG(1, { name: '<img src=x onerror=alert(1)>', place: '"x"' })]))
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('&quot;x&quot;')
  })

  test('en inglés: etiquetas, días y mensajes', () => {
    const html = cardsHtml(ready([PKG(7, { days: 1, type: 'flight' })]), 'en')
    expect(html).toContain('1 day<')
    expect(html).toContain('>Flight<')
    expect(html).toContain('>AI<')
    expect(html).toContain('aria-label="Save to favorites"')
    expect(cardsHtml(ready([], 'mars'), 'en')).toContain('No trips match “mars”.')
    expect(cardsHtml(ready([], '<b>'), 'en')).toContain('“&lt;b&gt;”')
  })

  test('sin favoritos, explica cómo agregarlos', () => {
    expect(cardsHtml({ status: 'ready' as const, filter: 'all', query: '', favorites: true, packages: [] }))
      .toContain('Aún no tienes favoritos')
  })

  test('mensajes de lista vacía, carga y error', () => {
    expect(cardsHtml(ready([], 'mars'))).toContain('Ningún viaje coincide con “mars”.')
    expect(cardsHtml(ready([]))).toContain('Aún no hay viajes.')
    expect(cardsHtml({ status: 'loading' as const, filter: 'all', query: '', packages: [] })).toContain('Cargando viajes')
    expect(cardsHtml({ status: 'error' as const, filter: 'all', query: '', packages: [] })).toContain('No se pudieron cargar los viajes')
  })
})
