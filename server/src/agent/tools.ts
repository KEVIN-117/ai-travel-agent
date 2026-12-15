import type { Lang } from '../lang'
import type { Database } from 'bun:sqlite'
import { PACKAGE_TYPES, searchPackages, type PackageType } from '../db/packages'
import { WeatherError } from '../services/weather'

type GetWeather = (place: string, days?: number, lang?: Lang) => Promise<unknown>
export type ToolResult = Record<string, unknown>

// Definiciones que se envían al modelo en `tools` (formato de Chat Completions).
export const TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    function: {
      name: 'get_weather',
      description:
        'Clima actual y pronóstico diario de un lugar. Úsala cuando el usuario pregunte por el clima o cuando el plan dependa de él.',
      parameters: {
        type: 'object',
        properties: {
          place: { type: 'string', description: "Ciudad y país, por ejemplo 'Uyuni, BO'" },
          days: { type: 'integer', minimum: 1, maximum: 5, description: 'Días de pronóstico; 1 = solo hoy' },
        },
        required: ['place'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'search_packages',
      description: 'Busca paquetes de viaje del catálogo.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: [...PACKAGE_TYPES] },
          query: { type: 'string', description: 'Destino o palabras clave' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'save_trip',
      description: 'Guarda un plan de viaje solo cuando el usuario lo pide.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          destination: { type: 'string' },
          days: { type: 'integer', minimum: 1 },
          notes: { type: 'string' },
        },
        required: ['title', 'destination', 'days'],
      },
    },
  },
]

const WEATHER_DOWN_HINT =
  'No es un problema del lugar: no pidas más detalle. Dile al usuario que ahora no puedes consultar el clima y sigue sin él.'

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

// El modelo nunca ejecuta nada: pide una herramienta por nombre y con argumentos en texto JSON.
// execute nunca lanza: cualquier problema vuelve al modelo como { error } para que corrija.
export const createTools = ({
  getWeather,
  db,
  conversationId = null,
  lang = 'es',
  log = console.error,
}: {
  getWeather: GetWeather
  db: Database
  conversationId?: string | null
  lang?: Lang
  log?: (line: string) => void // los fallos del servicio de clima quedan en el log del servidor
}) => {
  const insertTrip = db.query<{ id: number }, Record<string, string | number | null>>(
    `INSERT INTO trips (conversation_id, title, destination, days, notes)
     VALUES ($conversationId, $title, $destination, $days, $notes) RETURNING id`,
  )

  const getWeatherTool = async (args: any): Promise<ToolResult> => {
    if (typeof args?.place !== 'string' || !args.place.trim()) {
      return { error: 'place es obligatorio y debe ser texto, por ejemplo "Uyuni, BO"' }
    }
    if (args.days !== undefined && !Number.isInteger(args.days)) {
      return { error: 'days debe ser un entero entre 1 y 5' }
    }
    try {
      return (await getWeather(args.place, args.days ?? 1, lang)) as ToolResult
    } catch (e) {
      // Errores del lugar o de los días: el modelo puede corregirlos.
      if (e instanceof WeatherError && (e.code === 'place_not_found' || e.code === 'invalid_days')) return { error: e.message }
      // El resto (clave rechazada, sin clave, sin red, timeout…) es del servicio: al log, y el modelo sigue sin clima.
      // Los mensajes de WeatherError nunca llevan la clave; de un error inesperado, solo el tipo.
      log(e instanceof WeatherError ? `get_weather: ${e.code} · ${e.message}` : `get_weather: ${(e as Error)?.name}`)
      return { error: 'servicio de clima no disponible', hint: WEATHER_DOWN_HINT }
    }
  }

  const searchPackagesTool = async (args: any): Promise<ToolResult> => {
    if (args?.type !== undefined && !PACKAGE_TYPES.includes(args.type)) {
      return { error: `type debe ser uno de: ${PACKAGE_TYPES.join(', ')}` }
    }
    if (args?.query !== undefined && typeof args.query !== 'string') return { error: 'query debe ser texto' }
    const found = searchPackages(db, { type: args?.type as PackageType | undefined, q: args?.query })
    // Al modelo solo le sirve lo que puede contar: sin imagen ni favorito.
    return { packages: found.slice(0, 10).map(({ id, type, name, place, days }) => ({ id, type, name, place, days })) }
  }

  const saveTripTool = async (args: any): Promise<ToolResult> => {
    if (!isText(args?.title) || !isText(args?.destination)) return { error: 'title y destination son obligatorios' }
    if (!Number.isInteger(args.days) || args.days < 1) return { error: 'days debe ser un entero mayor que 0' }
    if (args.notes !== undefined && typeof args.notes !== 'string') return { error: 'notes debe ser texto' }
    const trip = { title: args.title.trim(), destination: args.destination.trim(), days: args.days as number }
    const notes = args.notes?.trim() || null
    const { id } = insertTrip.get({ conversationId, ...trip, notes })!
    return { saved: true, id, ...trip, ...(notes ? { notes } : {}) }
  }

  const handlers: Record<string, (args: unknown) => Promise<ToolResult>> = {
    get_weather: getWeatherTool,
    search_packages: searchPackagesTool,
    save_trip: saveTripTool,
  }

  const execute = async (name: string, argsText: string): Promise<ToolResult> => {
    const handler = handlers[name]
    if (!handler) return { error: `Herramienta desconocida: ${name}` }
    let args: unknown
    try {
      args = JSON.parse(argsText || '{}')
    } catch {
      return { error: 'Los argumentos no son JSON válido' }
    }
    return handler(args)
  }

  return { definitions: TOOL_DEFINITIONS, execute }
}
