# Arquitectura del agente de viajes con IA

Nació como copia del Claude Doc del 14 de diciembre de 2026 y desde entonces se actualiza con lo construido. Esta versión refleja los seis pasos del plan terminados y el cambio a proveedores de LLM intercambiables. Los diagramas van en texto.

## Resumen

La prueba de concepto demuestra una sola cosa: el agente conversa en la UI que ya existe, consulta OpenWeatherMap cuando el viaje lo pide y responde con el clima real dentro del chat. Todo corre en un servidor TypeScript con Bun que sirve la UI, guarda las conversaciones en SQLite y es el único lugar donde viven las claves.

- **Punto de partida:** la UI en `ui/` (HTML, CSS y JS propios). Su función `sendToAgent()` llama a `POST /api/chat` y recibe `{ text, weather: { place, temp, desc, humidity } }`.
- **Dentro del alcance:** chat con llamadas a herramientas, clima actual y pronóstico de 5 días, búsqueda de paquetes de ejemplo, viajes guardados e historial que sobrevive a recargar la página.
- **Modelo intercambiable:** el agente no depende de un proveedor. OpenAI, Claude, Gemini y las APIs compatibles con Chat Completions se eligen con variables de entorno, sin tocar código (ver [Proveedores de LLM](#proveedores-de-llm)).
- **Fuera del alcance:** reservas y pagos reales, cuentas de usuario, respuestas en streaming. Se pueden agregar después sin cambiar la estructura.
- **Nombre del agente:** vive en una sola variable, `AGENT_NAME` (por ejemplo, Hermes). Lo usan el prompt y la UI (`GET /api/agent`: saludo y botones «Chat con …»). Si está vacía, el agente no se presenta con nombre y la UI dice «Chat con IA».

## Stack

TypeScript con Bun, Hono y SQLite: es el mismo lenguaje que ya usa `app.js`, y Bun trae SQLite, `fetch`, `.env` y pruebas sin instalar nada más. La alternativa es Go, que conviene si quieres practicar un lenguaje tipado y compilado.

| Capa | Elegido | Alternativa | Por qué |
| --- | --- | --- | --- |
| Lenguaje | TypeScript | Go | Un solo lenguaje en el front y el back; menos cambio de contexto al enseñarlo |
| Runtime | Bun | Binario de Go | Bun ejecuta TS directo, lee `.env` solo y trae `bun test` |
| Framework HTTP | Hono | `net/http` | Hono es pequeño, con rutas claras y sin magia; se lee en una tarde |
| Base de datos | SQLite con `bun:sqlite` | SQLite con `modernc.org/sqlite` | Un archivo, cero servidores; suficiente para una prueba de concepto |
| LLM | Cualquier proveedor detrás de la interfaz `LlmProvider` | La misma | OpenAI, Anthropic (Claude), Gemini y APIs compatibles con Chat Completions; se elige con `LLM_PROVIDER` |
| Clima | OpenWeatherMap (geocoding, actual, pronóstico 5 días) | La misma | Es requisito del proyecto |
| Front | La UI actual en HTML, CSS y JS | La misma | Cumple la meta de no usar librerías de UI |

- **Por qué no Next.js o SvelteKit:** la UI ya existe sin framework. Un framework de páginas obligaría a reescribirla y no aporta nada a esta prueba.
- **Cuándo elegir Go:** si el objetivo de aprendizaje es tipado estricto, concurrencia o un binario único para desplegar. El diseño de este documento no cambia, solo la sintaxis.
- **Sin SDK de ningún proveedor:** las llamadas se hacen con `fetch`, para que se vea el JSON real que va y viene. Cada adaptador traduce a mano al formato de su API, y eso también evita depender de tres SDK distintos.

## Componentes

Todo pasa por un solo servidor: el navegador nunca llama al modelo ni a OpenWeatherMap directamente.

```text
Navegador (ui/) ──JSON──▶ Servidor Bun + Hono (.env con las claves)
                            index.ts: valida el .env → createApp(config, db)
                            Rutas: /api/chat · /api/conversations · /api/packages · /api/favorites · /api/weather
                              │
                            Agente: loop.ts + tools.ts + prompt.ts
                              │                 │                          │
                            SQLite           LlmProvider (src/llm)       Servicio de clima + caché
                            (data/app.db)       │                          │
                                       openai · anthropic · gemini      OpenWeatherMap
                                       (+ groq, openrouter, ollama…)    geocoding, actual, pronóstico
```

Las rutas reciben el JSON de la UI. Las de paquetes y favoritos leen SQLite directo; la de chat le pasa el mensaje y el historial al agente, que es la única pieza que habla con el modelo, y solo a través de la interfaz `LlmProvider`.

Cada pieza recibe sus dependencias desde fuera (la base, el `fetch`, el proveedor, el reloj). Por eso `createApp` se puede armar en las pruebas con un `fetch` falso que simula al modelo y a OpenWeatherMap.

## Flujo del agente

El modelo nunca ejecuta nada: responde pidiendo herramientas, el servidor ejecuta cada una y le devuelve los resultados hasta que el modelo escribe la respuesta final.

```text
La UI envía el mensaje (POST /api/chat)
  → El servidor arma la conversación (system + últimos 40 mensajes + mensaje nuevo)
  → LlmProvider.chat(mensajes, 3 tools)   ← el adaptador traduce al formato del proveedor elegido
  → ¿Pidió herramientas?
       sí → Ejecuta cada herramienta, agrega mensajes role: tool → vuelve a llamar al modelo (máx. 5 vueltas)
       no → Guarda el turno y responde { text, weather } → La UI pinta la burbuja y la tarjeta del clima
```

1. Internamente, la respuesta del modelo trae `tool_calls`, una lista con `id`, `function.name` y `function.arguments` (un texto JSON que hay que parsear y validar). Es el formato de Chat Completions; los adaptadores de Anthropic y Gemini traducen sus bloques `tool_use` y `functionCall` a esta misma forma.
2. Por cada llamada, el servidor agrega un mensaje `{ role: "tool", tool_call_id, content }` con el resultado en JSON. Las herramientas nunca lanzan errores: cualquier problema vuelve al modelo como `{ error }` para que corrija.
3. Vuelve a llamar al modelo con todo el historial. Si ya no pide herramientas, su texto es la respuesta.
4. El límite de 5 vueltas evita que un error deje al agente dando vueltas y gastando llamadas. Si se alcanza, responde con un texto honesto, que también se guarda.
5. El turno completo (usuario, pedidos de herramientas, resultados y respuesta) se guarda solo si salió bien. Si el modelo falla, no queda un mensaje sin respuesta en el historial.

## Proveedores de LLM

El agente depende de una sola interfaz. Cambiar de modelo es cambiar el `.env`; agregar un proveedor compatible con Chat Completions es agregar una línea al catálogo.

```ts
interface LlmProvider {
  chat(messages: ChatMessage[], tools?: ToolDefinition[]): Promise<AssistantMessage>
}
```

```text
config.ts ──LlmConfig──▶ factory.ts ── catálogo: ¿qué protocolo habla? ──▶ adaptador
                                    └─ http.ts (transporte) ─┘                    │
                                                                  withRetry(adaptador) = LlmProvider
```

| Pieza | Patrón / principio | Qué hace |
| --- | --- | --- |
| `llm/types.ts`: `LlmProvider` | Strategy, inversión de dependencias | El agente solo conoce la interfaz, nunca un proveedor concreto |
| `llm/providers/{openai,anthropic,gemini}.ts` | Adapter, responsabilidad única | Cada uno traduce el formato interno al de su API y de vuelta, con funciones puras `toWire` y `fromWire` |
| `llm/http.ts` | Responsabilidad única, sin duplicar código | Transporte JSON compartido: tiempo límite y clasificación de errores en un solo lugar |
| `llm/retry.ts`: `withRetry` | Decorator | Añade un reintento a cualquier proveedor sin que este lo sepa |
| `llm/catalog.ts` + `llm/factory.ts` | Factory, Registry, abierto/cerrado | El catálogo es solo datos; la fábrica elige el adaptador por protocolo y le pone transporte y reintento |
| `test/llm/contract.test.ts` | Sustitución de Liskov | La misma suite de escenarios corre contra los tres adaptadores |

**Catálogo** (`LLM_PROVIDER`):

| Proveedor | Protocolo | URL por defecto | ¿Clave? |
| --- | --- | --- | --- |
| `openai` | openai | `https://api.openai.com/v1` | Sí |
| `anthropic` | anthropic | `https://api.anthropic.com/v1` | Sí |
| `gemini` | gemini | `https://generativelanguage.googleapis.com/v1beta` | Sí |
| `groq` | openai | `https://api.groq.com/openai/v1` | Sí |
| `openrouter` | openai | `https://openrouter.ai/api/v1` | Sí |
| `mistral` | openai | `https://api.mistral.ai/v1` | Sí |
| `deepseek` | openai | `https://api.deepseek.com/v1` | Sí |
| `xai` | openai | `https://api.x.ai/v1` | Sí |
| `ollama` | openai | `http://localhost:11434/v1` | No |
| `openai-compatible` | openai | — (hay que dar `LLM_BASE_URL`) | No |

**Lo que cada adaptador resuelve:**

- **openai** (`POST /chat/completions`): el formato interno es casi el suyo. Arma cada mensaje campo por campo para que los datos internos (como `signature`) no salgan, y sin clave no envía `Authorization`.
- **anthropic** (`POST /messages`, cabeceras `x-api-key` y `anthropic-version`): el mensaje de sistema va aparte en `system`; las herramientas usan `input_schema`; los pedidos son bloques `tool_use`; todos los resultados seguidos van juntos como bloques `tool_result` en un solo mensaje del usuario; `max_tokens` es obligatorio (1024).
- **gemini** (`POST /models/{modelo}:generateContent`, cabecera `x-goog-api-key`, nunca la clave en la URL): el sistema va en `systemInstruction`, el asistente se llama `model` y las herramientas son `functionDeclarations`. Cada `functionResponse` lleva el **nombre** de la función, así que el adaptador recuerda qué nombre corresponde a cada id. Guarda el `thoughtSignature` de cada `functionCall` y lo devuelve en la siguiente vuelta, porque los modelos recientes lo exigen. Las partes de razonamiento (`thought`) no entran al texto.

**Para un protocolo nuevo:** escribe su adaptador en `providers/`, regístralo en `ADAPTERS` (`factory.ts`), agrega sus entradas al catálogo y súmalo a la prueba de contrato.

## Herramientas del agente

| Herramienta | Qué hace | Fuente |
| --- | --- | --- |
| `get_weather` | Clima actual y pronóstico de hasta 5 días de un lugar | OpenWeatherMap: geocoding, `weather` y `forecast` |
| `search_packages` | Busca paquetes por tipo y texto | Tabla `packages` en SQLite |
| `save_trip` | Guarda el plan que el usuario aprueba en el chat | Tabla `trips` en SQLite |

Las definiciones se escriben una vez, con la forma de Chat Completions. Los adaptadores de Anthropic y Gemini las traducen a la suya.

```json
[
  {
    "type": "function",
    "function": {
      "name": "get_weather",
      "description": "Clima actual y pronóstico diario de un lugar. Úsala cuando el usuario pregunte por el clima o cuando el plan dependa de él.",
      "parameters": {
        "type": "object",
        "properties": {
          "place": { "type": "string", "description": "Ciudad y país, por ejemplo 'Uyuni, BO'" },
          "days": { "type": "integer", "minimum": 1, "maximum": 5, "description": "Días de pronóstico; 1 = solo hoy" }
        },
        "required": ["place"]
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "search_packages",
      "description": "Busca paquetes de viaje del catálogo.",
      "parameters": {
        "type": "object",
        "properties": {
          "type": { "type": "string", "enum": ["flight", "hotel", "tour"] },
          "query": { "type": "string", "description": "Destino o palabras clave" }
        }
      }
    }
  },
  {
    "type": "function",
    "function": {
      "name": "save_trip",
      "description": "Guarda un plan de viaje solo cuando el usuario lo pide.",
      "parameters": {
        "type": "object",
        "properties": {
          "title": { "type": "string" },
          "destination": { "type": "string" },
          "days": { "type": "integer", "minimum": 1 },
          "notes": { "type": "string" }
        },
        "required": ["title", "destination", "days"]
      }
    }
  }
]
```

- **Respuesta de `get_weather`:** `{ place, temp, desc, humidity, daily: [{ date, min, max, desc }] }`, en °C (`units=metric`) y en el idioma de la conversación (`lang=es` o `lang=en`; la caché del clima se guarda por idioma). Sin `days`, devuelve solo el día de hoy. El pronóstico agrupa los bloques de 3 horas por **día local** del lugar (con la zona horaria que da OpenWeatherMap) y usa la descripción más frecuente del día. El servidor copia `place`, `temp`, `desc` y `humidity` al campo `weather` de la respuesta; la UI pinta la tarjeta y escribe «humedad» o «humidity» en su idioma.
- **Respuesta de `search_packages`:** `{ packages: [{ id, type, name, place, days }] }`, hasta 10. Todas las palabras de `query` deben aparecer en el nombre o el lugar, sin importar mayúsculas ni el tipo de apóstrofo (`Cox's` = `Cox’s`). El tipo se filtra con `type`, no con el texto.
- **Respuesta de `save_trip`:** `{ saved: true, id, title, destination, days, notes? }`. El viaje queda ligado a la conversación.
- **Más de 5 días:** el pronóstico gratuito no llega tan lejos. La herramienta devuelve un error claro y el agente lo explica, en vez de inventar.
- **Regla de oro:** el modelo nunca ve claves ni URLs. Solo ve el nombre de la herramienta, sus argumentos y el resultado.

## Modelo de datos

Seis tablas en un solo archivo `server/data/app.db`; no hay usuarios porque la prueba es de una sola persona. La tabla `messages` guarda los mensajes en el formato interno del agente (el de Chat Completions), así el historial se reenvía al modelo sin transformarlo, sea cual sea el proveedor: cada adaptador lo traduce al enviarlo.

```sql
CREATE TABLE conversations (
  id         TEXT PRIMARY KEY,          -- UUID que el navegador guarda en localStorage
  kind       TEXT NOT NULL DEFAULT 'flight' CHECK (kind IN ('flight','hotel','tour')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('system','user','assistant','tool')),
  content         TEXT,                 -- puede ser NULL si el asistente solo pidió herramientas
  tool_calls      TEXT,                 -- JSON con las llamadas que pidió el modelo (incluye signature si la hay)
  tool_call_id    TEXT,                 -- en mensajes 'tool': a qué llamada responde
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_messages_conv ON messages(conversation_id, id);

CREATE TABLE packages (
  id    INTEGER PRIMARY KEY,
  type  TEXT NOT NULL CHECK (type IN ('flight','hotel','tour')),
  name  TEXT NOT NULL,
  place TEXT NOT NULL,
  days  INTEGER NOT NULL,
  image TEXT NOT NULL                   -- nombre del archivo en ui/assets, con extensión
);

CREATE TABLE favorites (
  package_id INTEGER PRIMARY KEY REFERENCES packages(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE trips (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT REFERENCES conversations(id),
  title           TEXT NOT NULL,
  destination     TEXT NOT NULL,
  days            INTEGER NOT NULL,
  notes           TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE weather_cache (
  key        TEXT PRIMARY KEY,          -- 'geo:uyuni', 'current:-20.46,-66.83', 'forecast:-20.46,-66.83'
  payload    TEXT NOT NULL,             -- JSON ya resumido
  fetched_at INTEGER NOT NULL           -- epoch en segundos
);
```

- **Esquema:** usa `CREATE TABLE IF NOT EXISTS` y se aplica en cada arranque.
- **Semilla:** `packages` se llena con los seis paquetes que estaban fijos en `app.js`, solo si la tabla está vacía.
- **Historial:** al modelo se le envían los últimos 40 mensajes, empezando siempre en un mensaje del usuario, para no dejar un resultado de herramienta sin la llamada que lo pidió.
- **Caché del clima:** el clima actual y el pronóstico duran 10 minutos; la geocodificación no vence, porque un lugar no se mueve. Los errores no se guardan. Ahorra llamadas del plan gratuito y hace la respuesta más rápida.

## API

La API tiene una ruta principal, `POST /api/chat`, y unas pocas de apoyo. Todo es JSON; el mismo servidor sirve la carpeta `ui/` en `/`, así no hay problemas de CORS.

| Método y ruta | Entrada | Salida | Uso en la UI |
| --- | --- | --- | --- |
| `POST /api/chat` | `{ conversationId?, message, kind?, lang? }` (`lang`: `es` por defecto, o `en`; otro valor → `400 invalid_lang`) | `{ conversationId, text, weather? }` | `sendToAgent()` |
| `GET /api/conversations/:id/messages` | — | `[{ role, content, createdAt, weather? }]` (solo user y assistant con texto; la respuesta lleva la tarjeta del clima si en ese turno se pidió `get_weather` y salió bien); `404` si no existe | Recargar el chat |
| `GET /api/packages?type=&q=&favorites=1` | filtros opcionales (`type` acepta `all`; `favorites=1` deja solo los favoritos) | `[{ id, type, name, place, days, image, favorite }]` | Tarjetas, chips, buscador y vista Favoritos |
| `PUT /api/favorites/:packageId` | — | `204`; `404` si el paquete no existe | Corazón activado |
| `DELETE /api/favorites/:packageId` | — | `204`; `404` si el paquete no existe | Corazón desactivado |
| `GET /api/trips` | — | `[{ id, title, destination, days, notes, createdAt }]`, el más reciente primero | Vista Guardados |
| `DELETE /api/trips/:id` | — | `204`; `404 trip_not_found` si no existe | Borrar un viaje guardado |
| `GET /api/weather?place=&days=` | lugar, días (1 a 5, por defecto 5) | `{ place, temp, desc, humidity, daily }` | Pruebas y depuración |
| `GET /api/agent` | — | `{ name }` (`null` si `AGENT_NAME` está vacío) | Saludo y etiquetas «Chat con …» de la UI |
| `GET /api/health` | — | `{ ok: true }` | Saber que el servidor vive |

```json
// POST /api/chat
{ "conversationId": null, "message": "¿Qué clima hay en Uyuni esta semana?", "kind": "tour", "lang": "es" }

// 200 OK
{
  "conversationId": "5b1e…",
  "text": "Esta semana en Uyuni…",
  "weather": { "place": "Uyuni", "temp": 14, "desc": "Cielo claro", "humidity": 30 }
}
```

- Un `conversationId` desconocido (por ejemplo, de una base borrada) abre una conversación nueva.
- **Idioma:** la UI está en español e inglés (`ui/i18n.js`) y manda el idioma elegido en `lang`. El prompt le ordena al modelo «Responde siempre en español» o «en inglés (English)» aunque el usuario escriba en otro idioma; los textos de respaldo del bucle y el clima de OpenWeatherMap también salen en ese idioma. Los errores del chat los traduce la UI por su `code`.
- En la UI, `sendToAgent()` hace el `fetch` a `/api/chat`, guarda `conversationId` en `localStorage` y muestra `error.message` si la respuesta no es OK, o una frase propia si el servidor no responde. Al cargar, la UI pide `/api/conversations/:id/messages` y repinta las burbujas.
- La etiqueta "Sample weather" de la tarjeta de clima ya se quitó.
- **Markdown:** las respuestas del agente se pintan con `ui/markdown.js`, un motor propio sin librerías. El prompt le permite al modelo usar Markdown breve. Primero aparta el código y los enlaces, luego escapa todo el texto y recién ahí aplica el formato, así que el modelo no puede colar HTML. Solo acepta enlaces `http(s)` y `mailto`, que se abren en otra pestaña. Los mensajes del usuario siguen como texto plano.
- **Guardados** vive en `ui/trips.js`, con el mismo patrón: lista los viajes que el agente guardó con `save_trip` y los borra al instante (si el servidor falla, vuelven a su lugar). **Favoritos** es Explorar con `favorites=1` (ruta `#favoritos`): quitar el corazón saca la tarjeta.
- **Explorar** vive en `ui/explore.js`, un módulo sin DOM que `app.js` importa (`<script type="module">`). Pide `/api/packages` con el tipo y el texto, descarta respuestas que llegan tarde si se escribe rápido y cambia el corazón al instante (si el servidor falla, vuelve atrás). Por no tocar el DOM, se prueba con `bun test`.
- **Router y chat** siguen el mismo patrón. `ui/router.js` decide qué vista mostrar para cada hash: en escritorio, `#chat` se queda en la vista actual (o Explorar), reemplaza el hash y abre la ventana emergente; en móvil es una página. `ui/chat.js` llama a `POST /api/chat` con `kind` y `lang`, guarda `convId`, ignora una respuesta que llega después de «nueva conversación» y recupera el historial al recargar (un `404` olvida el id). `app.js` solo pinta lo que deciden. Todos los módulos de la UI tienen pruebas en `server/test/ui.*.test.ts`.
- **Navegación en móvil y tablet:** no hay menú. El dock lleva a Favoritos, Chat y Guardados, y arriba a la izquierda queda el botón de buscar (abre el chat). En escritorio, la barra lateral.

## Claves y errores

Las claves viven solo en el servidor, en `server/.env`, que nunca se sube a git; el navegador no las ve jamás. Cada error tiene una respuesta pensada, y el usuario siempre recibe una frase clara en el chat en vez de una pantalla rota.

```bash
# server/.env.example  (se copia a .env y se llena; .env va en .gitignore)
LLM_PROVIDER=openai      # openai, anthropic, gemini, groq, openrouter, mistral, deepseek, xai, ollama, openai-compatible
LLM_MODEL=               # el modelo de ese proveedor; se cambia sin tocar código
LLM_API_KEY=             # no hace falta con ollama ni con openai-compatible
LLM_BASE_URL=            # opcional; obligatoria con openai-compatible
OPENWEATHER_API_KEY=
AGENT_NAME=              # opcional
```

- **Al arrancar:** `config.ts` valida el `.env` y el servidor se detiene con un mensaje que nombra **todo** lo que falta a la vez: un proveedor que no existe (con la lista de los disponibles), variables vacías o una `LLM_BASE_URL` inválida. Es mejor fallar al inicio que a mitad de una charla. Bun toma el puerto de `PORT`.
- **En los logs:** nunca se imprime una clave, el cuerpo de un error del proveedor (puede repetir la clave) ni la URL completa de OpenWeatherMap (lleva la clave en `appid`). De los errores inesperados solo se registra el tipo.

| Qué falla | Qué hace el servidor | Qué ve el usuario |
| --- | --- | --- |
| El modelo responde 429 o 5xx (incluido el 529 de Anthropic) | Un reintento tras 1 s; si vuelve a fallar, corta | "Estoy con mucha demanda, intenta en un momento." (`503`) |
| No hay red hasta el modelo | Un reintento tras 1 s; si vuelve a fallar, corta | "No pude conectarme al modelo. Revisa la conexión e intenta en un momento." (`503`) |
| El modelo tarda más de 60 s | Cancela y no reintenta (ya esperó bastante) | El mismo mensaje de conexión (`503`) |
| El modelo responde 401, 403 u otro 4xx | Registra el código; no reintenta | "No pude conectarme al modelo." (`502`) |
| El lugar no existe en el geocoding | La herramienta devuelve `{ error: "lugar no encontrado" }` al modelo | El agente pide el lugar con más detalle |
| OpenWeatherMap rechaza la clave (401 o 403) | Error `unauthorized` («OpenWeatherMap rechazó la clave (401) en /ruta», sin la clave). Lo registra en el log (`get_weather: unauthorized · …`) y la herramienta devuelve `{ error: "servicio de clima no disponible", hint }`. `GET /api/weather` responde `503` | El agente avisa que ahora no puede consultar el clima y sigue sin él; no pide otro lugar |
| OpenWeatherMap tarda más de 8 s, no hay red, responde otro error o falta la clave | Lo mismo que una clave rechazada, con su código (`timeout`, `upstream_error`, `not_configured`) en el log | El agente responde sin el clima y lo dice |
| El modelo manda argumentos que no son JSON válido | Devuelve el error de validación como resultado de la herramienta | Nada; el modelo corrige solo en la siguiente vuelta |
| El bucle de herramientas pasa de 5 vueltas | Corta y responde con un texto honesto | Una respuesta parcial y honesta |
| Mensaje vacío, de más de 2000 caracteres, `kind` inválido o cuerpo que no es JSON | `400` con `{ error: { code, message } }` | Un aviso en el chat |
| Ruta `/api` que no existe | `404` con `code: "not_found"` | — |
| Cualquier error no previsto | `500` con `code: "internal_error"` | "Algo falló, intenta de nuevo." |

Todas las respuestas de error siguen la misma forma, `{ error: { code, message } }`, para que la UI las trate con un solo `if`. Los proveedores comparten los mismos códigos (`auth`, `rate_limited`, `upstream`, `bad_request`, `unreachable`), así que la ruta de chat no sabe con qué modelo está hablando.

## Estructura de carpetas

```text
ai-travel-agent/
├── arquitectura.md          # este archivo
├── ui/                      # index.html, styles.css, app.js (eventos y DOM), router.js, chat.js, explore.js (Explorar), trips.js (Guardados), agent.js, i18n.js, markdown.js, assets/
└── server/
    ├── src/
    │   ├── index.ts         # entrada: valida el .env, abre la base y exporta la app
    │   ├── app.ts           # createApp({ config, db, fetch }): rutas, agente y servicios
    │   ├── config.ts        # lee y valida el .env
    │   ├── routes/
    │   │   ├── chat.ts      # POST /api/chat y GET /api/conversations/:id/messages
    │   │   ├── packages.ts  # /api/packages y /api/favorites
    │   │   ├── trips.ts     # GET /api/trips y DELETE /api/trips/:id
    │   │   └── weather.ts   # GET /api/weather
    │   ├── agent/
    │   │   ├── loop.ts      # el bucle: modelo, herramientas, modelo
    │   │   ├── tools.ts     # definiciones JSON y funciones que las ejecutan
    │   │   └── prompt.ts    # mensaje de sistema con AGENT_NAME
    │   ├── llm/             # el modelo detrás de LlmProvider
    │   │   ├── types.ts     # formato interno de mensajes y la interfaz
    │   │   ├── errors.ts    # LlmError con códigos comunes
    │   │   ├── http.ts      # transporte JSON, tiempo límite y errores
    │   │   ├── retry.ts     # withRetry (decorador)
    │   │   ├── catalog.ts   # proveedores: protocolo, URL, si piden clave
    │   │   ├── factory.ts   # createLlmProvider(config)
    │   │   └── providers/   # openai.ts, anthropic.ts, gemini.ts, shared.ts
    │   ├── services/
    │   │   └── weather.ts   # geocoding, actual, pronóstico y caché
    │   └── db/
    │       ├── schema.sql
    │       ├── index.ts     # openDb(): abre data/app.db y aplica el esquema
    │       ├── seed.ts      # los seis paquetes de ejemplo
    │       ├── packages.ts  # búsqueda compartida por la ruta y la herramienta
    │       └── conversations.ts  # historial: guardar, recortar y leer
    ├── test/                # bun test; el modelo y OpenWeatherMap siempre simulados
    │   └── llm/             # transporte, reintento, adaptadores, contrato y fábrica
    ├── data/                # app.db (en .gitignore)
    ├── bunfig.toml          # precarga test/setup.ts: las pruebas usan una base en memoria
    ├── .env.example
    └── package.json
```

Hay tres separaciones importantes:

- **`agent/` frente a `services/` y `llm/`:** el agente decide qué hacer; los servicios y los proveedores solo saben hablar con una API externa. Así el bucle se prueba con un modelo falso sin gastar llamadas.
- **`index.ts` frente a `app.ts`:** la entrada lee el entorno real; `createApp` recibe todo desde fuera, y por eso las pruebas de punta a punta arman la app entera con un `fetch` falso.
- **Formato interno frente a formato de cada API:** solo los adaptadores conocen los formatos de OpenAI, Anthropic y Gemini.

## Pruebas

Desde el paso 3 todo se construyó con TDD: primero una prueba en rojo, luego el código mínimo para pasarla y al final un refactor. Se corren con `bun run test` dentro de `server/`.

- **Nada sale a la red:** `fetch`, el reloj y la base se inyectan. Las pruebas usan SQLite en memoria y servidores falsos.
- **Prueba de contrato:** los mismos escenarios (texto, pedido de herramientas, ambos a la vez, conversación completa, respuesta mal formada) corren contra los tres adaptadores.
- **De punta a punta (`app.e2e.test.ts`):** el mismo escenario corre con OpenAI, Anthropic y Gemini cambiando solo la configuración. Pregunta el clima de Sucre, recarga la conversación y corta la red.

## Plan de la prueba de concepto

Seis pasos, cada uno termina con algo que se puede probar. Están todos construidos y probados con servicios simulados; falta verlos con claves reales.

1. ✅ **Servidor mínimo.** Bun, Hono, servir `ui/` y `GET /api/health`.
2. ✅ **Base de datos.** Esquema, semilla y `GET /api/packages` (más favoritos). Explorar pinta las tarjetas desde la API y guarda los favoritos con `PUT`/`DELETE`.
3. ✅ **Servicio de clima.** Geocoding, clima actual, pronóstico, caché y `GET /api/weather`. Listo cuando `curl "localhost:3000/api/weather?place=Uyuni"` devuelve datos reales.
4. ✅ **Bucle del agente con `get_weather`.** `POST /api/chat` y el cambio de `sendToAgent()`. Listo cuando preguntar "¿qué clima hay en Sucre?" muestra la tarjeta con datos reales.
5. ✅ **Historial y más herramientas.** Guardar mensajes, `search_packages` y `save_trip`. Listo cuando recargar la página mantiene la conversación.
6. ✅ **Errores, pruebas y nombre.** La tabla de errores, validación del `.env` al arrancar, prueba de punta a punta y `AGENT_NAME` en el prompt. Listo cuando apagar la red muestra un mensaje amable y las pruebas pasan.
7. ✅ **Proveedores de LLM** (fuera del plan original). Interfaz `LlmProvider` con adaptadores para OpenAI, Anthropic y Gemini, y un catálogo de APIs compatibles, elegidos con `LLM_PROVIDER`.

**Hecho después:** Favoritos (`#favoritos`) y Guardados (`#guardados`) funcionan; botón «+» para empezar una conversación nueva; la tarjeta del clima vuelve al recargar; en escritorio el chat es una ventana emergente (sin página propia).

La UI es bilingüe (español e inglés, con selector ES | EN) y el agente responde en el idioma elegido. Usa `AGENT_NAME` en el saludo y en los botones del chat.

**Robustez:** una clave de OpenWeatherMap rechazada se registra en el log y el agente sigue sin clima (antes pedía «el lugar con más detalle»). El prompt solo pide más detalle ante «lugar no encontrado». El router y el chat de la UI tienen pruebas.

**Pendientes conocidos:** los nombres del catálogo de paquetes (semilla) siguen siendo los del Figma (Cox’s Bazar, Sylhet).

**Para enseñarlo:** los pasos 1 a 3 son backend clásico (rutas, SQL, consumir una API). El paso 4 es la idea nueva: el modelo no ejecuta nada, solo pide, y tu código decide y ejecuta. El paso 7 muestra por qué conviene depender de interfaces: al sumar dos proveedores nuevos, del bucle del agente solo cambió la línea que importa los tipos.
