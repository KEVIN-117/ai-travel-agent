import type { Database } from 'bun:sqlite'
import { serveStatic } from '@hono/bun'
import { Hono } from 'hono'
import { runAgent } from './agent/loop'
import { systemPrompt } from './agent/prompt'
import { createTools } from './agent/tools'
import type { Config } from './config'
import { createConversationStore } from './db/conversations'
import { createChatRoutes } from './routes/chat'
import { createPackageRoutes } from './routes/packages'
import { createTripRoutes } from './routes/trips'
import { createWeatherRoutes } from './routes/weather'
import { createLlmProvider } from './llm'
import { createRateLimit, rateLimitConfigFromEnv, type RateLimitOptions } from './middleware/rateLimit'
import { createWeatherService } from './services/weather'

type Deps = {
  config: Config
  db: Database
  fetch?: typeof fetch // las pruebas pasan uno falso: así se simulan el LLM y OpenWeatherMap
  sleep?: (ms: number) => Promise<unknown>
  rateLimit?: RateLimitOptions
}

const error = (code: string, message: string) => ({ error: { code, message } })
const today = () => new Date().toLocaleDateString('sv') // YYYY-MM-DD en la hora del servidor

export const createApp = ({ config, db, fetch: http = fetch, sleep, rateLimit }: Deps) => {
  const weather = createWeatherService({ apiKey: config.openweatherApiKey, db, fetch: http })
  const llm = createLlmProvider(config.llm, { fetch: http, sleep })
  const store = createConversationStore(db)
  const limiter = createRateLimit(rateLimit ?? rateLimitConfigFromEnv(process.env))

  const app = new Hono()

  app.get('/api/health', (c) => c.json({ ok: true }))
  app.get('/api/agent', (c) => c.json({ name: config.agentName.trim() || null }))
  app.use('/api/chat', limiter)
  app.use('/api/weather', limiter)
  app.route('/api', createPackageRoutes(db))
  app.route('/api', createTripRoutes(db))
  app.route('/api', createWeatherRoutes(weather.getWeather))
  app.route(
    '/api',
    createChatRoutes({
      store,
      ask: ({ message, kind, lang, conversationId, history }) =>
        runAgent({
          chat: llm.chat,
          // Por conversación: save_trip guarda el viaje ligado a ella.
          tools: createTools({ getWeather: weather.getWeather, db, conversationId, lang }),
          system: systemPrompt({ kind, today: today(), agentName: config.agentName, lang }),
          history,
          message,
          lang,
        }),
    }),
  )

  app.use('/*', serveStatic({ root: '../ui' }))

  app.notFound((c) =>
    c.req.path.startsWith('/api/') ? c.json(error('not_found', 'Esa ruta no existe'), 404) : c.text('Not Found', 404),
  )
  app.onError((err, c) => {
    console.error(`${c.req.method} ${c.req.path}:`, err.name) // solo el tipo: el mensaje podría llevar datos sensibles
    return c.json(error('internal_error', 'Algo falló, intenta de nuevo.'), 500)
  })

  return app
}
