import type { Database } from 'bun:sqlite'
import { Hono } from 'hono'

type Trip = { id: number; title: string; destination: string; days: number; notes: string | null; createdAt: string }

const notFound = { error: { code: 'trip_not_found', message: 'El viaje no existe' } }

// Los viajes que el agente guardó con save_trip (vista «Guardados» de la UI).
export const createTripRoutes = (db: Database) => {
  const trips = new Hono()
  const list = db.query<Trip, []>(
    `SELECT id, title, destination, days, notes, created_at AS createdAt
       FROM trips ORDER BY created_at DESC, id DESC`,
  )
  const remove = db.query<null, { id: number }>('DELETE FROM trips WHERE id = $id')

  // GET /api/trips  (el más reciente primero)
  trips.get('/trips', (c) => c.json(list.all()))

  // DELETE /api/trips/:id
  trips.delete('/trips/:id', (c) => {
    const id = Number(c.req.param('id'))
    if (!Number.isInteger(id) || id <= 0) return c.json(notFound, 404)
    const { changes } = remove.run({ id })
    return changes ? c.body(null, 204) : c.json(notFound, 404)
  })

  return trips
}
