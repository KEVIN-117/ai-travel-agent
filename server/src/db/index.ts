import { Database } from 'bun:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { seed } from './seed'

// data/app.db junto a server/, sin importar desde dónde se arranque.
// DB_PATH permite otra ruta; ':memory:' sirve para pruebas.
const DEFAULT_PATH = join(import.meta.dir, '../../data/app.db')

export const openDb = (path = process.env.DB_PATH ?? DEFAULT_PATH) => {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { strict: true, create: true })
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA journal_mode = WAL')
  db.exec(readFileSync(join(import.meta.dir, 'schema.sql'), 'utf8'))
  seed(db)
  return db
}
