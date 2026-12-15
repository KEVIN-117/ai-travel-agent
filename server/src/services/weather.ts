import type { Lang } from '../lang'
import type { Database } from 'bun:sqlite'

const BASE = 'https://api.openweathermap.org'
const TTL_SECONDS = 10 * 60

type Deps = {
  apiKey: string
  db: Database
  fetch?: typeof fetch
  now?: () => number // epoch en segundos
  timeoutMs?: number
}

export class WeatherError extends Error {
  constructor(public code: string, message: string) {
    super(message)
  }
}

export type DailyForecast = { date: string; min: number; max: number; desc: string }

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// La más repetida; si hay empate, la que apareció primero.
const mostFrequent = (items: string[]) => {
  const counts = new Map<string, number>()
  for (const it of items) counts.set(it, (counts.get(it) ?? 0) + 1)
  return [...counts].reduce((best, cur) => (cur[1] > best[1] ? cur : best))[0]
}

// Bloques de 3 h en UTC → un resumen por día en la hora local del lugar.
const toDaily = (forecast: any): DailyForecast[] => {
  const byDate = new Map<string, any[]>()
  for (const b of forecast.list) {
    const date = new Date((b.dt + forecast.city.timezone) * 1000).toISOString().slice(0, 10)
    byDate.set(date, [...(byDate.get(date) ?? []), b])
  }
  return [...byDate].map(([date, blocks]) => ({
    date,
    min: Math.round(Math.min(...blocks.map((b) => b.main.temp_min))),
    max: Math.round(Math.max(...blocks.map((b) => b.main.temp_max))),
    desc: capitalize(mostFrequent(blocks.map((b) => b.weather[0].description))),
  }))
}

export const createWeatherService = ({
  apiKey,
  db,
  fetch: http = fetch,
  now = () => Math.floor(Date.now() / 1000),
  timeoutMs = 8000,
}: Deps) => {
  const readCache = db.query<{ payload: string }, { key: string; since: number }>(
    'SELECT payload FROM weather_cache WHERE key = $key AND fetched_at > $since',
  )
  const writeCache = db.query(
    'INSERT OR REPLACE INTO weather_cache (key, payload, fetched_at) VALUES ($key, $payload, $at)',
  )

  // Devuelve lo guardado si es más nuevo que `ttl` segundos; si no, llama a `load` y lo guarda.
  // Si `load` lanza un error, no se guarda nada.
  const cached = async <T>(key: string, load: () => Promise<T>, ttl = TTL_SECONDS): Promise<T> => {
    const hit = readCache.get({ key, since: ttl === Infinity ? -1 : now() - ttl })
    if (hit) return JSON.parse(hit.payload)
    const value = await load()
    writeCache.run({ key, payload: JSON.stringify(value), at: now() })
    return value
  }

  // Los mensajes de error nombran solo la ruta: la URL completa lleva la clave en `appid`.
  const get = async (path: string, params: Record<string, string | number>) => {
    const url = new URL(path, BASE)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))
    url.searchParams.set('appid', apiKey)
    let res: Response
    try {
      res = await http(url, { signal: AbortSignal.timeout(timeoutMs) })
    } catch (e) {
      if ((e as Error)?.name === 'TimeoutError') {
        throw new WeatherError('timeout', `OpenWeatherMap tardó más de ${timeoutMs} ms en ${path}`)
      }
      throw new WeatherError('upstream_error', `No se pudo conectar con OpenWeatherMap (${path})`)
    }
    if (res.status === 401 || res.status === 403) {
      throw new WeatherError('unauthorized', `OpenWeatherMap rechazó la clave (${res.status}) en ${path}`)
    }
    if (!res.ok) throw new WeatherError('upstream_error', `OpenWeatherMap respondió ${res.status} en ${path}`)
    return res.json() as Promise<any>
  }

  const getWeather = async (place: string, days = 5, lang: Lang = 'es') => {
    if (!Number.isInteger(days) || days < 1 || days > 5) {
      throw new WeatherError('invalid_days', 'El pronóstico gratuito llega hasta 5 días; pide entre 1 y 5')
    }
    if (!apiKey) throw new WeatherError('not_configured', 'Falta OPENWEATHER_API_KEY en el .env')
    const query = place.trim().toLowerCase()
    const geo = await cached(`geo:${query}`, async () => {
      const [g] = await get('/geo/1.0/direct', { q: place.trim(), limit: 1 })
      if (!g) throw new WeatherError('place_not_found', 'lugar no encontrado')
      // names: el nombre del lugar en cada idioma (las entradas viejas de la caché solo traen name, en español)
      const names = { es: g.local_names?.es ?? g.name, en: g.local_names?.en ?? g.name } as Record<Lang, string>
      return { name: names.es, names, lat: g.lat as number, lon: g.lon as number }
    }, Infinity) // un lugar no se mueve: la geocodificación no vence

    const coords = { lat: geo.lat, lon: geo.lon, units: 'metric', lang }
    const at = `${lang}:${geo.lat.toFixed(2)},${geo.lon.toFixed(2)}` // OpenWeatherMap describe el clima en `lang`
    const [current, daily] = await Promise.all([
      cached(`current:${at}`, async () => {
        const c = await get('/data/2.5/weather', coords)
        return {
          temp: Math.round(c.main.temp) as number,
          desc: capitalize(c.weather[0].description),
          humidity: c.main.humidity as number,
        }
      }),
      cached(`forecast:${at}`, async () => toDaily(await get('/data/2.5/forecast', coords))),
    ])

    return { place: (geo.names?.[lang] ?? geo.name) as string, ...current, daily: daily.slice(0, days) }
  }

  return { getWeather }
}
