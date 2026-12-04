# Mussic Sonnar

Buscador musical personalizado para descubrir artistas, canciones y géneros. *Find your next favorite sound.*

El documento del proyecto está en [docs/mussic-sonnar-documento-proyecto.md](docs/mussic-sonnar-documento-proyecto.md).

## Estructura

| Carpeta | Qué es | Puerto |
|---|---|---|
| `frontend/` | Next.js, React, TypeScript, Tailwind CSS | 3000 |
| `backend/` | NestJS, TypeScript, Prisma | 4000 |
| `docs/` | Documento del proyecto, guía de despliegue y marca | — |
| `scripts/` | `comprobar.mjs`: las comprobaciones antes de subir (`npm run comprobar`) | — |
| `despliegue/` | Script para publicar en Google Cloud | — |

## Arranque rápido

Doble clic en **`arrancar.bat`**. El script:
1. Comprueba Node.js y PostgreSQL, y arranca PostgreSQL si está parado.
2. Comprueba los `.env`.
3. Instala dependencias si faltan.
4. Aplica las migraciones.
5. Arranca frontend y backend, y abre http://localhost:3000 en el navegador cuando la web está lista.

Para pararlo: Ctrl+C en su ventana. Si la web ya estaba en marcha, solo abre el navegador.

## Puesta en marcha (local)

Requisitos: Node.js y PostgreSQL instalado como servicio.

1. **Base de datos** (una sola vez): crear el usuario `mussic` y la base `mussic_sonnar` como `postgres`:

   ```sql
   CREATE ROLE mussic WITH LOGIN PASSWORD 'una-contraseña' CREATEDB;
   CREATE DATABASE mussic_sonnar OWNER mussic;
   ```

2. **Variables de entorno:** copiar `backend/.env.example` a `backend/.env` (con esa contraseña en `DATABASE_URL`) y `frontend/.env.example` a `frontend/.env.local`.
3. **Dependencias:** `npm install` en la raíz (instala también frontend y backend).
4. **Migraciones:** `npm run db:migrate`.
5. **Arrancar:** `npm run dev` y abrir http://localhost:3000. La página indica si el backend y la base de datos están conectados.

Otros comandos: `npm test` (pruebas del backend y del frontend), `npm run build`, `npm --prefix backend run db:studio` (ver la base de datos en el navegador).

## Subir cambios

A `main` solo se entra con un pull request:

1. `git switch -c nombre-de-la-rama`, hacer los cambios y guardarlos en un commit.
2. `git push -u origin nombre-de-la-rama`. Antes de subir se pasa `npm run comprobar` (estilo, tipos, pruebas y compilación del frontend y del backend, medio minuto); si algo falla, no se sube.
3. Abrir el pull request en GitHub. Allí se repite en limpio, con una base de datos vacía y las pruebas e2e (`.github/workflows/comprobaciones.yml`).

El bloqueo local está en `.githooks/pre-push` y se activa solo con `npm install`.

En GitHub, `main` está protegida (desde el 2026-12-03): solo se entra con un pull request, y no se puede fusionar hasta que `Backend` y `Frontend` salgan en verde. Vale también para el administrador y no deja forzar ni borrar `main`.

## Publicar en internet (Google Cloud)

Con el script `despliegue/desplegar-google-cloud.ps1`: crea la base de datos, guarda las claves y publica la API y la web en Cloud Run. Pasos, costes y detalles en [docs/desplegar-google-cloud.md](docs/desplegar-google-cloud.md).
