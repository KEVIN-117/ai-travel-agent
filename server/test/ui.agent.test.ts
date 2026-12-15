// Textos que dependen del nombre del agente (ui/agent.js): sin DOM.
import { describe, expect, test } from 'bun:test'
import { chatErrorText, chatLabel, greetingHtml, loadAgentName } from '../../ui/agent.js'

describe('chatLabel', () => {
  test('con nombre lo usa; sin nombre dice IA', () => {
    expect(chatLabel('Hermes')).toBe('Chat con Hermes')
    expect(chatLabel(null)).toBe('Chat con IA')
    expect(chatLabel('Hermes', 'en')).toBe('Chat with Hermes')
    expect(chatLabel(null, 'en')).toBe('Chat with AI')
  })
})

describe('greetingHtml', () => {
  test('se presenta con su nombre, en español', () => {
    const html = greetingHtml('Hermes')
    expect(html).toStartWith('¡Hola! Soy Hermes, tu agente de viajes.')
    expect(html).toContain('clima')
  })

  test('sin nombre se presenta igual, sin nombre', () => {
    expect(greetingHtml(null)).toStartWith('¡Hola! Soy tu agente de viajes.')
  })

  test('en inglés', () => {
    expect(greetingHtml('Hermes', 'en')).toStartWith('Hi! I’m Hermes, your travel agent.')
    expect(greetingHtml(null, 'en')).toStartWith('Hi! I’m your travel agent.')
  })

  test('escapa el nombre (va como HTML en la burbuja)', () => {
    expect(greetingHtml('<b>x</b>')).toContain('&lt;b&gt;x&lt;/b&gt;')
  })
})

describe('loadAgentName', () => {
  const fetchWith = (respond: () => Response | Promise<Response>) => (async () => respond()) as unknown as typeof globalThis.fetch

  test('lee el nombre de GET /api/agent y lo recorta', async () => {
    const urls: string[] = []
    const fetch = (async (url: string) => { urls.push(url); return Response.json({ name: '  Hermes ' }) }) as unknown as typeof globalThis.fetch
    expect(await loadAgentName(fetch)).toBe('Hermes')
    expect(urls).toEqual(['/api/agent'])
  })

  test('null si no hay nombre, si responde con error o si no hay red', async () => {
    expect(await loadAgentName(fetchWith(() => Response.json({ name: null })))).toBeNull()
    expect(await loadAgentName(fetchWith(() => Response.json({ name: '   ' })))).toBeNull()
    expect(await loadAgentName(fetchWith(() => new Response('', { status: 500 })))).toBeNull()
    expect(await loadAgentName(fetchWith(() => { throw new TypeError('offline') }))).toBeNull()
  })
})

describe('chatErrorText', () => {
  test('los errores conocidos del servidor se muestran en el idioma de la UI', () => {
    expect(chatErrorText('rate_limited', 'Estoy con mucha demanda…', 'en')).toBe('I’m getting a lot of requests, try again in a moment.')
    expect(chatErrorText('auth', 'x', 'en')).toBe('I couldn’t connect to the model.')
    expect(chatErrorText('auth', 'x', 'es')).toBe('No pude conectarme al modelo.')
    expect(chatErrorText('offline', '', 'en')).toContain('couldn’t reach the server')
  })

  test('un código desconocido muestra el mensaje del servidor, o uno genérico', () => {
    expect(chatErrorText('raro', 'Mensaje del servidor', 'en')).toBe('Mensaje del servidor')
    expect(chatErrorText('raro', '', 'en')).toBe('Something went wrong, please try again.')
  })
})
