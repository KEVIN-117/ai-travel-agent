import { LlmError } from './errors'
import type { LlmProvider } from './types'

type RetryOptions = { delayMs?: number; sleep?: (ms: number) => Promise<unknown> }

// Decorator: añade un reintento a cualquier proveedor sin que este lo sepa.
// Solo reintenta lo que suele ser pasajero (429, 5xx, cortes de red), y una sola vez.
export const withRetry = (provider: LlmProvider, { delayMs = 1000, sleep = Bun.sleep }: RetryOptions = {}): LlmProvider => ({
  async chat(messages, tools) {
    try {
      return await provider.chat(messages, tools)
    } catch (e) {
      if (!(e instanceof LlmError) || !e.retryable) throw e
      await sleep(delayMs)
      return provider.chat(messages, tools)
    }
  },
})
