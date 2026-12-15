import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { WeatherError } from '../services/weather'

type GetWeather = (place: string, days?: number) => Promise<unknown>

const STATUS: Record<string, ContentfulStatusCode> = {
  invalid_days: 400,
  place_not_found: 404,
  upstream_error: 502,
  not_configured: 503,
  unauthorized: 503,
  timeout: 504,
}

const error = (code: string, message: string) => ({ error: { code, message } })

// Recibe getWeather desde fuera para poder probar la ruta sin red.
export const createWeatherRoutes = (getWeather: GetWeather) => {
  const routes = new Hono()

  // GET /api/weather?place=&days=   (para pruebas y depuración)
  routes.get('/weather', async (c) => {
    const place = c.req.query('place')?.trim()
    if (!place) return c.json(error('invalid_place', 'Falta el parámetro place, por ejemplo ?place=Uyuni'), 400)
    const rawDays = c.req.query('days')
    const days = rawDays === undefined ? 5 : Number(rawDays) // el servicio valida el rango

    try {
      return c.json(await getWeather(place, days))
    } catch (e) {
      if (e instanceof WeatherError) return c.json(error(e.code, e.message), STATUS[e.code] ?? 500)
      console.error('GET /api/weather:', (e as Error)?.name) // solo el tipo: el mensaje podría llevar la clave
      return c.json(error('internal_error', 'Algo falló al consultar el clima'), 500)
    }
  })

  return routes
}
