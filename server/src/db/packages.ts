import type { Database } from 'bun:sqlite'

export const PACKAGE_TYPES = ['flight', 'hotel', 'tour'] as const
export type PackageType = (typeof PACKAGE_TYPES)[number]

export type Package = {
  id: number
  type: PackageType
  name: string
  place: string
  days: number
  image: string
  favorite: boolean
}

// Minúsculas y apóstrofo curvo → recto, para que "Cox's" encuentre "Cox’s".
const normalize = (s: string) => s.toLowerCase().replaceAll('’', "'")

// Busca en el catálogo. Cada palabra de `q` debe aparecer en el nombre o el lugar.
// Con `favorites`, solo los paquetes marcados como favoritos.
export const searchPackages = (
  db: Database,
  { type, q, favorites = false }: { type?: PackageType; q?: string; favorites?: boolean } = {},
): Package[] => {
  const words = normalize(q ?? '').split(/\s+/).filter(Boolean)
  const params: Record<string, string> = {}
  const where: string[] = []

  if (type) {
    where.push('p.type = $type')
    params.type = type
  }
  if (favorites) where.push('f.package_id IS NOT NULL')
  words.forEach((w, i) => {
    where.push(`instr(replace(lower(p.name || ' ' || p.place), '’', ''''), $w${i}) > 0`)
    params[`w${i}`] = w
  })

  const rows = db
    .query<Omit<Package, 'favorite'> & { favorite: number }, Record<string, string>>(
      `SELECT p.id, p.type, p.name, p.place, p.days, p.image,
              (f.package_id IS NOT NULL) AS favorite
         FROM packages p
         LEFT JOIN favorites f ON f.package_id = p.id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY p.id`,
    )
    .all(params)

  return rows.map((r) => ({ ...r, favorite: r.favorite === 1 }))
}
