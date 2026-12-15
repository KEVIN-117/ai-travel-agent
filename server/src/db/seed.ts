import type { Database } from 'bun:sqlite'

// Los seis paquetes que antes estaban fijos en ui/app.js.
// `image` es el nombre del archivo dentro de ui/assets.
export const PACKAGES = [
  { id: 1, type: 'tour',   name: 'Sea Pearl Beach Resort & Spa', place: 'Inani, Cox’s Bazar',        days: 3, image: 'plane-sky.jpg' },
  { id: 2, type: 'hotel',  name: 'Sea Pearl Beach Resort & Spa', place: 'Inani, Cox’s Bazar',        days: 3, image: 'hotel.jpg' },
  { id: 3, type: 'flight', name: 'Sunrise Runway Escape',        place: 'Dhaka to Cox’s Bazar',      days: 1, image: 'plane-front.jpg' },
  { id: 4, type: 'hotel',  name: 'Bayview Sunset Suites',        place: 'Marine Drive, Cox’s Bazar', days: 4, image: 'hotel.jpg' },
  { id: 5, type: 'tour',   name: 'Above the Clouds Weekend',     place: 'Sylhet Hills',              days: 2, image: 'window.jpg' },
  { id: 6, type: 'flight', name: 'Evening Sky Getaway',          place: 'Chattogram',                days: 5, image: 'plane-sky.jpg' },
] as const

// Inserta los paquetes solo si la tabla está vacía, para no pisar cambios hechos a mano.
export const seed = (db: Database) => {
  const { n } = db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM packages').get()!
  if (n > 0) return
  const insert = db.prepare(
    'INSERT INTO packages (id, type, name, place, days, image) VALUES ($id, $type, $name, $place, $days, $image)',
  )
  db.transaction(() => { for (const p of PACKAGES) insert.run(p) })()
}
