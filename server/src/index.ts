// Punto de entrada: Bun sirve la app exportada por defecto.
import { createApp } from './app'
import { ConfigError, loadConfig } from './config'
import { openDb } from './db'

const config = (() => {
  try {
    return loadConfig(process.env)
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e
    console.error(`\nNo se puede arrancar el servidor:\n${e.message}\n`)
    process.exit(1)
  }
})()

export default createApp({ config, db: openDb() })
