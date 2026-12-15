import { describe, expect, test } from 'bun:test'
import { openDb } from '../src/db'
import { searchPackages } from '../src/db/packages'

const db = openDb(':memory:')
const ids = (r: { id: number }[]) => r.map((p) => p.id)

describe('searchPackages', () => {
  test('sin filtros devuelve todo en orden', () => {
    expect(ids(searchPackages(db))).toEqual([1, 2, 3, 4, 5, 6])
  })

  test('filtra por tipo', () => {
    expect(ids(searchPackages(db, { type: 'flight' }))).toEqual([3, 6])
  })

  test('exige todas las palabras, en cualquier orden y sin importar mayúsculas', () => {
    expect(ids(searchPackages(db, { q: 'bazar SEA' }))).toEqual([1, 2])
    expect(ids(searchPackages(db, { q: 'sea sylhet' }))).toEqual([])
  })

  test("el apóstrofo recto encuentra el curvo (Cox's = Cox’s)", () => {
    expect(ids(searchPackages(db, { q: "Cox's Bazar", type: 'hotel' }))).toEqual([2, 4])
  })

  test('marca los favoritos', () => {
    db.query('INSERT INTO favorites (package_id) VALUES (5)').run()
    const r = searchPackages(db, { q: 'sylhet' })
    expect(r).toEqual([
      { id: 5, type: 'tour', name: 'Above the Clouds Weekend', place: 'Sylhet Hills', days: 2, image: 'window.jpg', favorite: true },
    ])
  })
})

describe('searchPackages · solo favoritos', () => {
  test('favorites: true devuelve solo los marcados, y se combina con tipo y texto', () => {
    const db = openDb(':memory:')
    db.query('INSERT INTO favorites (package_id) VALUES (2), (3), (5)').run()
    expect(ids(searchPackages(db, { favorites: true }))).toEqual([2, 3, 5])
    expect(ids(searchPackages(db, { favorites: true, type: 'hotel' }))).toEqual([2])
    expect(ids(searchPackages(db, { favorites: true, q: 'sylhet' }))).toEqual([5])
  })
})
