import type { ChatMessage, ToolDefinition } from '../../src/llm/types'

export const TOOLS: ToolDefinition[] = [{
  type: 'function',
  function: { name: 'get_weather', description: 'Clima', parameters: { type: 'object', properties: { place: { type: 'string' } }, required: ['place'] } },
}]

export const CONVERSATION: ChatMessage[] = [
  { role: 'system', content: 'Eres un agente.' },
  { role: 'user', content: '¿clima?' },
  {
    role: 'assistant', content: 'Consulto.', tool_calls: [
      { id: 'a', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Sucre"}' }, signature: 'sig-a' },
      { id: 'b', type: 'function', function: { name: 'get_weather', arguments: '{"place":"Uyuni"}' } },
    ],
  },
  { role: 'tool', tool_call_id: 'a', content: '{"temp":20}' },
  { role: 'tool', tool_call_id: 'b', content: '{"error":"lugar no encontrado"}' },
  { role: 'assistant', content: 'Listo.' },
  { role: 'user', content: 'gracias' },
]
