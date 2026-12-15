import { describe, expect, test } from 'bun:test'
import { LlmError } from '../../src/llm/errors'
import { withRetry } from '../../src/llm/retry'
import type { AssistantMessage, LlmProvider } from '../../src/llm/types'

const OK: AssistantMessage = { role: 'assistant', content: 'hola' }
const retryable = new LlmError('rate_limited', '429', 429, true)
const final = new LlmError('auth', '401', 401, false)

// Proveedor falso: cada llamada consume el siguiente resultado del guion.
const scripted = (...script: (AssistantMessage | Error)[]) => {
  const calls: unknown[][] = []
  const provider: LlmProvider = {
    async chat(...args) {
      calls.push(args)
      const next = script[Math.min(calls.length - 1, script.length - 1)]
      if (next instanceof Error) throw next
      return next
    },
  }
  return { provider, calls }
}

const setup = (...script: (AssistantMessage | Error)[]) => {
  const s = scripted(...script)
  const waits: number[] = []
  const llm = withRetry(s.provider, { delayMs: 1000, sleep: async (ms) => { waits.push(ms) } })
  return { llm, calls: s.calls, waits }
}

const MSGS = [{ role: 'user' as const, content: 'hola' }]

describe('withRetry', () => {
  test('si sale bien no reintenta y pasa los argumentos tal cual', async () => {
    const { llm, calls, waits } = setup(OK)
    const tools = [{ type: 'function' as const, function: { name: 't', description: 'd', parameters: {} } }]
    expect(await llm.chat(MSGS, tools)).toEqual(OK)
    expect(calls).toEqual([[MSGS, tools]])
    expect(waits).toEqual([])
  })

  test('un error reintentable se reintenta una vez tras la espera', async () => {
    const { llm, calls, waits } = setup(retryable, OK)
    expect(await llm.chat(MSGS)).toEqual(OK)
    expect(calls).toHaveLength(2)
    expect(waits).toEqual([1000])
  })

  test('si vuelve a fallar, corta con el segundo error', async () => {
    const second = new LlmError('upstream', '503', 503, true)
    const { llm, calls } = setup(retryable, second)
    await expect(llm.chat(MSGS)).rejects.toBe(second)
    expect(calls).toHaveLength(2)
  })

  test('un error no reintentable (u otro tipo de error) sale de inmediato', async () => {
    for (const err of [final, new TypeError('bug')]) {
      const { llm, calls, waits } = setup(err)
      await expect(llm.chat(MSGS)).rejects.toBe(err)
      expect(calls).toHaveLength(1)
      expect(waits).toEqual([])
    }
  })
})
