# Imagen del backend (API) para Google Cloud Run. La construye Google con `gcloud run deploy --source backend`.
# Al arrancar aplica las migraciones pendientes de la base de datos y después abre la API en el puerto PORT.

FROM node:24.21.0-bookworm-slim AS build
WORKDIR /app
# Prisma necesita OpenSSL para las migraciones
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
# `prisma generate` lee la configuración, que pide una dirección de base de datos; al compilar no se conecta
ENV DATABASE_URL=postgresql://compilar:compilar@localhost:5432/compilar
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
# Fuera las herramientas de desarrollo (TypeScript, Vitest, oxlint...). Prisma se queda: está en las
# dependencias normales porque hace falta para aplicar las migraciones al arrancar.
RUN npm prune --omit=dev

FROM node:24.21.0-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json /app/prisma.config.ts ./
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/config ./config
USER node
EXPOSE 8080
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main"]
