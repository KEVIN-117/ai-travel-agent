# Imagen de producción para Bun + Hono + SQLite (compatible con Dokploy)
# Ningún secreto ni .env se copia en esta imagen: las ENVs se inyectan solo en runtime.
FROM oven/bun:1-alpine

WORKDIR /app/server

# Dependencias de producción (capa cacheable)
COPY server/package.json server/bun.lock ./
RUN bun install --frozen-lockfile --production

# Código del servidor y archivos estáticos de la UI
COPY server/src ./src
COPY ui ../ui

# Directorio persistente para SQLite (montar volumen en /data en Dokploy)
RUN mkdir -p /data && chown -R bun:bun /app /data

USER bun

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/app.db

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["bun", "run", "src/index.ts"]
