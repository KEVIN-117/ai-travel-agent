-- Esquema de la prueba de concepto (ver arquitectura.md, "Modelo de datos").
-- Se aplica en cada arranque: IF NOT EXISTS lo hace idempotente.

CREATE TABLE IF NOT EXISTS conversations (
  id         TEXT PRIMARY KEY,          -- UUID que el navegador guarda en localStorage
  kind       TEXT NOT NULL DEFAULT 'flight' CHECK (kind IN ('flight','hotel','tour')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('system','user','assistant','tool')),
  content         TEXT,                 -- puede ser NULL si el asistente solo pidió herramientas
  tool_calls      TEXT,                 -- JSON con las llamadas que pidió el modelo
  tool_call_id    TEXT,                 -- en mensajes 'tool': a qué llamada responde
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS packages (
  id    INTEGER PRIMARY KEY,
  type  TEXT NOT NULL CHECK (type IN ('flight','hotel','tour')),
  name  TEXT NOT NULL,
  place TEXT NOT NULL,
  days  INTEGER NOT NULL,
  image TEXT NOT NULL                   -- nombre del archivo en ui/assets
);

CREATE TABLE IF NOT EXISTS favorites (
  package_id INTEGER PRIMARY KEY REFERENCES packages(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS trips (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT REFERENCES conversations(id),
  title           TEXT NOT NULL,
  destination     TEXT NOT NULL,
  days            INTEGER NOT NULL,
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS weather_cache (
  key        TEXT PRIMARY KEY,          -- por ejemplo 'forecast:-20.46,-66.83'
  payload    TEXT NOT NULL,             -- JSON ya resumido
  fetched_at INTEGER NOT NULL           -- epoch en segundos; se descarta pasados 10 minutos
);
