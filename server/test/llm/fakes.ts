import type { JsonHttp } from '../../src/llm/http'

export type Sent = { url: string; headers: Record<string, string>; body: any }

// Transporte falso: anota cada petición y devuelve las respuestas en orden.
export const fakeHttp = (...responses: unknown[]) => {
  const sent: Sent[] = []
  const http: JsonHttp = {
    async post(url, { headers, body }) {
      sent.push({ url, headers, body: structuredClone(body) })
      return responses[Math.min(sent.length - 1, responses.length - 1)]
    },
  }
  return { http, sent }
}
