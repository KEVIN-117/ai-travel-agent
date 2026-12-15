import type { AssistantMessage, ChatMessage, ToolDefinition } from '../llm'
import type { Lang } from '../lang'
import type { ToolResult } from './tools'

const MAX_TURNS = 5
// Respaldos que se muestran tal cual, en el idioma de la conversación.
const FALLBACK: Record<Lang, { empty: string; cutOff: string }> = {
  es: {
    empty: 'No tengo una respuesta para eso. ¿Puedes contarme un poco más?',
    cutOff: 'No pude terminar la respuesta esta vez. ¿Puedes reformular la pregunta o hacerla más concreta?',
  },
  en: {
    empty: 'I don’t have an answer for that. Can you tell me a bit more?',
    cutOff: 'I couldn’t finish the answer this time. Can you rephrase the question or make it more specific?',
  },
}

type Chat = (messages: ChatMessage[], tools?: ToolDefinition[]) => Promise<AssistantMessage>
type Tools = {
  definitions: ToolDefinition[]
  execute: (name: string, argsText: string) => Promise<ToolResult>
}

// Lo que pinta la tarjeta del clima en la UI. «humedad»/«humidity» lo escribe la UI en su idioma.
export type CardWeather = { place: string; temp: number; desc: string; humidity?: number }

// También la usa el historial (db/conversations.ts) para reconstruir la tarjeta al recargar.
export const toCard = (r: ToolResult): CardWeather | undefined => {
  if (!r || 'error' in r) return undefined
  const { place, temp, desc, humidity } = r as CardWeather
  return { place, temp, desc, ...(humidity === undefined ? {} : { humidity }) }
}

// El bucle: modelo → (herramientas → modelo)* hasta que conteste sin pedir herramientas.
// El modelo nunca ejecuta nada; solo pide. Este código decide y ejecuta.
export const runAgent = async ({
  chat,
  tools,
  system,
  history = [],
  message,
  lang = 'es',
}: {
  lang?: Lang
  chat: Chat
  tools: Tools
  system: string
  history?: ChatMessage[]
  message: string
}) => {
  const fresh: ChatMessage[] = [{ role: 'user', content: message }]
  const conversation = () => [{ role: 'system', content: system } as ChatMessage, ...history, ...fresh]
  let weather: CardWeather | undefined

  // El texto de respaldo se guarda como un mensaje más, para que se vea igual al recargar.
  const finish = (text: string) => {
    fresh.push({ role: 'assistant', content: text })
    return { text, weather, messages: fresh }
  }

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const reply = await chat(conversation(), tools.definitions)

    if (!reply.tool_calls?.length) {
      const text = reply.content?.trim()
      if (text) {
        fresh.push(reply)
        return { text, weather, messages: fresh }
      }
      return finish(FALLBACK[lang].empty)
    }
    fresh.push(reply)

    for (const call of reply.tool_calls) {
      const result = await tools.execute(call.function.name, call.function.arguments)
      if (call.function.name === 'get_weather') weather = toCard(result) ?? weather
      fresh.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) })
    }
  }

  return finish(FALLBACK[lang].cutOff)
}
