import { LlmError, type LlmErrorCode } from './errors'

// Transporte JSON compartido por todos los proveedores: tiempo límite y clasificación de errores.
export interface JsonHttp {
  post(url: string, init: { headers: Record<string, string>; body: unknown }): Promise<any>
}

const codeFor = (status: number): LlmErrorCode =>
  status === 401 || status === 403 ? 'auth'
  : status === 429 ? 'rate_limited'
  : status >= 500 ? 'upstream'
  : 'bad_request'

const isRetryable = (status: number) => status === 429 || status >= 500

export const createJsonHttp = ({
  fetch: http = fetch,
  timeoutMs = 60_000,
}: { fetch?: typeof fetch; timeoutMs?: number } = {}): JsonHttp => ({
  async post(url, { headers, body }) {
    let res: Response
    try {
      res = await http(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (e) {
      // Un tiempo agotado no se reintenta: ya esperamos timeoutMs.
      if ((e as Error)?.name === 'TimeoutError') throw new LlmError('unreachable', `El modelo tardó más de ${timeoutMs} ms`)
      throw new LlmError('unreachable', 'No se pudo conectar con el modelo', undefined, true)
    }

    // El cuerpo de un error puede repetir la clave: solo se usa el estado HTTP.
    if (!res.ok) {
      throw new LlmError(codeFor(res.status), `El proveedor respondió ${res.status}`, res.status, isRetryable(res.status))
    }

    try {
      return await res.json()
    } catch {
      throw new LlmError('upstream', 'El proveedor respondió algo que no es JSON')
    }
  },
})
