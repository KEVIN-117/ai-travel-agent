// Se carga antes de cada archivo de prueba (ver bunfig.toml).
// Ninguna prueba debe tocar data/app.db: openDb() sin argumentos usaría DB_PATH.
process.env.DB_PATH = ':memory:'
