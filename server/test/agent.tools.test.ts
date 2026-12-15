import { describe, expect, test } from 'bun:test'
import { createTools } from '../src/agent/tools'
import { openDb } from '../src/db'
import { WeatherError } from '../src/services/weather'

const UYUNI = { place: 'Uyuni', temp: 14, desc: 'Cielo claro', humidity: 30, daily: [] }

const setup = (impl: (place: string, days?: number, lang?: string) => Promise<any> = async () => UYUNI, lang?: 'es' | 'en') => {
  const calls: unknown[][] = []
  const logs: string[] = []
  const db = openDb(':memory:')
  const tools = createTools({
    db,
    lang,
    log: (line) => logs.push(line),
    getWeather: async (...args) => { calls.push(args); return impl(...args) },
  })
  return { tools, calls, db, logs }
}

describe('definiciones', () => {
  test('expone las tres herramientas con el esquema de la arquitectura', () => {
    const { tools } = setup()
    const names = tools.definitions.map((d) => d.function.name)
    expect(names).toEqual(['get_weather', 'search_packages', 'save_trip'])
    const byName = Object.fromEntries(tools.definitions.map((d) => [d.function.name, d.function.parameters as any]))
    expect(byName.search_packages.properties.type.enum).toEqual(['flight', 'hotel', 'tour'])
    expect(byName.save_trip.required).toEqual(['title', 'destination', 'days'])
    const params = tools.definitions[0].function.parameters
    expect(params.required).toEqual(['place'])
    expect(params.properties.days).toMatchObject({ type: 'integer', minimum: 1, maximum: 5 })
  })
})

describe('execute', () => {
  test('get_weather parsea los argumentos y devuelve el clima', async () => {
    const { tools, calls } = setup()
    expect(await tools.execute('get_weather', '{"place":"Uyuni, BO","days":3}')).toEqual(UYUNI)
    expect(calls).toEqual([['Uyuni, BO', 3, 'es']])
  })

  test('days es opcional: por defecto solo hoy', async () => {
    const { tools, calls } = setup()
    await tools.execute('get_weather', '{"place":"Sucre"}')
    expect(calls).toEqual([['Sucre', 1, 'es']])
  })

  test('pide el clima en el idioma de la conversación', async () => {
    const { tools, calls } = setup(undefined, 'en')
    await tools.execute('get_weather', '{"place":"Sucre"}')
    expect(calls).toEqual([['Sucre', 1, 'en']])
  })

  test('argumentos que no son JSON → { error } sin llamar al servicio', async () => {
    const { tools, calls } = setup()
    expect(await tools.execute('get_weather', '{place: Uyuni')).toEqual({
      error: 'Los argumentos no son JSON válido',
    })
    expect(calls).toHaveLength(0)
  })

  test('place vacío o de otro tipo → { error }', async () => {
    const { tools, calls } = setup()
    for (const args of ['{}', '{"place":""}', '{"place":42}', '{"place":"Uyuni","days":"3"}']) {
      expect(await tools.execute('get_weather', args)).toHaveProperty('error')
    }
    expect(calls).toHaveLength(0)
  })

  test('un WeatherError se devuelve como { error } con su mensaje', async () => {
    const { tools } = setup(async () => { throw new WeatherError('place_not_found', 'lugar no encontrado') })
    expect(await tools.execute('get_weather', '{"place":"Atlantis"}')).toEqual({ error: 'lugar no encontrado' })
  })

  test('un error inesperado se devuelve como { error } genérico', async () => {
    const { tools } = setup(async () => { throw new Error('appid=secreto') })
    const r = await tools.execute('get_weather', '{"place":"X"}')
    expect(JSON.stringify(r)).not.toContain('secreto')
    expect(r).toHaveProperty('error')
  })

  test('herramienta desconocida → { error }', async () => {
    const { tools } = setup()
    expect(await tools.execute('book_flight', '{}')).toEqual({ error: 'Herramienta desconocida: book_flight' })
  })
})

describe('search_packages', () => {
  test('busca por tipo y texto y devuelve lo que el modelo necesita', async () => {
    const { tools } = setup()
    expect(await tools.execute('search_packages', '{"type":"hotel","query":"Cox\'s Bazar"}')).toEqual({
      packages: [
        { id: 2, type: 'hotel', name: 'Sea Pearl Beach Resort & Spa', place: 'Inani, Cox’s Bazar', days: 3 },
        { id: 4, type: 'hotel', name: 'Bayview Sunset Suites', place: 'Marine Drive, Cox’s Bazar', days: 4 },
      ],
    })
  })

  test('sin argumentos devuelve el catálogo', async () => {
    const { tools } = setup()
    expect(((await tools.execute('search_packages', '{}')) as any).packages).toHaveLength(6)
  })

  test('tipo inválido → { error }', async () => {
    const { tools } = setup()
    expect(await tools.execute('search_packages', '{"type":"cruise"}')).toHaveProperty('error')
  })
})

describe('save_trip', () => {
  const trips = (db: ReturnType<typeof openDb>) =>
    db.query('SELECT conversation_id, title, destination, days, notes FROM trips').all()

  test('guarda el plan ligado a la conversación', async () => {
    const db = openDb(':memory:')
    db.query("INSERT INTO conversations (id) VALUES ('conv-1')").run()
    const tools = createTools({ db, getWeather: async () => UYUNI, conversationId: 'conv-1' })
    const args = { title: 'Salar en 3 días', destination: 'Uyuni, BO', days: 3, notes: 'Llevar abrigo' }

    const r = await tools.execute('save_trip', JSON.stringify(args))
    expect(r).toEqual({ saved: true, id: 1, ...args })
    expect(trips(db)).toEqual([{ conversation_id: 'conv-1', ...args }])
  })

  test('notes es opcional', async () => {
    const { tools, db } = setup()
    await tools.execute('save_trip', '{"title":"Fin de semana","destination":"Sucre","days":2}')
    expect(trips(db)).toEqual([{ conversation_id: null, title: 'Fin de semana', destination: 'Sucre', days: 2, notes: null }])
  })

  test('argumentos incompletos o inválidos → { error } y no guarda', async () => {
    const { tools, db } = setup()
    for (const args of [
      '{"destination":"Sucre","days":2}',
      '{"title":"x","destination":"","days":2}',
      '{"title":"x","destination":"Sucre","days":0}',
      '{"title":"x","destination":"Sucre","days":1.5}',
      '{"title":"x","destination":"Sucre","days":2,"notes":5}',
    ]) {
      expect(await tools.execute('save_trip', args)).toHaveProperty('error')
    }
    expect(trips(db)).toHaveLength(0)
  })
})

describe('get_weather cuando el servicio de clima falla', () => {
  const UNAVAILABLE = {
    error: 'servicio de clima no disponible',
    hint: 'No es un problema del lugar: no pidas más detalle. Dile al usuario que ahora no puedes consultar el clima y sigue sin él.',
  }

  for (const code of ['unauthorized', 'not_configured', 'timeout', 'upstream_error']) {
    test(`${code} → «servicio de clima no disponible» y queda en el log`, async () => {
      const { tools, logs } = setup(async () => { throw new WeatherError(code, `detalle de ${code}`) })
      expect(await tools.execute('get_weather', '{"place":"Uyuni"}')).toEqual(UNAVAILABLE)
      expect(logs).toEqual([`get_weather: ${code} · detalle de ${code}`])
    })
  }

  test('un error inesperado también: al log va solo el tipo (el mensaje podría llevar la clave)', async () => {
    const { tools, logs } = setup(async () => { throw new TypeError('appid=secreto') })
    expect(await tools.execute('get_weather', '{"place":"Uyuni"}')).toEqual(UNAVAILABLE)
    expect(logs).toEqual(['get_weather: TypeError'])
  })

  test('lugar no encontrado sí es del lugar: el modelo puede pedir más detalle, y no va al log', async () => {
    const { tools, logs } = setup(async () => { throw new WeatherError('place_not_found', 'lugar no encontrado') })
    expect(await tools.execute('get_weather', '{"place":"Atlantis"}')).toEqual({ error: 'lugar no encontrado' })
    expect(logs).toEqual([])
  })
})
