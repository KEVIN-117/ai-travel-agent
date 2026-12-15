import { describe, expect, test } from 'bun:test'
import { openDb } from '../src/db'
import { createWeatherService } from '../src/services/weather'

// --- Datos con la forma real de OpenWeatherMap (recortados) ---
const GEO = [{ name: 'Uyuni', local_names: { es: 'Uyuni' }, lat: -20.4597, lon: -66.8251, country: 'BO' }]
const CURRENT = { main: { temp: 14.4, humidity: 30 }, weather: [{ description: 'cielo claro' }] }
// timezone -14400 = UTC-4 (Bolivia). Bloques de 3 h en UTC.
const block = (dt_txt: string, min: number, max: number, description: string) => ({
  dt: Date.parse(dt_txt.replace(' ', 'T') + 'Z') / 1000,
  dt_txt,
  main: { temp_min: min, temp_max: max },
  weather: [{ description }],
})
const FORECAST = {
  city: { timezone: -14400 },
  list: [
    block('2026-12-14 18:00:00', 12, 15, 'cielo claro'),       // 14:00 local, día 14
    block('2026-12-14 21:00:00', 10, 13, 'cielo claro'),       // 17:00 local, día 14
    block('2026-12-15 03:00:00', 2, 5, 'nubes dispersas'),     // 23:00 local, ¡todavía día 14!
    block('2026-12-15 12:00:00', 4, 9, 'lluvia ligera'),       // 08:00 local, día 15
    block('2026-12-15 15:00:00', 8, 16, 'lluvia ligera'),      // 11:00 local, día 15
    block('2026-12-15 18:00:00', 11, 17, 'nubes'),             // 14:00 local, día 15
    block('2026-12-16 15:00:00', 9, 18, 'cielo claro'),        // día 16
  ],
}

// fetch falso: responde según la ruta y anota cada URL pedida.
const fakeFetch = (routes: Record<string, unknown> = {}) => {
  const calls: URL[] = []
  const data: Record<string, unknown> = {
    '/geo/1.0/direct': GEO, '/data/2.5/weather': CURRENT, '/data/2.5/forecast': FORECAST, ...routes,
  }
  const fn = async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input)
    calls.push(url)
    const body = data[url.pathname]
    if (body instanceof Response) return body
    return Response.json(body)
  }
  return { fn: fn as unknown as typeof fetch, calls }
}

const setup = (routes?: Record<string, unknown>) => {
  const f = fakeFetch(routes)
  const clock = { now: 1_800_000_000 }
  const service = createWeatherService({
    apiKey: 'test-key', db: openDb(':memory:'), fetch: f.fn, now: () => clock.now,
  })
  return { ...f, clock, service }
}

describe('getWeather', () => {
  test('combina geocoding, clima actual y pronóstico', async () => {
    const { service, calls } = setup()
    const w = await service.getWeather('Uyuni, BO')

    expect(w).toMatchObject({ place: 'Uyuni', temp: 14, desc: 'Cielo claro', humidity: 30 })

    const geo = calls.find((u) => u.pathname === '/geo/1.0/direct')!
    expect(geo.searchParams.get('q')).toBe('Uyuni, BO')
    expect(geo.searchParams.get('appid')).toBe('test-key')
    const current = calls.find((u) => u.pathname === '/data/2.5/weather')!
    expect(current.searchParams.get('units')).toBe('metric')
    expect(current.searchParams.get('lang')).toBe('es')
    expect(current.searchParams.get('lat')).toBe('-20.4597')
  })
})

describe('pronóstico diario', () => {
  test('agrupa por día local con mínima, máxima y la descripción más frecuente', async () => {
    const { service } = setup()
    const w = await service.getWeather('Uyuni, BO')
    expect(w.daily).toEqual([
      { date: '2026-12-14', min: 2, max: 15, desc: 'Cielo claro' },
      { date: '2026-12-15', min: 4, max: 17, desc: 'Lluvia ligera' },
      { date: '2026-12-16', min: 9, max: 18, desc: 'Cielo claro' },
    ])
  })

  test('days recorta el pronóstico; 1 = solo hoy', async () => {
    const { service } = setup()
    expect((await service.getWeather('Uyuni', 1)).daily.map((d) => d.date)).toEqual(['2026-12-14'])
    expect((await service.getWeather('Uyuni', 2)).daily).toHaveLength(2)
  })

  test('más de 5 días o menos de 1 es un error claro, sin llamar a la API', async () => {
    const { service, calls } = setup()
    for (const days of [0, 6, 2.5]) {
      await expect(service.getWeather('Uyuni', days)).rejects.toMatchObject({ code: 'invalid_days' })
    }
    expect(calls).toHaveLength(0)
  })
})

describe('errores', () => {
  test('lugar que no existe → place_not_found', async () => {
    const { service, calls } = setup({ '/geo/1.0/direct': [] })
    await expect(service.getWeather('Atlantis')).rejects.toMatchObject({
      code: 'place_not_found', message: 'lugar no encontrado',
    })
    expect(calls).toHaveLength(1) // no pide clima de un lugar desconocido
  })

  test('clave rechazada (401/403) → unauthorized, sin la clave en el mensaje', async () => {
    for (const status of [401, 403]) {
      const { service } = setup({ '/geo/1.0/direct': new Response('{"cod":401}', { status }) })
      const err = await service.getWeather('Uyuni').catch((e) => e)
      expect(err.code).toBe('unauthorized')
      expect(err.message).toBe(`OpenWeatherMap rechazó la clave (${status}) en /geo/1.0/direct`)
      expect(err.message).not.toContain('test-key')
    }
  })

  test('otra respuesta no OK → upstream_error, sin la clave en el mensaje', async () => {
    const { service } = setup({ '/data/2.5/weather': new Response('{"cod":500}', { status: 500 }) })
    const err = await service.getWeather('Uyuni').catch((e) => e)
    expect(err.code).toBe('upstream_error')
    expect(err.message).not.toContain('test-key')
    expect(err.message).not.toContain('appid')
  })

  test('sin clave configurada → not_configured, sin llamar a la API', async () => {
    const f = fakeFetch()
    const service = createWeatherService({ apiKey: '', db: openDb(':memory:'), fetch: f.fn })
    await expect(service.getWeather('Uyuni')).rejects.toMatchObject({ code: 'not_configured' })
    expect(f.calls).toHaveLength(0)
  })

  test('si OpenWeatherMap tarda más del límite → timeout', async () => {
    // fetch que nunca responde hasta que lo cancelan con la señal.
    const hanging = ((_: URL, init?: RequestInit) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)),
      )) as unknown as typeof fetch
    const service = createWeatherService({
      apiKey: 'test-key', db: openDb(':memory:'), fetch: hanging, timeoutMs: 20,
    })
    await expect(service.getWeather('Uyuni')).rejects.toMatchObject({ code: 'timeout' })
  })
})

describe('caché de 10 minutos', () => {
  test('repetir el mismo lugar no vuelve a llamar a la API', async () => {
    const { service, calls, clock } = setup()
    const first = await service.getWeather('Uyuni, BO')
    expect(calls).toHaveLength(3)

    clock.now += 599
    expect(await service.getWeather('uyuni, bo ')).toEqual(first) // mayúsculas y espacios dan igual
    expect(await service.getWeather('Uyuni, BO', 1)).toMatchObject({ daily: [first.daily[0]] })
    expect(calls).toHaveLength(3)
  })

  test('pasados 10 minutos consulta de nuevo el clima', async () => {
    const { service, calls, clock } = setup()
    await service.getWeather('Uyuni')
    clock.now += 601
    await service.getWeather('Uyuni')
    const paths = calls.slice(3).map((u) => u.pathname).sort()
    expect(paths).toEqual(['/data/2.5/forecast', '/data/2.5/weather'])
  })

  test('guarda en weather_cache con la clave por coordenadas', async () => {
    const db = openDb(':memory:')
    const f = fakeFetch()
    await createWeatherService({ apiKey: 'k', db, fetch: f.fn, now: () => 1000 }).getWeather('Uyuni')
    const keys = db.query<{ key: string }, []>('SELECT key FROM weather_cache ORDER BY key').all().map((r) => r.key)
    expect(keys).toEqual(['current:es:-20.46,-66.83', 'forecast:es:-20.46,-66.83', 'geo:uyuni'])
  })

  test('cada idioma tiene su caché; el geocoding se comparte', async () => {
    const { service, calls } = setup()
    await service.getWeather('Uyuni')
    await service.getWeather('Uyuni', 5, 'en')
    const later = calls.slice(3)
    expect(later.map((u) => u.pathname).sort()).toEqual(['/data/2.5/forecast', '/data/2.5/weather'])
    expect(later.every((u) => u.searchParams.get('lang') === 'en')).toBe(true)
  })

  test('los errores no se guardan', async () => {
    const { service, calls } = setup({ '/geo/1.0/direct': [] })
    await service.getWeather('Atlantis').catch(() => {})
    await service.getWeather('Atlantis').catch(() => {})
    expect(calls).toHaveLength(2)
  })
})
