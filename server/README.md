# Servidor del agente de viajes

Hono sobre Bun. Sirve la UI de `../ui`, guarda todo en `data/app.db` (SQLite) y es el único lugar donde viven las claves.

```sh
bun install
cp .env.example .env   # y llénalo: sin las claves el servidor no arranca
bun run dev            # http://localhost:3000
bun run test           # pruebas; el LLM y OpenWeatherMap van simulados, no gastan llamadas
```

- `src/index.ts`: entrada. Valida el `.env`, abre la base y exporta la app.
- `src/app.ts`: `createApp({ config, db, fetch })` arma rutas, agente y servicios. Las pruebas le pasan un `fetch` falso.
- `src/agent/`: el bucle (modelo → herramientas → modelo, máx. 5 vueltas), las herramientas y el prompt.
- `src/llm/`: el modelo de lenguaje detrás de una interfaz, `LlmProvider`. Se elige con `LLM_PROVIDER` (ver `.env.example`).
  - `catalog.ts`: proveedores disponibles (protocolo, URL por defecto, si piden clave). Uno compatible con Chat Completions se agrega con una línea.
  - `providers/`: un adaptador por protocolo (`openai`, `anthropic`, `gemini`) que traduce el formato interno de mensajes al de su API.
  - `http.ts` (transporte y errores), `retry.ts` (un reintento, como decorador) y `factory.ts` (arma el proveedor).
  - Para un protocolo nuevo: escribe su adaptador, regístralo en `ADAPTERS` (`factory.ts`) y súmalo a la prueba de contrato (`test/llm/contract.test.ts`).
- `src/services/`: solo saben hablar con una API externa (OpenWeatherMap).
- `src/db/`: esquema, semilla, búsqueda de paquetes e historial de conversaciones.
