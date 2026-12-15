import type { Database } from 'bun:sqlite'
import { toCard, type CardWeather } from '../agent/loop'
import type { Kind } from '../agent/prompt'
import type { ChatMessage, ToolCall } from '../llm'

const HISTORY_LIMIT = 40

const parseJson = (text: string | null) => {
  try {
    return JSON.parse(text ?? '')
  } catch {
    return undefined
  }
}

type Row = {
  role: ChatMessage['role']
  content: string | null
  tool_calls: string | null
  tool_call_id: string | null
  created_at: string
}

// Fila de SQLite → mensaje con la forma exacta de Chat Completions.
const toMessage = (r: Row): ChatMessage => {
  if (r.role === 'assistant') {
    return { role: 'assistant', content: r.content, ...(r.tool_calls ? { tool_calls: JSON.parse(r.tool_calls) } : {}) }
  }
  if (r.role === 'tool') return { role: 'tool', tool_call_id: r.tool_call_id!, content: r.content ?? '' }
  return { role: r.role, content: r.content ?? '' }
}

export const createConversationStore = (db: Database) => {
  const find = db.query<{ id: string }, { id: string }>('SELECT id FROM conversations WHERE id = $id')
  const create = db.query('INSERT INTO conversations (id, kind) VALUES ($id, $kind)')
  const insert = db.query(
    `INSERT INTO messages (conversation_id, role, content, tool_calls, tool_call_id)
     VALUES ($conversationId, $role, $content, $toolCalls, $toolCallId)`,
  )
  const lastN = db.query<Row, { id: string; limit: number }>(
    `SELECT * FROM (
       SELECT id, role, content, tool_calls, tool_call_id, created_at FROM messages
        WHERE conversation_id = $id ORDER BY id DESC LIMIT $limit
     ) ORDER BY id`,
  )
  const all = db.query<Row, { id: string }>(
    'SELECT role, content, tool_calls, tool_call_id, created_at FROM messages WHERE conversation_id = $id ORDER BY id',
  )

  // Devuelve el id si existe; si no (o no vino), crea una conversación nueva.
  const ensure = (id: string | null | undefined, kind: Kind) => {
    if (id && find.get({ id })) return id
    const fresh = crypto.randomUUID()
    create.run({ id: fresh, kind })
    return fresh
  }

  // Guarda un turno completo de una vez: o se guarda todo, o nada.
  const append = db.transaction((conversationId: string, messages: ChatMessage[]) => {
    for (const m of messages) {
      insert.run({
        conversationId,
        role: m.role,
        content: m.content ?? null,
        toolCalls: m.role === 'assistant' && m.tool_calls ? JSON.stringify(m.tool_calls) : null,
        toolCallId: m.role === 'tool' ? m.tool_call_id : null,
      })
    }
  })

  // Los últimos `limit` mensajes, empezando siempre en un mensaje del usuario:
  // así nunca queda un `tool` sin la llamada que lo pidió.
  const history = (id: string, limit = HISTORY_LIMIT): ChatMessage[] => {
    const rows = lastN.all({ id, limit })
    const start = rows.findIndex((r) => r.role === 'user')
    return start === -1 ? [] : rows.slice(start).map(toMessage)
  }

  // Lo que la UI pinta al recargar: solo burbujas con texto. La respuesta del agente lleva
  // la tarjeta del clima si en ese turno pidió get_weather y salió bien (como en vivo).
  const transcript = (id: string) => {
    if (!find.get({ id })) return null
    type Bubble = { role: ChatMessage['role']; content: string; createdAt: string; weather?: CardWeather }
    const bubbles: Bubble[] = []
    const weatherCalls = new Set<string>()
    let weather: CardWeather | undefined
    for (const r of all.all({ id })) {
      if (r.role === 'user') weather = undefined // cada turno empieza sin clima
      if (r.role === 'assistant' && r.tool_calls) {
        for (const call of JSON.parse(r.tool_calls) as ToolCall[]) {
          if (call.function.name === 'get_weather') weatherCalls.add(call.id)
        }
      }
      if (r.role === 'tool' && r.tool_call_id && weatherCalls.has(r.tool_call_id)) {
        weather = toCard(parseJson(r.content)) ?? weather
      }
      if ((r.role === 'user' || r.role === 'assistant') && r.content) {
        bubbles.push({ role: r.role, content: r.content, createdAt: r.created_at, ...(r.role === 'assistant' && weather ? { weather } : {}) })
        if (r.role === 'assistant') weather = undefined
      }
    }
    return bubbles
  }

  return { ensure, append: (id: string, messages: ChatMessage[]) => append(id, messages), history, transcript }
}
