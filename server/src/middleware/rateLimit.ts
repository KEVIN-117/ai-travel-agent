import type { MiddlewareHandler } from 'hono'

export type RateLimitOptions = {
  max: number // máximo de peticiones por ventana e IP
  windowMs: number // duración de la ventana en ms
  now?: () => number // inyectable para pruebas
}

const DEFAULT_MAX = 20
const DEFAULT_WINDOW_MS = 60_000
const MAX_BUCKETS = 10_000 // evita crecimiento ilimitado en memoria

// Extrae la IP real detrás de un proxy reverso (Traefik en Dokploy, Nginx, etc.).
export const clientIp = (headers: Headers): string => {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  return 'unknown'
}

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const n = Number(raw)
  return Number.isInteger(n) && n > 0 ? n : fallback
}

export const rateLimitConfigFromEnv = (env: Record<string, string | undefined>): RateLimitOptions => ({
  max: positiveInt(env.RATE_LIMIT_MAX, DEFAULT_MAX),
  windowMs: positiveInt(env.RATE_LIMIT_WINDOW_MS, DEFAULT_WINDOW_MS),
})

export const createRateLimit = ({ max, windowMs, now = Date.now }: RateLimitOptions): MiddlewareHandler => {
  const buckets = new Map<string, { count: number; resetAt: number }>()

  const prune = (ts: number) => {
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= ts) buckets.delete(key)
    }
  }

  return async (c, next) => {
    const ts = now()
    if (buckets.size >= MAX_BUCKETS) prune(ts)

    const ip = clientIp(c.req.raw.headers)
    const existing = buckets.get(ip)

    if (!existing || existing.resetAt <= ts) {
      buckets.set(ip, { count: 1, resetAt: ts + windowMs })
      await next()
      return
    }

    if (existing.count >= max) {
      const retryAfter = Math.max(1, Math.ceil((existing.resetAt - ts) / 1000))
      c.header('Retry-After', String(retryAfter))
      return c.json(
        { error: { code: 'rate_limited', message: 'Estoy con mucha demanda, intenta en un momento.' } },
        429,
      )
    }

    existing.count += 1
    await next()
  }
}
