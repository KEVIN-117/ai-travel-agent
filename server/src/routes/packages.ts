import type { Database } from 'bun:sqlite'
import { Hono } from 'hono'
import { PACKAGE_TYPES, searchPackages, type PackageType } from '../db/packages'

const error = (code: string, message: string) => ({ error: { code, message } })

export const createPackageRoutes = (db: Database) => {
  const packages = new Hono()

  // GET /api/packages?type=&q=&favorites=1
  packages.get('/packages', (c) => {
    const type = c.req.query('type')?.trim() || undefined
    const q = c.req.query('q')?.trim() || undefined

    if (type && type !== 'all' && !PACKAGE_TYPES.includes(type as PackageType)) {
      return c.json(error('invalid_type', `type debe ser uno de: all, ${PACKAGE_TYPES.join(', ')}`), 400)
    }

    const favorites = c.req.query('favorites') === '1'
    return c.json(searchPackages(db, { type: type === 'all' ? undefined : (type as PackageType), q, favorites }))
  })

  // Lee y valida :packageId; devuelve null si no es un paquete existente.
  const packageId = (raw: string) => {
    const id = Number(raw)
    if (!Number.isInteger(id) || id <= 0) return null
    return db.query<{ id: number }, { id: number }>('SELECT id FROM packages WHERE id = $id').get({ id })?.id ?? null
  }

  // PUT /api/favorites/:packageId  (idempotente)
  packages.put('/favorites/:packageId', (c) => {
    const id = packageId(c.req.param('packageId'))
    if (id === null) return c.json(error('package_not_found', 'El paquete no existe'), 404)
    db.query('INSERT OR IGNORE INTO favorites (package_id) VALUES ($id)').run({ id })
    return c.body(null, 204)
  })

  // DELETE /api/favorites/:packageId  (idempotente)
  packages.delete('/favorites/:packageId', (c) => {
    const id = packageId(c.req.param('packageId'))
    if (id === null) return c.json(error('package_not_found', 'El paquete no existe'), 404)
    db.query('DELETE FROM favorites WHERE package_id = $id').run({ id })
    return c.body(null, 204)
  })

  return packages
}
