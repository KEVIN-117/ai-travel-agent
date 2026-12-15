import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Kind } from '../agent/prompt'
import type { createConversationStore } from '../db/conversations'
import { isLang, LANGS, type Lang } from '../lang'
import { LlmError, type ChatMessage } from '../llm'

const KINDS: Kind[] = ['flight', 'hotel', 'tour']
const MAX_LENGTH = 2000

type Store = ReturnType<typeof createConversationStore>
type Ask = (input: {
  message: string
  kind: Kind
  lang: Lang
  conversationId: string
  history: ChatMessage[]
}) => Promise<{ text: string; weather?: unknown; messages: ChatMessage[] }>

// Qué ve el usuario cuando falla el modelo (tabla "Claves y errores" de la arquitectura).
const LLM_FAILURES: Record<string, [ContentfulStatusCode, string]> = {
  auth: [502, 'No pude conectarme al modelo.'],
  bad_request: [502, 'No pude conectarme al modelo.'],
  rate_limited: [503, 'Estoy con mucha demanda, intenta en un momento.'],
  upstream: [503, 'Estoy con mucha demanda, intenta en un momento.'],
  not_configured: [503, 'El agente todavía no está configurado.'],
  unreachable: [503, 'No pude conectarme al modelo. Revisa la conexión e intenta en un momento.'],
}

const error = (code: string, message: string) => ({ error: { code, message } })

export const createChatRoutes = ({ store, ask }: { store: Store; ask: Ask }) => {
  const routes = new Hono()

  // POST /api/chat  { conversationId?, message, kind?, lang? } → { conversationId, text, weather? }
  routes.post('/chat', async (c) => {
    let body: any
    try {
      body = await c.req.json()
    } catch {
      return c.json(error('invalid_json', 'El cuerpo debe ser JSON'), 400)
    }

    const message = typeof body?.message === 'string' ? body.message.trim() : ''
    if (!message) return c.json(error('invalid_message', 'Escribe un mensaje'), 400)
    if (message.length > MAX_LENGTH) {
      return c.json(error('message_too_long', `El mensaje no puede pasar de ${MAX_LENGTH} caracteres`), 400)
    }
    const kind: Kind = body.kind ?? 'flight'
    if (!KINDS.includes(kind)) return c.json(error('invalid_kind', `kind debe ser uno de: ${KINDS.join(', ')}`), 400)
    const lang = body.lang ?? 'es' // idioma en que responde el agente
    if (!isLang(lang)) return c.json(error('invalid_lang', `lang debe ser uno de: ${LANGS.join(', ')}`), 400)

    // Un id que no conocemos (por ejemplo, de una base borrada) abre una conversación nueva.
    const conversationId = store.ensure(typeof body.conversationId === 'string' ? body.conversationId : null, kind)

    try {
      const history = store.history(conversationId)
      const { text, weather, messages } = await ask({ message, kind, lang, conversationId, history })
      store.append(conversationId, messages) // solo si salió bien: nada de mensajes sin respuesta
      return c.json({ conversationId, text, ...(weather ? { weather } : {}) })
    } catch (e) {
      if (e instanceof LlmError && LLM_FAILURES[e.code]) {
        const [status, friendly] = LLM_FAILURES[e.code]
        console.error(`POST /api/chat: ${e.code} ${e.status ?? ''}`.trim())
        return c.json(error(e.code, friendly), status)
      }
      console.error('POST /api/chat:', (e as Error)?.name)
      return c.json(error('internal_error', 'Algo falló, intenta de nuevo.'), 500)
    }
  })

  // GET /api/conversations/:id/messages → [{ role, content, createdAt }] para recargar el chat
  routes.get('/conversations/:id/messages', (c) => {
    const messages = store.transcript(c.req.param('id'))
    if (!messages) return c.json(error('conversation_not_found', 'La conversación no existe'), 404)
    return c.json(messages)
  })

  return routes
}
