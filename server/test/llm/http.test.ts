import { describe, expect, test } from 'bun:test'
import { LlmError } from '../../src/llm/errors'
import { createJsonHttp } from '../../src/llm/http'

const fakeFetch = (respond: () => Response | Promise<Response>) => {
  const calls: { url: string; init: RequestInit }[] = []
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init })
    return respond()
  }) as unknown as typeof fetch
  return { fn, calls }
}

describe('createJsonHttp.post', () => {
  test('envía JSON con las cabeceras dadas y devuelve el cuerpo parseado', async () => {
    const f = fakeFetch(() => Response.json({ ok: 1 }))
    const http = createJsonHttp({ fetch: f.fn })
    expect(await http.post('https://api.example/x', { headers: { 'x-api-key': 'k' }, body: { a: 1 } })).toEqual({ ok: 1 })

    const { url, init } = f.calls[0]
    expect(url).toBe('https://api.example/x')
    expect(init.method).toBe('POST')
    const headers = new Headers(init.headers)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('x-api-key')).toBe('k')
    expect(JSON.parse(String(init.body))).toEqual({ a: 1 })
  })

  const statuses: [number, string, boolean][] = [
    [400, 'bad_request', false],
    [401, 'auth', false],
    [403, 'auth', false],
    [404, 'bad_request', false],
    [429, 'rate_limited', true],
    [500, 'upstream', true],
    [529, 'upstream', true], // Anthropic: sobrecargado
  ]
  for (const [status, code, retryable] of statuses) {
    test(`HTTP ${status} → ${code} (reintentable: ${retryable})`, async () => {
      const http = createJsonHttp({ fetch: fakeFetch(() => Response.json({ error: 'clave sk-secreta' }, { status })).fn })
      const err = await http.post('https://api.example/x', { headers: {}, body: {} }).catch((e) => e)
      expect(err).toBeInstanceOf(LlmError)
      expect(err).toMatchObject({ code, status, retryable })
      expect(err.message).not.toContain('sk-secreta') // el cuerpo del error puede repetir la clave
    })
  }

  test('sin red → unreachable reintentable', async () => {
    const http = createJsonHttp({ fetch: fakeFetch(() => { throw new TypeError('fetch failed') }).fn })
    await expect(http.post('https://x', { headers: {}, body: {} })).rejects.toMatchObject({ code: 'unreachable', retryable: true })
  })

  test('tiempo agotado → unreachable no reintentable', async () => {
    const hanging = ((_: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))) as unknown as typeof fetch
    const http = createJsonHttp({ fetch: hanging, timeoutMs: 20 })
    await expect(http.post('https://x', { headers: {}, body: {} })).rejects.toMatchObject({ code: 'unreachable', retryable: false })
  })

  test('respuesta OK que no es JSON → upstream', async () => {
    const http = createJsonHttp({ fetch: fakeFetch(() => new Response('<html>')).fn })
    await expect(http.post('https://x', { headers: {}, body: {} })).rejects.toMatchObject({ code: 'upstream' })
  })
})
