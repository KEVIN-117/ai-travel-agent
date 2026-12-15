export type LlmErrorCode = 'auth' | 'rate_limited' | 'upstream' | 'bad_request' | 'unreachable' | 'not_configured'

// Error común a todos los proveedores: la ruta de chat solo conoce estos códigos.
export class LlmError extends Error {
  constructor(
    public readonly code: LlmErrorCode,
    message: string,
    public readonly status?: number,
    public readonly retryable = false,
  ) {
    super(message)
    this.name = 'LlmError'
  }
}
