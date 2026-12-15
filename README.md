# AI Travel Agent

Agente conversacional de viajes con IA que consulta el clima en tiempo real, busca paquetes de viaje y guarda planes en SQLite. Corre en un único servidor TypeScript con **Bun + Hono** que sirve una interfaz responsive en HTML, CSS y JavaScript puro (sin frameworks ni librerías de UI) y centraliza de forma segura todas las claves de API.

> Para el diseño detallado, decisiones técnicas y modelo de datos completo, consulta [`arquitectura.md`](./arquitectura.md).

---

## Características principales

- **Agente con ejecución de herramientas (tool calling):** el modelo nunca ejecuta acciones directamente; solicita herramientas (`get_weather`, `search_packages`, `save_trip`), el servidor las ejecuta y devuelve los resultados en un bucle controlado (máximo 5 iteraciones).
- **Proveedores de LLM intercambiables sin SDKs:** soporta OpenAI, Anthropic (Claude), Google Gemini y APIs compatibles con Chat Completions (Groq, OpenRouter, Mistral, DeepSeek, xAI, Ollama, LM Studio, vLLM) mediante variables de entorno, sin modificar código. Todas las llamadas se hacen directamente con `fetch`.
- **Clima real con caché:** integración con OpenWeatherMap (geocoding, clima actual y pronóstico diario de hasta 5 días) con caché en SQLite (10 minutos para clima/pronóstico; sin expiración para geocoding) y tarjeta visual de clima integrada en el chat.
- **UI responsive sin librerías:** diseñada para móvil, tablet y escritorio (en escritorio el chat funciona como ventana flotante), con vistas de **Inicio**, **Explorar**, **Favoritos**, **Guardados** y un renderizador de Markdown propio con sanitización de HTML.
- **Bilingüe (ES | EN):** selector de idioma en la interfaz que cambia textos, respuestas del agente y descripciones del clima.
- **Persistencia local:** historial de conversaciones, catálogo de paquetes, favoritos, viajes guardados y caché de clima en un solo archivo SQLite (`server/data/app.db`).

---

## Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Runtime y pruebas | [Bun](https://bun.sh) (`bun:sqlite`, `fetch`, carga de `.env`, `bun test`) |
| Servidor HTTP | [Hono](https://hono.dev) + TypeScript |
| Base de datos | SQLite (`bun:sqlite`) |
| LLM | Interfaz propia `LlmProvider` (adaptadores nativos para OpenAI, Anthropic y Gemini) |
| Clima | [OpenWeatherMap API](https://openweathermap.org/api) |
| Frontend | HTML, CSS y JavaScript modular (`<script type="module">`), sin frameworks |

---

## Inicio rápido

### Requisitos previos

- [Bun](https://bun.sh) instalado.
- Una clave de API de [OpenWeatherMap](https://openweathermap.org/api).
- Una clave de API de algún proveedor de LLM soportado (o un servidor local como [Ollama](https://ollama.com)).

### Instalación y ejecución

```bash
cd server
bun install
cp .env.example .env
```

Edita `server/.env` con tus claves y modelo (ver [Configuración](#configuración)) y arranca el servidor:

```bash
bun run dev
```

Abre [http://localhost:3000](http://localhost:3000) en tu navegador.

> **Nota:** La UI debe servirse desde el servidor en `server/` (`http://localhost:3000`); abrir `ui/index.html` directamente en el navegador no funcionará porque requiere la API.

---

## Configuración

Las variables de entorno viven únicamente en `server/.env` (ignorado por git). Al arrancar, `config.ts` valida toda la configuración y detiene el servidor con un mensaje claro si falta alguna variable obligatoria.

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `LLM_PROVIDER` | No (por defecto `openai`) | Proveedor a usar: `openai`, `anthropic`, `gemini`, `groq`, `openrouter`, `mistral`, `deepseek`, `xai`, `ollama`, `openai-compatible` |
| `LLM_MODEL` | Sí | Nombre del modelo del proveedor elegido |
| `LLM_API_KEY` | Sí (excepto `ollama` y `openai-compatible`) | Clave de API del proveedor de LLM |
| `LLM_BASE_URL` | Solo con `openai-compatible` | URL base personalizada (ej. LM Studio, vLLM o proxy) |
| `OPENWEATHER_API_KEY` | Sí | Clave de API de OpenWeatherMap |
| `AGENT_NAME` | No | Nombre del agente (se usa en el prompt, saludo y botones de la UI) |
| `PORT` | No (por defecto `3000`) | Puerto en el que escucha Bun |
| `DB_PATH` | No (por defecto `server/data/app.db`) | Ruta del archivo SQLite (en Docker/Dokploy: `/data/app.db`) |
| `RATE_LIMIT_MAX` | No (por defecto `20`) | Máximo de peticiones por ventana e IP en `/api/chat` y `/api/weather` |
| `RATE_LIMIT_WINDOW_MS` | No (por defecto `60000`) | Duración de la ventana del rate limit en milisegundos |

### Ejemplos de configuración de proveedores

```bash
# OpenAI
LLM_PROVIDER=openai
LLM_MODEL=gpt-4o-mini
LLM_API_KEY=sk-...

# Anthropic (Claude)
LLM_PROVIDER=anthropic
LLM_MODEL=claude-sonnet-4-20250514
LLM_API_KEY=sk-ant-...

# Google Gemini
LLM_PROVIDER=gemini
LLM_MODEL=gemini-2.5-flash
LLM_API_KEY=AIza...

# Ollama (local, sin clave)
LLM_PROVIDER=ollama
LLM_MODEL=llama3.2

# Servidor compatible con OpenAI (ej. LM Studio)
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://localhost:1234/v1
LLM_MODEL=mi-modelo-local
```

---

## Arquitectura

Todo el tráfico pasa por el servidor Bun + Hono: el navegador nunca se comunica directamente con el modelo ni con OpenWeatherMap.

```text
Navegador (ui/) ──JSON──▶ Servidor Bun + Hono (server/.env)
                            Rutas: /api/chat · /api/conversations · /api/packages
                                   /api/favorites · /api/trips · /api/weather · /api/agent
                              │
                            Agente (loop.ts + tools.ts + prompt.ts)
                              │                  │                         │
                            SQLite          LlmProvider (src/llm)     Weather Service + caché
                       (data/app.db)             │                         │
                                       openai · anthropic · gemini    OpenWeatherMap
                                       (+ groq, openrouter, ollama…)  (geocoding, actual, 5 días)
```

### Herramientas del agente

| Herramienta | Función | Fuente |
| --- | --- | --- |
| `get_weather` | Clima actual y pronóstico diario de 1 a 5 días en °C e idioma activo | OpenWeatherMap + caché SQLite |
| `search_packages` | Busca paquetes del catálogo por tipo (`flight`, `hotel`, `tour`) y texto | Tabla `packages` en SQLite |
| `save_trip` | Guarda un plan de viaje cuando el usuario lo solicita | Tabla `trips` en SQLite |

---

## API

Todas las rutas devuelven JSON y unifican errores bajo el formato `{ "error": { "code": "...", "message": "..." } }`.

| Método y ruta | Descripción |
| --- | --- |
| `POST /api/chat` | Envía un mensaje al agente (`{ conversationId?, message, kind?, lang? }`) y devuelve `{ conversationId, text, weather? }` |
| `GET /api/conversations/:id/messages` | Recupera el historial de mensajes y tarjetas de clima de una conversación |
| `GET /api/packages?type=&q=&favorites=1` | Lista y filtra paquetes del catálogo |
| `PUT /api/favorites/:packageId` | Marca un paquete como favorito (`204`) |
| `DELETE /api/favorites/:packageId` | Quita un paquete de favoritos (`204`) |
| `GET /api/trips` | Lista los viajes guardados por el agente |
| `DELETE /api/trips/:id` | Elimina un viaje guardado (`204`) |
| `GET /api/weather?place=&days=` | Consulta clima actual y pronóstico (útil para pruebas y depuración) |
| `GET /api/agent` | Devuelve `{ name }` según `AGENT_NAME` |
| `GET /api/health` | Verificación de estado (`{ ok: true }`) |

---

## Estructura del proyecto

```text
ai-travel-agent/
├── README.md                # Este archivo
├── arquitectura.md          # Arquitectura detallada, flujos, esquema SQL y plan del proyecto
├── ui/                      # Frontend responsive (HTML, CSS y JS modular)
│   ├── README.md            # Documentación de la UI, tokens y breakpoints
│   ├── index.html           # Vistas y sprite SVG
│   ├── styles.css           # Estilos responsive (móvil, tablet, escritorio)
│   ├── app.js               # Enrutado por hash y eventos del DOM
│   ├── explore.js           # Lógica de Explorar y Favoritos
│   ├── trips.js             # Lógica de Viajes Guardados
│   ├── markdown.js          # Motor de Markdown seguro sin dependencias
│   ├── i18n.js              # Diccionarios ES / EN
│   ├── agent.js             # Textos dinámicos según AGENT_NAME
│   └── assets/              # Imágenes de la interfaz
└── server/                  # Backend Bun + Hono + SQLite
    ├── README.md            # Guía rápida del servidor
    ├── .env.example         # Plantilla de variables de entorno
    ├── package.json
    ├── bunfig.toml          # Configuración de pruebas (SQLite en memoria)
    ├── data/                # Base de datos SQLite (app.db)
    ├── src/
    │   ├── index.ts         # Punto de entrada: valida .env y abre la BD
    │   ├── app.ts           # Ensamblado de rutas, agente y servicios (inyección de dependencias)
    │   ├── config.ts        # Lectura y validación de variables de entorno
    │   ├── lang.ts          # Utilidades de idioma (es / en)
    │   ├── routes/          # chat.ts, packages.ts, trips.ts, weather.ts
    │   ├── agent/           # loop.ts, tools.ts, prompt.ts
    │   ├── llm/             # Interfaz LlmProvider, catálogo, fábrica, HTTP, retry y providers/
    │   ├── services/        # weather.ts (OpenWeatherMap + caché)
    │   └── db/              # schema.sql, seed.ts, index.ts, packages.ts, conversations.ts
    └── test/                # Suite de pruebas unitarias, contrato LLM, UI y E2E
```

---

## Pruebas

La suite de pruebas corre completamente offline: inyecta `fetch`, el reloj y una base de datos SQLite en memoria, por lo que no consume créditos de LLM ni llamadas a OpenWeatherMap.

```bash
cd server
bun run test
```

Incluye **269 pruebas en 25 archivos**, cubriendo:
- Rutas HTTP, validación de configuración, rate limiting por IP y manejo de errores.
- Servicio de clima, agrupación por día local y caché de 10 minutos.
- Bucle del agente, ejecución de herramientas y persistencia de conversaciones.
- **Pruebas de contrato (`test/llm/contract.test.ts`):** los mismos escenarios corren contra los adaptadores de OpenAI, Anthropic y Gemini.
- **Pruebas E2E (`test/app.e2e.test.ts`):** flujo completo con los tres protocolos LLM.
- Módulos puros de la UI (`explore.js`, `trips.js`, `markdown.js`, `i18n.js`, `agent.js`).

---

## Despliegue en VPS con Docker (Dokploy) y CI/CD

El proyecto incluye [`Dockerfile`](./Dockerfile), [`.dockerignore`](./.dockerignore) y el workflow [`.github/workflows/ci-cd.yml`](./.github/workflows/ci-cd.yml) para compilar, probar, publicar la imagen en **GitHub Container Registry (GHCR)** y desplegar automáticamente en [Dokploy](https://dokploy.com) sin exponer nunca tus variables de entorno.

### Pipeline CI/CD (GitHub Actions)

En cada `push` a `main` (y validación sin push en `pull_request`):
1. **`test`:** ejecuta `bun run test` en `server/` (269 pruebas offline).
2. **`build-and-push`:** construye la imagen con `Dockerfile` y la publica en `ghcr.io/kevin-117/ai-travel-agent` con tags `latest` y `sha-<commit>` usando el `GITHUB_TOKEN` integrado.
3. **`deploy`:** si el secreto `DOKPLOY_WEBHOOK_URL` está configurado en GitHub, dispara el redespliegue automático en Dokploy.

### Configuración en Dokploy (usando la imagen de GHCR)

1. **Crear aplicación en Dokploy:** elige **Application → Provider: Docker** y configura:
   - **Docker Image:** `ghcr.io/kevin-117/ai-travel-agent:latest`
   - **Registry (si el paquete es privado):** `ghcr.io`, tu usuario de GitHub y un Personal Access Token (classic) con permiso `read:packages` (o marca el paquete como público en GitHub Packages).
2. **Variables de entorno (pestaña *Environment*):** carga allí tus claves (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `OPENWEATHER_API_KEY`, `AGENT_NAME` y opcionalmente `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MS`). Dokploy las almacena cifradas y las inyecta solo en tiempo de ejecución.
3. **Persistencia de SQLite (pestaña *Advanced → Mounts*):** crea un **Volume Mount** con destino `/data` (`DB_PATH=/data/app.db` ya viene preconfigurado en la imagen).
4. **Dominio y HTTPS (pestaña *Domains*):** apunta tu dominio al puerto interno **`3000`** con HTTPS (Let's Encrypt) gestionado por Traefik.
5. **Activar CD automático:** copia la **Webhook URL** en Dokploy (*Deployments → Webhook URL*) y agrégala en GitHub en *Settings → Secrets and variables → Actions → New repository secret* con el nombre `DOKPLOY_WEBHOOK_URL`.
6. **Rate limiting público:** el servidor limita por defecto a **20 peticiones/minuto por IP** en `/api/chat` y `/api/weather`, leyendo `X-Forwarded-For` / `X-Real-IP` desde Traefik y respondiendo `429` con `{ error: { code: "rate_limited", ... } }` y cabecera `Retry-After`.

---

## Documentación adicional

- [`arquitectura.md`](./arquitectura.md) — Documento principal de arquitectura, decisiones técnicas, esquema de base de datos y manejo de errores.
- [`server/README.md`](./server/README.md) — Resumen técnico del backend y cómo extender proveedores LLM.
- [`ui/README.md`](./ui/README.md) — Detalles de la interfaz, tokens de diseño, breakpoints y soporte bilingüe.
