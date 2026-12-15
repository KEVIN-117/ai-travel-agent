import { describe, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { clientIp, createRateLimit, rateLimitConfigFromEnv } from '../src/middleware/rateLimit'

describe('clientIp', () => {
  test('toma la primera IP de X-Forwarded-For (proxy reverso / Traefik)', () => {
    const h = new Headers({ 'x-forwarded-for': '203.0.113.10, 10.0.0.1' })
    expect(clientIp(h)).toBe('203.0.113.10')
  })

  test('usa X-Real-IP si no hay X-Forwarded-For', () => {
    const h = new Headers({ 'x-real-ip': '198.51.100.42' })
    expect(clientIp(h)).toBe('198.51.100.42')
  })

  test('devuelve unknown si no hay cabeceras de IP', () => {
    expect(clientIp(new Headers())).toBe('unknown')
  })
})

describe('rateLimitConfigFromEnv', () => {
  test('usa valores por defecto si no están definidos o son inválidos', () => {
    expect(rateLimitConfigFromEnv({})).toEqual({ max: 20, windowMs: 60_000 })
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_MAX: '0', RATE_LIMIT_WINDOW_MS: 'abc' })).toEqual({
      max: 20,
      windowMs: 60_000,
    })
  })

  test('acepta enteros positivos desde env', () => {
    expect(rateLimitConfigFromEnv({ RATE_LIMIT_MAX: '10', RATE_LIMIT_WINDOW_MS: '30000' })).toEqual({
      max: 10,
      windowMs: 30_000,
    })
  })
})

describe('createRateLimit', () => {
  const buildApp = (opts: { max: number; windowMs: number; now: () => number }) => {
    const app = new Hono()
    app.use('/api/chat', createRateLimit(opts))
    app.post('/api/chat', (c) => c.json({ ok: true }))
    return app
  }

  test('permite hasta max peticiones y bloquea con 429 + Retry-After + code rate_limited', async () => {
    let clock = 1_000
    const app = buildApp({ max: 2, windowMs: 60_000, now: () => clock })
    const headers = { 'x-forwarded-for': '203.0.113.5' }

    const r1 = await app.request('/api/chat', { method: 'POST', headers })
    const r2 = await app.request('/api/chat', { method: 'POST', headers })
    const r3 = await app.request('/api/chat', { method: 'POST', headers })

    expect(r1.status).toBe(200)
    expect(r2.status).toBe(200)
    expect(r3.status).toBe(429)
    expect(r3.headers.get('retry-after')).toBe('60')
    expect(await r3.json()).toEqual({
      error: { code: 'rate_limited', message: 'Estoy con mucha demanda, intenta en un momento.' },
    })
  })

  test('aísla contadores por IP', async () => {
    let clock = 1_000
    const app = buildApp({ max: 1, windowMs: 60_000, now: () => clock })

    const a1 = await app.request('/api/chat', { method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1' } })
    const a2 = await app.request('/api/chat', { method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1' } })
    const b1 = await app.request('/api/chat', { method: 'POST', headers: { 'x-forwarded-for': '2.2.2.2' } })

    expect(a1.status).toBe(200)
    expect(a2.status).toBe(429)
    expect(b1.status).toBe(200)
  })

  test('reinicia la ventana pasado windowMs', async () => {
    let clock = 1_000
    const app = buildApp({ max: 1, windowMs: 10_000, now: () => clock })
    const headers = { 'x-forwarded-for': '203.0.113.9' }

    expect((await app.request('/api/chat', { method: 'POST', headers })).status).toBe(200)
    expect((await app.request('/api/chat', { method: 'POST', headers })).status).toBe(429)

    clock += 10_000
    expect((await app.request('/api/chat', { method: 'POST', headers })).status).toBe(200)
  })
})
