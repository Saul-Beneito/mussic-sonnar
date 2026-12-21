# Mussic Sonnar — Documento del proyecto

Versión editable con diagrama: https://claude.ai/artifact/Rs2kNXYeD77vBCHyasPt7i
Mockup: https://canva.link/oljdtql08t52i7b
Última actualización: 2026-11-24

## Estado actual y decisiones

- **Público inicial:** solo el autor y un grupo pequeño de amigos No es una web pública todavía.
- **Desarrollo:** con Claude Code en el ordenador del autor, dentro de la carpeta del proyecto. Este documento vive en `docs/`.
- **Por ahora, todo en local:** PostgreSQL (ya instalado, sin Docker), backend y frontend funcionan en el ordenador del autor. No se despliega nada.
  - Base de datos: PostgreSQL instalado en local, con una base de datos `mussic_sonnar`, usado por el backend a través de Prisma.
  - Sin terceros ni pagos (salvo las APIs musicales, que son gratuitas).
- **Despliegue: aplazado.** Se decidirá más adelante. La idea inicial es alojarlo en un ordenador propio y dar acceso a los amigos con Tailscale, pero no está decidido.
- **Ya disponible:** Node.js y PostgreSQL instalados, cuenta de GitHub.
- **Pendiente de comprobar:** copias de datos reales de Spotify, Apple Music y YouTube Music, y subir un CSV a TuneMyMusic o Soundiiz. Lo demás se probó con las APIs reales el 2026-11-24.
- **Pendiente:**
  - Confirmar los pesos de los tres modos de recomendación (se cambian en `backend/config/recomendaciones.json`).
- **Hecho:** prueba de cobertura de ReccoBeats con 20 artistas emergentes (2026-11-17): 20/20 con perfil de sonido. Segunda prueba con 48 artistas muy pequeños: 65 % con perfil útil. Ver "Prueba de ReccoBeats".
- **Fase 0 terminada (2026-11-19):** ver "Fase 0: qué hay montado".
- **Repositorio:** https://github.com/Saul-Beneito/mussic-sonnar (privado, rama `main`). A `main` solo se entra con un pull request y con el frontend y el backend sin errores (ver «Subir cambios» en el README).
- **Fase 1 terminada (2026-11-19):** ver "Fase 1: prototipo visual".
- **Fase 2 terminada (2026-11-22):** ver "Fase 2: qué hay montado". Clave de Last.fm configurada.
- **Fase 3 terminada (2026-11-24):** perfiles de sonido, pregunta de energía, pesos en configuración, caché en base de datos y Explorar con datos reales. Ver "Invitados y recomendaciones" y "Fase 3: qué hay montado". Probada con Last.fm, ReccoBeats y Deezer reales.
- **Fase 4 construida (2026-11-24):** en vez de conectar Spotify, importar los gustos desde archivos de Spotify, Apple Music o YouTube Music, una cuenta de Last.fm o una lista. Ver "Fase 4: qué hay montado". Falta probar los archivos con copias de datos reales.
- **Fase 5 construida (2026-11-24):** playlists, evolución de gustos, estadísticas y aprender de las opiniones. Ver "Fase 5: qué hay montado".
- **Idiomas y más recomendaciones (2026-11-24):** ver "Idiomas" y "Más datos, más recomendaciones". Probado con Last.fm conectado.
- **Siguiente paso:** decidir el despliegue.

## Idea y objetivo

Buscador musical personalizado para descubrir artistas, canciones y géneros que probablemente gusten al usuario aunque nunca los haya escuchado. No es un reproductor ni una copia de Spotify.

- Nombre: Mussic Sonnar
- Eslogan provisional: "Find your next favorite sound"
- Estética: moderna, minimalista, tecnológica y elegante; pocos elementos por pantalla.
- Colores: negro como base, morado como acento, blanco para textos, grises para lo secundario.
- Detalles visuales: animaciones suaves, tarjetas con portadas e imágenes de artistas, ondas sonoras discretas, diseño responsive (ordenador, tablet y móvil).
- Público: personas apasionadas por la música que quieren encontrar artistas nuevos y música menos comercial.

## Páginas

| Página | Contenido | Acceso |
|---|---|---|
| Inicio | Presentación, test de gustos, importar gustos | Pública |
| Descubrir | Recomendaciones con los 3 modos, artistas similares, canciones nuevas, descubrimientos del día | Privada |
| Mi Música | Perfil musical, artistas y géneros favoritos, estadísticas, evolución de gustos | Privada |
| Favoritos | Artistas, canciones, álbumes y recomendaciones guardadas | Privada |
| Login y registro | Crear cuenta, iniciar sesión, recuperar y restablecer contraseña | Pública |
| Playlists | Crear, generar y llevar playlists a Spotify, Apple Music o YouTube Music | Privada |
| Importar | Traer gustos de Spotify, Apple Music, YouTube Music, Last.fm o una lista | Pública |
| Ajustes de cuenta | Editar datos, importar o quitar gustos, privacidad, cerrar sesión, eliminar cuenta | Privada |

Recorrido del usuario: entra, importa o introduce sus gustos, la app analiza sus preferencias, genera su perfil musical, muestra recomendaciones y el usuario guarda lo que descubre.

## Funciones principales

1. **Gustos manuales:** buscar artistas, añadir grupos y canciones, elegir géneros, varios artistas de referencia. Funciona sin Spotify y se construye primero.
2. **Importar gustos:** desde archivos de Spotify, Apple Music o YouTube Music, Last.fm o una lista.
3. **Recomendaciones personalizadas:** artistas, grupos, canciones, álbumes y géneros.
4. **Artistas similares:** por género, estilo, sonido e influencias.
5. **Artistas desconocidos:** prioridad a emergentes y menos conocidos.
6. **Descubrimiento de géneros** que el usuario aún no conoce.
7. **Playlists personalizadas.**
8. **Perfil musical** y evolución de gustos.
9. **Favoritos.**
10. **Cuenta de usuario** con su propio perfil, recomendaciones y favoritos.

## Algoritmo de recomendación

Cada artista candidato recibe una puntuación de 0 a 100 que suma cuatro criterios. Los pesos se guardan en configuración, no en el código.

| Criterio | Peso inicial | Cálculo |
|---|---|---|
| Similitud de género | 30 % | Coincidencia de etiquetas de género con el perfil del usuario |
| Similitud musical | 30 % | Parecido del perfil de sonido (energía, valencia, bailabilidad, acústica, tempo) según ReccoBeats; si no hay datos, similitud de Last.fm |
| Artistas relacionados | 20 % | Cuántos favoritos del usuario están conectados con el candidato |
| Descubrimiento y variedad | 20 % | Más puntos cuanto menos conocido es el artista y si aún no se ha recomendado |

Perfil de sonido de un artista = mediana de las características de hasta 30 de sus canciones (ReccoBeats). Para puntuar, un candidato se compara con los dos artistas del usuario que más se le parecen (la media de todos no diría nada si escucha estilos muy distintos).

### Los tres modos (propuesta inicial, pendiente de confirmar)

| Modo | Género | Musical | Relacionados | Descubrimiento |
|---|---|---|---|---|
| Parecidos a mis gustos | 35 % | 35 % | 25 % | 5 % |
| Descubrimiento (por defecto) | 30 % | 30 % | 20 % | 20 % |
| Fuera de mi zona | 10 % | 20 % | 10 % | 60 % |

En "Fuera de mi zona" también se buscan géneros vecinos que el usuario no tiene en su perfil.

### Explicaciones y mejora

- Cada recomendación explica por qué aparece, por ejemplo: "Te recomendamos este artista porque combina indie rock y rock alternativo, dos estilos que aparecen entre tus preferencias" o "tiene la misma energía melancólica que tus favoritos".
- Los me gusta y no me gusta a lo recomendado ajustan los pesos de cada usuario (ver "Fase 5: qué hay montado").

## Fuentes de datos

| Fuente | Uso | Necesita |
|---|---|---|
| Last.fm API | Buscar artistas, similares, etiquetas de género, número de oyentes | Clave de API gratuita (solicitada) |
| MusicBrainz | Metadatos fiables e identificadores comunes | Sin clave; identificarse con nombre de app |
| Wikidata | Géneros de un artista por su ID de Deezer, a la vez que MusicBrainz por si este falla | Sin clave; a ratos tarda varios segundos |
| [ReccoBeats](https://reccobeats.com/docs/documentation/introduction) | Características de sonido por canción; busca por ID de Spotify | API gratuita; revisar límites y condiciones |
| Spotify Web API | Descartada (ver "Por qué no se conecta Spotify") | — |

### Por qué no se conecta Spotify (decisión del 2026-11-24)

- Máximo 5 usuarios, y el dueño de la app debe pagar Premium. El modo ampliado solo es para empresas registradas con el servicio en marcha y al menos 250.000 usuarios activos al mes.
- La Developer Policy (15/05/2025) prohíbe crear perfiles de usuarios con su contenido (III.13) e integrarlo con contenido de otros servicios (III.5): zona gris para esta web.
- Los términos obligan a indemnizar a Spotify y les permiten cortar el acceso cuando quieran.
- Los archivos que cada persona descarga de su cuenta no usan esa API: no tienen límite de usuarios ni piden contraseñas.

### Límites de Spotify

- Desde el 27/11/2024 las apps nuevas no pueden usar Related Artists, Recommendations, Audio Features ni Audio Analysis ([anuncio](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api)).
- Desde febrero de 2026 el modo desarrollo exige Spotify Premium y permite máximo 5 usuarios autorizados por app ([anuncio](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security)).

### Notas

- Los datos externos se guardan en caché en la base de datos.
- ReccoBeats va detrás de una interfaz intercambiable (alternativa de pago: [Soundcharts](https://soundcharts.com/audio-features-api)).
- **Antes de abrir la web al público:** Deezer prohíbe ganar dinero con su servicio y solo permite los fragmentos con su propio reproductor (la web los pasa por el backend); Last.fm pide, hasta donde se sabe, uso no comercial y citarlos (revisar sus términos, no se han podido leer); ReccoBeats permite uso comercial.

### Prueba de ReccoBeats (2026-11-17)

Script `prueba.mjs` y resultados en `resultados.json`, sin claves. Se retiraron de la carpeta el 2026-12-04; siguen en el historial de git, en `scripts/prueba-reccobeats/` del commit `f258c01`.

- **Método:** ID de Spotify del artista sacado de MusicBrainz → artista en ReccoBeats con ese ID → sus canciones → características de sonido de las 10 más populares.
- **Artistas:** 10 españoles (Alcalá Norte, Depresión Sonora, Ginebras, Cupido, Biznaga, Repion, Shego, Mujeres, Merina Gris, Hoonine) y 10 internacionales (Wednesday, Horsegirl, Wishy, Fcukers, Ekko Astral, Water From Your Eyes, Feeble Little Horse, Hotline TNT, bar italia, Freak Slug).
- **Resultado:** 20/20 encontrados y 20/20 con características para sus 10 canciones principales. Entre 11 y 142 canciones por artista. Popularidad media de sus canciones top entre 8 (Hoonine) y 60 (Fcukers).
- **Los perfiles distinguen estilos:** por ejemplo, Fcukers bailabilidad 0,80; Wednesday acústica 0,32 y valencia 0,32; Biznaga energía 0,91.
- **Conclusión:** ReccoBeats sirve para el criterio de similitud musical. Se mantiene Last.fm como respaldo.

Lecciones para la Fase 3:
- **Buscar por ID de Spotify, no por nombre.** Hay muchos homónimos (173 resultados para "Hinds"). La búsqueda por nombre solo hizo falta en 3 casos, cuando MusicBrainz no tenía el enlace a Spotify.
- **MusicBrainz limita a 1 petición por segundo** y devuelve 503 si se supera: esperar y reintentar, y guardar en caché.
- **`/v1/audio-features?ids=` acepta IDs de ReccoBeats o de Spotify,** varios por llamada.

#### Segunda prueba: artistas muy pequeños (2026-11-17)

Script `prueba-pequenos.mjs` y resultados en `resultados-pequenos.json` (también en el historial de git, commit `f258c01`).

- **Muestra:** 48 grupos elegidos al azar en MusicBrainz, no en ReccoBeats, para que los que falten sean huecos reales.
  - Formados entre 2018 y 2025, 8 por país (España, México, Argentina, EE. UU., Reino Unido y Francia).
  - Géneros indie, rock, punk, pop, electrónica o alternativa, y todos con enlace a Spotify.
- **Resultado:**

| | Artistas | % |
|---|---|---|
| Están en ReccoBeats | 38 de 48 | 79 % |
| Perfil de sonido útil (5 o más canciones con datos) | 31 de 48 | 65 % |
| Ausentes | 10 de 48 | 21 % |

- **Quiénes faltan:** artistas diminutos según su página de Spotify (de 0 a 1.100 oyentes mensuales), salvo Rebrote, con 12.500. Tampoco aparecen buscándolos por nombre.
- **Si un artista está, sus canciones tienen datos:** las 38 que están en ReccoBeats tienen características de sonido para todas las canciones que tienen registradas. El problema de los artistas muy pequeños es que solo tienen 1 a 4 canciones, no que falten datos.
- **Por tamaño** (popularidad de su canción más escuchada, de 0 a 100):

| Tamaño | Encontrados | Con perfil útil |
|---|---|---|
| 0 a 9 | 19 | 14 |
| 10 a 19 | 4 | 2 |
| 20 o más | 15 | 15 |

**Conclusión general:**
- Para artistas emergentes con algo de público, la cobertura es completa.
- Para artistas diminutos, solo hay perfil de sonido para unos dos de cada tres.

**Decisiones para la Fase 3:**
- El respaldo de Last.fm para la similitud musical es imprescindible, no opcional.
- Aceptar perfiles con 3 canciones como mínimo, marcándolos como de menor confianza.
- Los artistas sin perfil de sonido solo puntúan por género, artistas relacionados y descubrimiento. No hay que penalizarlos, porque son justo los que más interesan al modo "Fuera de mi zona".

## Arquitectura tecnológica

Frontend, backend y base de datos separados. El navegador solo habla con la API de NestJS; solo el backend accede a PostgreSQL y a las APIs externas.

```
Usuario (navegador)
   │ HTTPS
Frontend · Next.js (React, TypeScript, Tailwind CSS, Framer Motion)
   │ API REST (JSON)
Backend · NestJS + TypeScript
   [Auth] [Perfil] [Recomendación] [Favoritos] [Integraciones]
   │                 │                    │
PostgreSQL        Servicio de email     APIs musicales
(vía Prisma)      (recuperar contraseña) (Last.fm, Deezer, ReccoBeats)
```

| Capa | Tecnología | Dónde funciona (ahora) |
|---|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS, Framer Motion | Local (`localhost:3000`) |
| Backend | Node.js, NestJS, TypeScript, API REST | Local (`localhost:4000`) |
| Base de datos | PostgreSQL + Prisma ORM | PostgreSQL instalado en local (`localhost:5432`) |
| Autenticación | Propia en NestJS: sesiones guardadas en PostgreSQL con cookie httpOnly, contraseñas con scrypt, emails de recuperación | Dentro del backend |

Frontend y backend se arrancan con `npm run dev`; PostgreSQL funciona como servicio del sistema. Sin Docker.

**Autenticación:** crear cuenta, iniciar y cerrar sesión, recuperar y restablecer contraseña, mantener la sesión, gestionar los datos de la cuenta. Las rutas privadas se protegen en el backend (guard de NestJS); en el frontend, las páginas privadas muestran un aviso para iniciar sesión.

**Coste de esta decisión:** separar frontend y backend escala mejor, pero supone más trabajo que una app solo con Next.js (dos proyectos, dos despliegues, login propio).

## Privacidad y seguridad

Necesario desde el principio, aunque el público sea pequeño:
- Contraseñas con scrypt (incluido en Node, sal aleatoria por usuario).
- Sesiones con tokens en cookies seguras (httpOnly, SameSite=Lax; Secure en producción). En la base de datos solo se guarda el hash del token.
- Importar gustos sin contraseñas: los archivos se leen en el navegador y no se suben; lo leído de Last.fm no se guarda.
- Quitar lo importado de una vez y eliminar la cuenta con todos sus datos.
- Secretos solo en variables de entorno (`.env` fuera de GitHub).
- Validación de datos y límite de peticiones en login y registro.
- PostgreSQL sin puerto expuesto a internet; solo el backend se conecta a él.

Cuando se despliegue:
- Copia de seguridad diaria automática de la base de datos (`pg_dump`) a otro disco.

Pueden esperar a que la web sea pública:
- Política de privacidad, aviso de cookies y condiciones de uso (RGPD).
- Descarga de datos del usuario.

## Plan de desarrollo por fases

| Fase | Qué se construye | Terminada cuando |
|---|---|---|
| 0. Base | Repositorio en GitHub, frontend Next.js, backend NestJS, PostgreSQL local con Prisma (primera migración), variables de entorno | Frontend y backend arrancan con `npm run dev` y el backend se conecta a PostgreSQL |
| 1. Prototipo visual | Todas las pantallas del mockup y la navegación, con datos marcados como DEMO | Se puede recorrer toda la web en ordenador y móvil |
| 2. Cuentas y funciones básicas | Registro, login, recuperar contraseña, búsqueda con Last.fm, selección de artistas y géneros, favoritos | Me registro, añado favoritos, cierro sesión, vuelvo y siguen ahí |
| 3. Recomendaciones reales | Algoritmo con pesos, 3 modos, explicaciones, perfiles de sonido con ReccoBeats, caché | Con 3 artistas de partida salen recomendaciones distintas en cada modo, cada una con su motivo |
| 4. Importar gustos | Archivos de Spotify, Apple Music y YouTube Music, cuenta de Last.fm, listas y CSV | Importo lo que escucho, elijo qué añadir, cambia mis recomendaciones y puedo quitarlo |
| 5. Mejoras | Playlists (crear, generar, llevar a otros servicios), evolución de gustos, estadísticas, aprender de las opiniones | Creo o genero una playlist y me la llevo; veo mi evolución y mis estadísticas reales; mis me gusta ajustan mis recomendaciones |
| Más adelante: despliegue | Por decidir (idea inicial: servidor propio + Tailscale + copias de seguridad) | Mis amigos pueden usar la web desde su móvil |

## Fase 0: qué hay montado

- **Estructura:** `frontend/` (Next.js 16, React 19, Tailwind 4), `backend/` (NestJS 12, ESM, Vitest) y `package.json` en la raíz. `npm run dev` arranca los dos con concurrently. Instrucciones de arranque en el `README.md`.
- **Base de datos:** usuario `mussic` (propietario de la base `mussic_sonnar`, con permiso CREATEDB para la base temporal de las migraciones). Prisma 7.10.1 con adaptador `pg`; se evitó Prisma 8 porque aún es versión candidata.
- **Primera migración (`init`):** tabla `users` (id uuid, email único, password_hash, name, created_at, updated_at).
- **Comprobación:** `GET /health` en el backend consulta la base de datos. La página provisional de `localhost:3000` muestra si frontend, backend y base de datos están conectados.
- **Variables de entorno:** `backend/.env` (DATABASE_URL, API_PORT, FRONTEND_URL) y `frontend/.env.local` (API_URL), con plantillas `.env.example`. El puerto del backend usa `API_PORT` y no `PORT`, para no chocar con el del frontend.
- **Tests:** unitario de `/health` (`npm test`) y e2e contra la base real (`npm --prefix backend run test:e2e`).
- `prisma init` instaló skills de Prisma para agentes (`backend/.agents`, `.claude`, `.windsurf`). Quedan fuera de Git.

## Fase 1: prototipo visual

Todas las pantallas con datos inventados, marcados con la etiqueta DEMO (`frontend/src/lib/demo-data.ts`). No se guarda nada: formularios, favoritos y gustos solo cambian en el navegador.

| Ruta | Pantalla | Notas |
|---|---|---|
| `/` | Inicio | Titular, botones "Elegir mis gustos" (lleva al test, Fase 2) y "Importar mis gustos" con su explicación, enlaces "Registrarse / Ya tengo cuenta" y "Cómo funciona" |
| `/descubrir` | Descubrir | Pestañas de los 3 modos (por defecto Descubrimiento, como dice este documento; el mockup marcaba Parecidos), % de afinidad, motivo de cada recomendación, descubrimiento del día y canciones nuevas |
| `/genero/[genero]` | Género | Artistas, emergentes, canciones y discos de un género. Antes colgaban de Explorar (`/explorar/<género>` lleva aquí) |
| `/explorar` | Explorar | Desde el 2026-11-25: buscar artistas y canciones mientras se escribe. El corazón (`/me/likes`) guarda en gustos y en favoritos; quitarlo lo quita de los dos, y «no me gusta» también. Debajo se abren parecidos. Sin buscar, lo último añadido a los gustos |
| `/mi-musica` | Mi Música | Perfil, estadísticas, editor de gustos manuales, artistas favoritos y evolución de gustos |
| `/favoritos` | Favoritos | Pestañas Artistas, Canciones y Álbumes |
| `/artista/[slug]` | Artista | No está en el mockup. Motivo de la recomendación, perfil de sonido, canciones, similares y botón de favorito |
| `/buscar` | Búsqueda | Resultados de artistas y géneros |
| `/login`, `/registro`, `/recuperar` | Cuenta | Formularios sin conexión al backend |
| `/ajustes` | Ajustes | Datos, Spotify, privacidad, cerrar sesión y eliminar cuenta (con confirmación) |
| `/estado` | Estado | La comprobación de conexiones de la Fase 0 |

- **Navegación:** barra superior en ordenador; barra inferior con iconos en móvil. Comprobado a 375 px sin scroll horizontal.
- **Imágenes:** las fotos del mockup son de Canva y su licencia no permite usarlas fuera del diseño. Se sustituyen por portadas abstractas generadas (resplandor morado, anillos de sonar y ondas) hasta tener imágenes reales de Last.fm o Spotify.
- **Animaciones:** aparición suave con CSS, pestañas y menú con Motion (antes Framer Motion). Se desactivan si el sistema pide reducir movimiento.

## Fase 2: qué hay montado

Las cuentas, los gustos y los favoritos ya se guardan en PostgreSQL. La búsqueda y las páginas de artista usan datos reales de Last.fm. Descubrir y Explorar usan datos reales desde la Fase 3.

- **Base de datos (migración `cuentas_gustos_favoritos`):** tablas `sessions`, `password_resets`, `tastes` (gustos de referencia: artista, canción o género) y `favorites` (artista, canción o álbum). Al borrar un usuario se borra todo lo suyo.
- **Cuentas (`/auth`):** registro, login, logout, `GET/PATCH/DELETE /auth/me`, cambiar contraseña, pedir enlace (`/auth/forgot`) y restablecer (`/auth/reset`). Sesión de 30 días que se alarga sola con el uso. El enlace de recuperación caduca en 1 hora, sirve una vez y cierra todas las sesiones.
- **Límite de peticiones:** 300 por minuto en general; 10 por minuto en login, registro y contraseña; 5 por minuto para pedir enlaces.
- **Validación:** esquemas de Zod en cada ruta, con mensajes en español.
- **Last.fm (`/music/search`, `/music/artist`):** busca artistas, canciones, álbumes y géneros, y da la ficha de un artista (biografía en español si existe, etiquetas, canciones, álbumes y similares). Respuestas guardadas en memoria (1 h las búsquedas, 24 h las fichas). Se filtran copias mal escritas de artistas y las etiquetas que son el nombre del grupo.
- **Gustos y favoritos (`/me/tastes`, `/me/favorites`):** no se duplican aunque se escriban con otras mayúsculas.
- **Test de gustos (`/test`), sin cuenta:** 4 pasos: géneros (82 etiquetas de Last.fm, ordenadas de más a menos popular según cuánta gente las usa; los nombres en español se traducen a la etiqueta que mejor funciona: Hardcore → "hardcore punk", Afro pop → "afrobeats", Música tradicional → "folklore", Música de videojuegos → "video game music"), artistas (en grupos: "De flamenco", "De salsa"… con los más escuchados de cada género elegido y, por cada artista que marcas, "Parecidos a X" con sus similares; sin repetir entre grupos; también se pueden buscar), canciones (opcional) y preferencias: tipo de recomendación (parecidos / un poco de todo / sorpréndeme), conocidos o emergentes (30 / 60 / 90) y energía (tranquila / de todo / con energía). Sin cuenta, las respuestas se guardan en el navegador (`localStorage`); al registrarse o entrar se suben solas con `POST /me/import` y se borran del navegador. Las preferencias se guardan en `users.preferences` (migración `preferencias_test`) para el algoritmo de la Fase 3.
- **Frontend:** `/api/*` se reenvía al backend (rewrite de Next), así la cookie es de `localhost:3000`. Cabecera con las iniciales del usuario o "Entrar". Nueva página `/restablecer`.
- **Tests:** unitarios (contraseñas, tokens) y e2e del recorrido completo: registro, gustos, favoritos, cerrar sesión, volver a entrar y restablecer contraseña.

| Ruta | Qué hace ahora |
|---|---|
| `/test` | Test de gustos sin cuenta. El botón "Elegir mis gustos" del inicio lleva aquí. Al terminar se guarda en el perfil (también de invitado) y lleva a las recomendaciones |
| `/descubrir` | Recomendaciones reales en los tres modos (ver "Invitados y recomendaciones") |
| `/registro`, `/login`, `/recuperar`, `/restablecer` | Conectadas al backend. Tras entrar vuelven a la página de origen (`?next=`) |
| `/mi-musica` | Perfil y recuento real; editor de gustos que busca en Last.fm (artistas, canciones y géneros); artistas favoritos; "Tu sonido" (Fase 3). Estadísticas y evolución (Fase 5) |
| `/buscar` | Resultados de Last.fm con corazón para favoritos y "+" para añadir géneros a los gustos |
| `/artista/[nombre]` | Ficha de Last.fm con favoritos, gustos y perfil de sonido |
| `/favoritos` | Artistas, canciones y álbumes guardados, con opción de quitarlos |
| `/ajustes` | Nombre, cambiar contraseña, cerrar sesión y eliminar cuenta (pide la contraseña). Enlace a importar o quitar gustos. Privacidad: si los favoritos cambian las recomendaciones |

## Invitados y recomendaciones

**Usuario invitado automático.** Quien entra sin sesión recibe una cuenta de invitado (sin email ni contraseña) antes de que se pinte la página (`frontend/src/proxy.ts` llama a `POST /auth/guest`; no se crean para robots ni para precargas). Así puede hacer el test, guardar gustos y favoritos y ver recomendaciones sin registrarse.
- Todo se guarda en PostgreSQL ligado a la cookie de ese navegador (`users.is_guest`, migración `usuarios_invitados`). Si borra las cookies o cambia de dispositivo, lo pierde.
- **Recordatorio:** la cabecera muestra "Invitado · Crear cuenta", y Descubrir, Mi Música, Favoritos, Ajustes y el final del test muestran un aviso: crear una cuenta o iniciar sesión para no perder los gustos y que las recomendaciones se vayan actualizando.
- **Crear cuenta siendo invitado:** la misma cuenta pasa a ser normal y conserva todo.
- **Iniciar sesión siendo invitado:** gustos y favoritos del invitado se añaden a la cuenta (sin duplicar), sus preferencias también si la cuenta no tenía, y el invitado se borra.
- Un invitado no puede cambiar contraseña ni eliminar cuenta (no tiene). Los invitados sin sesión válida con más de 45 días se borran solos.

**Recomendaciones (`GET /me/recommendations`).**
1. Semillas: hasta 10 artistas y hasta 5 géneros. La base son tus gustos (test y Mi Música); los me gusta solo suman un poco: como mucho 3 artistas y 2 canciones, para que un corazón no cambie todas las recomendaciones. Hasta 6 canciones semilla.
2. Candidatos: 40 artistas similares de cada semilla (Last.fm), los 40 más escuchados de cada género y los artistas de las canciones parecidas a tus canciones semilla. Para "Fuera de mi zona", también los de los dos estilos vecinos más frecuentes entre los candidatos que no están en tu perfil.
3. Se piden oyentes y etiquetas de los 60 mejores candidatos y se puntúan con los pesos de la tabla de los tres modos. "Similitud musical" combina el perfil de sonido y la similitud de Last.fm (ver "Fase 3: qué hay montado"). La preferencia de emergentes del test multiplica el peso de "descubrimiento" (×1, ×1,5 o ×2).
4. Reglas: no recomienda lo que está en tus gustos (lo que tiene me gusta sí puede seguir saliendo, con el corazón lleno); "Parecidos" exige relación clara; "Fuera de mi zona" solo artistas con algún estilo que no está en tu perfil; como mucho 4 recomendaciones por cada artista semilla (variedad); nada por debajo de 20 puntos.
5. Cada recomendación lleva su motivo ("Se parece a Slowdive, encaja con tu gusto por el shoegaze, es un artista emergente (20 mil oyentes)") y el % de afinidad. Se guarda 30 minutos por usuario; cambia en cuanto cambian sus gustos.
- **Descubrir se divide en secciones** (con un índice fijo arriba):
  - **Artistas para ti:** 18 por modo, con las pestañas de los tres modos.
  - **Canciones para ti (20):** como mucho la mitad son canciones parecidas a tus canciones (`track.getSimilar` de Last.fm, repartidas por turnos, como mucho 2 del mismo artista); el resto, las más escuchadas de los artistas recomendados. "(Edit)", "- Remastered" y similares cuentan como la misma canción. Se descartan las canciones parecidas con un parecido muy bajo en Last.fm (menos de 0,03, salían con un 5 % de afinidad). Se reúnen el doble de candidatas y se comprueba en Deezer cuáles tienen fragmento de 30 s: primero van las que se pueden escuchar y solo se completa con las que no si faltan (con el botón ▶ apagado desde el principio). Muchas canciones de grupos muy pequeños no están en Deezer.
  - **Álbumes para ti (12):** el disco más escuchado de los primeros artistas recomendados, con portada.
  - **Descubrimiento del día:** el primer emergente del modo Descubrimiento.
- **Al dar me gusta** la página no se recarga y lo que te gusta se queda donde está. Justo debajo aparece un recuadro "Porque te gusta…" con 3 cosas del mismo tipo (`GET /music/more-like`): canción → 3 canciones parecidas (con ▶ y corazón); artista → 3 artistas similares; álbum → 3 álbumes parecidos (el disco más escuchado de los 3 artistas más parecidos, porque Last.fm no compara discos). Siempre de artistas distintos y que no estén ya en tus gustos o favoritos. Funciona en Descubrir, Buscar y las fichas de artista y álbum (también desde el corazón de la cabecera). Las recomendaciones generales se actualizan la próxima vez que entras.
- **Artistas de un género comprobados:** en Last.fm hay etiquetas puestas en broma (Justin Bieber y NAV salían primero en "black metal", The Weeknd en "dubstep"). Un artista solo cuenta como de un género (test y recomendaciones) si ese género está entre sus 5 etiquetas principales con al menos un 40 % del peso de la primera (`artist.getTopTags`); en metal, punk y "-core", además debe tener otra etiqueta de esa familia.
- Se filtran etiquetas que no son estilos (décadas, países, "seen live"...).
- **Colaboraciones (`lastfm/solo.ts`):** Last.fm lista "Carolina Durante, Barry B" como si fuera un artista. Se distinguen de los grupos por los oyentes: la colaboración tiene muchísimos menos que sus miembros (2 frente a 70.767) y un grupo no ("Earth, Wind & Fire", 3 millones). Con coma o "feat.": menos del 20 % del principal; con "&", "y" o "x": menos del 10 % de ambos por separado, porque hay muchos dúos. En las listas de artistas se quitan; en canciones y discos se pone el artista principal; y al guardar o importar también. Probado con 39 nombres reales.

**Ficha de álbum (`/album/[artista]/[disco]`, `GET /music/album`).** Se entra pulsando la portada o el título de cualquier álbum (Descubrir, Buscar, ficha del artista y Favoritos).
- Canciones (Last.fm) con su duración (Deezer, más fiable) y las 3 más escuchadas del artista marcadas como "Popular"; cada una con corazón.
- Descripción: la de Last.fm (en español si existe; casi siempre está en inglés). Si no hay, una frase con los datos reales: año, estilos y sello.
- Curiosidades, todas sacadas de datos (nada inventado): fecha de salida y sello (Deezer), número de canciones y duración, canción más larga, su canción más escuchada y en qué puesto está entre las del artista, si es su disco más escuchado, oyentes y reproducciones, y cómo se suele describir (etiquetas).
- El disco de Deezer solo se usa si coinciden artista y título. Se guarda 24 horas.

**Fragmentos de 30 segundos.** Cada canción (ficha de álbum, Descubrir, ficha de artista, Buscar y Favoritos) tiene un botón para escuchar un fragmento. `GET /music/preview?artist=&track=` busca la canción en Deezer y redirige al mp3 solo si coinciden artista y título (sin contar "(Edit)", "- Remastered", tildes...); si no, 404 y el botón se apaga. El enlace de Deezer caduca a los ~15 minutos, así que se guarda 10. Hay un único reproductor en la web: al empezar otra canción se para la anterior; un anillo muestra el avance. En una prueba con 20 canciones recomendadas, 16 tenían fragmento (las demás tenían el título escrito de otra forma en Last.fm).

**Límite de Deezer.** Deezer solo permite unas 50 peticiones cada 5 segundos; si se pasan, responde "Quota limit exceeded". Una página como Descubrir pide más de 40 fotos de golpe, y antes ese error se guardaba como "no hay foto" una semana (por eso faltaban muchas). Ahora todas las llamadas (fotos, fragmentos y álbumes) pasan por `DeezerClient`: como mucho 45 peticiones cada 5 s (las demás esperan en cola), reintenta si Deezer corta y nunca guarda un error como "no hay datos". Si Deezer no responde, `/music/artist-image` da 503 y la web reintenta la foto una vez a los 3 s. Prueba: 93 fotos pedidas a la vez → 93 correctas, la más lenta en 5 s.

**El audio y las fotos pasan por nuestro backend.** Antes `/music/preview` y `/music/artist-image` redirigían a los servidores de Deezer (`dzcdn.net`), y la protección contra rastreo de Firefox o los bloqueadores podían impedir que sonaran las canciones o cargaran las fotos. Ahora el backend descarga el mp3 o la imagen y se la pasa al navegador, que solo habla con nuestra web. El límite de tiempo es solo hasta que Deezer responde (`common/upstream.ts`): antes se aplicaba también durante el envío y, si el navegador iba despacio (pestaña en segundo plano, audio en pausa), se caía todo el backend. El audio admite peticiones por trozos (Range), como piden los navegadores; si el enlace de Deezer ha caducado, se pide uno nuevo. Descubrir espera hasta 60 s a las recomendaciones (la primera vez, con la caché vacía, pueden tardar más de 15 s).

**No me gusta.** Junto a cada corazón (artistas, canciones y álbumes, salvo en Favoritos y Mi Música) hay un pulgar hacia abajo. Se guarda en la tabla `dislikes` (migración `no_me_gusta`, `GET/POST/DELETE /me/dislikes`) y también pasa de invitado a cuenta. Me gusta y no me gusta se excluyen: al marcar uno se quita el otro. Efectos en las recomendaciones: lo que no te gusta no se recomienda nunca (ni en el recuadro "Porque te gusta…"), tampoco canciones de un artista que no te gusta, y los artistas muy parecidos a uno que no te gusta (similitud de Last.fm ≥ 0,25) bajan hasta un 60 %. En la página, lo marcado se atenúa al momento. Si Last.fm no responde, las recomendaciones dan error en vez de guardarse vacías 30 minutos.

**Redes que filtran HTTPS.** En algunas redes (por ejemplo, la de la Generalitat Valenciana, certificado "GVA gvacertintermedio") se intercepta la conexión con Last.fm y el backend la rechaza por seguridad: sin Last.fm no hay búsqueda ni recomendaciones. No se desactiva la verificación de certificados; hay que usar otra red.

**Fotos de artistas y textos.** Last.fm ya no da fotos de artistas (devuelve una estrella genérica), así que se buscan en la API pública de Deezer (gratis, sin clave): `GET /music/artist-image?name=` redirige a la foto o da 404, y la web pone entonces la portada generada. Solo se acepta la foto si el nombre coincide exactamente (sin tildes ni mayúsculas), para no enseñar la de otro artista; se guarda una semana en memoria. En la web ya no se menciona Last.fm (ni en textos, ni en errores, ni en el pie). Si la web se hace pública, revisar las condiciones de uso de Last.fm y Deezer sobre atribución.

## Fase 3: qué hay montado

Migración `perfiles_de_sonido`: tablas `artist_sounds`, `api_cache` y `shown_recommendations`.

**Perfiles de sonido (`backend/src/sound/`).** Energía, ánimo (valencia), ritmo para bailar, acústica, instrumental y tempo.
- **Cómo se identifica al artista:** buscar por nombre no vale (hay 110 "Nirvana"). Se usa el mismo artista de Deezer que da la foto → los códigos ISRC de los discos de sus canciones más escuchadas (4 discos, 14 canciones de cada uno) → esas grabaciones en ReccoBeats, comprobando que el artista coincide. Si salen menos de 5 canciones, se completa con su catálogo en ReccoBeats. No hace falta MusicBrainz (1 petición por segundo).
- **Datos erróneos:** ReccoBeats analiza mal algunas canciones, sobre todo recientes (las del último disco de Bad Bunny salen con energía casi 0 y un volumen de −20 a −46 dB, y el artista parecía "tranquilo y melancólico"). Se descartan los valores imposibles y las canciones que suenan 14 dB por debajo de lo normal en ese artista, y el resto se resume con la mediana. Mínimo 3 canciones; con menos de 5 cuenta la mitad.
- **Caché:** 60 días (7 si no hay datos); un fallo del servicio no se guarda. Los que faltan se calculan en segundo plano de 3 en 3. Las recomendaciones esperan hasta 10 s; si quedan perfiles sin calcular, se usan sin ellos y el resultado se guarda solo 3 minutos en vez de 30.
- ReccoBeats está detrás de la clase `SoundProvider`: para cambiar de servicio basta con otra clase.
- **Prueba (2026-11-24):** 49 de 49 artistas con algo de público tienen perfil; Balocento, que no está en Deezer, no. Unos 1,5 s por artista.

**Puntuación.**
- **Similitud musical** = mitad perfil de sonido y mitad similitud de Last.fm; si falta uno, solo el otro; si faltan los dos, el criterio no cuenta (no se penaliza a los artistas diminutos).
- **Energía del test** ("tranquila" o "con energía"): sube o baja la puntuación hasta un 30 % según el perfil de sonido o, si no hay, según las etiquetas. Afecta a los artistas y, a través de ellos, a los álbumes y a las canciones de los artistas recomendados; no a las canciones parecidas a tus canciones.
- **Descubrimiento:** un 20 % es no haberse recomendado ya otro día (`shown_recommendations`). Lo que tiene me gusta no cuenta como visto.
- **Reparto entre tus artistas:** la mitad de los 60 candidatos se reparte a partes iguales entre tus artistas y géneros, y cada uno tiene su parte de la lista final. Antes, con Slowdive, Nirvana y Brian Eno, Slowdive ocupaba casi todo (Last.fm le da parecidos más altos).
- **Etiquetas:** se descartan ciudades, países, sellos e instrumentos ("vancouver", "colombia", "4ad") y se unifican las que se escriben de varias formas ("dreampop" = "dream pop"). Un estilo solo cuenta como nuevo si lo comparten al menos dos candidatos.
- **Motivos nuevos:** "tiene el sonido tranquilo que buscas", "su sonido es enérgico y oscuro, como el de Metallica".
- **Pesos en `backend/config/recomendaciones.json`:** los de los tres modos, la parte de sonido, la de novedad, el efecto de la energía, el castigo por no me gusta y el límite de emergente. Se leen en cada cálculo (no hace falta reiniciar); si el archivo tiene un error, se usan los valores por defecto y se avisa en la consola.

**Caché de Last.fm en la base de datos (`api_cache`).** Sobrevive a los reinicios y, si Last.fm no responde, se usa la última respuesta guardada (hasta 30 días caducada): lo que ya se haya visto sigue funcionando. La clave de la API no se guarda.

**Explorar de géneros (quitado el 2026-11-24; desde el 25 Explorar es un buscador).** Sus páginas de género siguen en `/genero/[genero]`, a las que se llega desde las fichas de artistas y discos, la búsqueda y las estadísticas. Antes: Los 82 géneros (populares, por familias, todos o buscando), "Géneros nuevos para ti" (frecuentes entre tus candidatos y que no tienes) y "Artistas emergentes para ti". Cada género (`/explorar/[etiqueta]`, `GET /music/genre`) tiene descripción, los más escuchados, los menos conocidos (puestos 151 a 200 de la etiqueta con menos de 150 mil oyentes; en géneros enormes como rock o pop se mira hasta el puesto 950), canciones y álbumes, siempre de artistas comprobados. Las etiquetas de la ficha de artista y de Buscar llevan a su género.

**Otras pantallas.** Perfil de sonido en la ficha del artista (`GET /music/artist-sound`) y "Tu sonido" en Mi Música (`GET /me/sound`). Los datos DEMO de artistas y géneros se han eliminado. En las tarjetas de artista, los botones van debajo del texto (lo tapaban).

**Tiempos reales:** las primeras recomendaciones de un perfil nuevo tardan unos 25 s; con los datos ya guardados, de 2 a 5 s; repetidas, al momento. Una página de género tarda de 7 a 16 s la primera vez y después es inmediata durante un día.

**Tests:** 65 unitarios (incluye el criterio de "terminada": 3 artistas → tres listas distintas con motivo) y 9 e2e.

## Fase 4: qué hay montado

**Importar mis gustos (`/importar`, también para invitados).** Tres caminos que acaban en la misma pantalla, "Elige qué añadir", con lo más escuchado ya marcado (15 artistas y 10 canciones) y lo que ya se tiene desactivado. Migraciones `origen_gustos` y `origen_apple_youtube`: cada gusto guarda de dónde sale (`tastes.source`), y todo lo importado de un sitio se puede quitar de una vez (`DELETE /me/tastes?source=`).

1. **Archivo de mi música** (`frontend/src/lib/importar*.ts`). Se lee en el navegador y no se sube. Cada archivo se reconoce por su contenido, porque los nombres cambian con el idioma y los años. De un .zip solo se abren los archivos de música (ni búsquedas, pagos, comentarios ni suscripciones); también los .zip que lleve dentro.
   - **Spotify:** historial del último año o completo, biblioteca y playlists.
   - **Apple Music:** copia de privacy.apple.com (historial diario, actividad, biblioteca, favoritos), biblioteca .xml de la app Música o iTunes y playlists .txt.
   - **YouTube Music:** Google Takeout, historial en JSON o HTML y biblioteca de canciones, en español o inglés. Solo cuenta YouTube Music y los canales de artista ("Nirvana - Topic").
   - **Puntos:** 1 por escucha (de más de 30 s si se sabe), 3 por estar en la biblioteca o una playlist, 10 por canción guardada o favorita, 20 por artista seguido. Si hay varios historiales del mismo servicio se usa el más completo.
2. **Cuenta de Last.fm** (`POST /me/import/lastfm`): nombre de usuario y periodo. Lee lo público, no guarda nada en caché.
3. **Pegar una lista** (`POST /me/import/resolve`): hasta 60 líneas, "Artista", "Artista - Canción" o al revés (gana el orden con más oyentes: existe una canción "Nirvana" de un grupo "Lithium"), sin importar tildes ("rosalia" → ROSALÍA); dice cuáles no reconoce. También un CSV de playlist (Exportify, TuneMyMusic, Soundiiz).

**Recomendaciones.** Los artistas y canciones de partida se reparten por turnos entre lo elegido a mano y lo importado de cada sitio (`recommendations/seeds.ts`), con sitio reservado para 2 me gusta: importar 25 artistas no borra lo que elegiste tú.

**Comprobado:** 14 pruebas de los lectores con archivos de mentira (`frontend/pruebas`, `npm test`), 71 unitarias y 10 e2e del backend, y los tres caminos en el navegador. Last.fm y las listas, con conexión real. **Sin comprobar:** copias de datos reales (los formatos de Apple y YouTube salen de documentación y de otros programas).

## Fase 5: qué hay montado

Migración `playlists_y_aprendizaje`: tablas `playlists` y `playlist_items`, ajuste `users.learn_from_likes` y, en `shown_recommendations`, los modos en que salió cada artista y cuánto puntuó en cada criterio.

**Playlists (`/playlists`, `/me/playlists`).** Hasta 50 por usuario y 300 canciones cada una, sin repetir. Se crean a mano, se renombran, ordenan y borran; pasan de invitado a cuenta. Se añaden canciones buscando, con las favoritas, o con el botón de playlist de cualquier canción (en móvil, en el recuadro que sale al dar me gusta y en Favoritos).
- **Generar:** "Para hoy" (recomendaciones al azar y hasta 5 favoritas), "Tranquila" y "Con energía" (artistas recomendados según su perfil de sonido; si hay pocos, también parecidos a ellos y lo más cercano de lo suyo) y "Más como esta" (canciones parecidas a una). 25 canciones, en principio 2 por artista, sin lo que no gusta y primero las que se pueden escuchar.
- **Escuchar seguida:** un fragmento de cada canción, saltando las que no tienen.
- **Exportar** (botón en cada playlist de la lista y dentro de ella) a Spotify, Apple Music, YouTube Music o a una lista (CSV, .txt o copiar): CSV o texto para TuneMyMusic o Soundiiz (gratis, sin cuentas nuestras) y enlaces al buscador del servicio canción a canción. Se recuerda en el navegador qué servicio usa cada uno. No se conecta con ninguno: Spotify limita a 5 usuarios, YouTube tiene un cupo diario para toda la web y Apple cuesta 99 $ al año.

**Estadísticas y evolución (`GET /me/stats`, en Mi Música).** Artistas recomendados y descubiertos (recomendados antes del me gusta; un me gusta a una canción o disco cuenta para su artista), cuántos son emergentes, aciertos por modo (con 3 opiniones o más), géneros y evolución. La evolución es por semanas los primeros dos meses y después por meses: en cada periodo, el reparto de los gustos y favoritos actuales que ya se tenían entonces, y la energía y el ánimo medios. Colores comprobados para daltonismo y contraste, con tabla equivalente.

**Aprender de las opiniones (`insights/learning.ts`).** Con 3 me gusta y 5 opiniones en recomendaciones, se comparan los criterios de lo que gustó con lo que no gustó o se ignoró (esto último pesa un 25 %, y solo tras un día). Cada criterio sube hasta ×1,4 o baja hasta ×0,7, poco a poco según cuántas opiniones haya. Mi Música explica qué ha cambiado. Se apaga en Ajustes: entonces los favoritos no cambian las recomendaciones (lo que no gusta sigue sin recomendarse).

**Ya no queda nada DEMO.** El interruptor "Mostrar mi perfil a mis amigos" se ha quitado: en la web no hay amigos.

**Comprobado:** 147 pruebas unitarias y 15 e2e del backend, 23 del frontend, y las pantallas en el navegador con las APIs reales (2026-11-24): playlists nuevas en 2 a 8 s (hasta 15 s si hay que calcular perfiles de sonido), aprendizaje con 10 opiniones y apagado en Ajustes.

## Idiomas

Cada persona elige uno, varios o todos los idiomas en los que escucha (24 opciones, incluida "Instrumental"): en el test, en Descubrir y en Mi Música. Se guarda en `users.languages` (vacío = todos; migración `idiomas`). Solo se recomienda lo de esos idiomas: artistas, canciones, álbumes, "Más para ti", "Porque te gusta…" y playlists. La búsqueda y las páginas de género no se filtran.
- **Cómo se sabe (`backend/src/language/`):** ninguna API lo dice. Se juntan los títulos de hasta 50 canciones del artista (Last.fm; si faltan, Deezer) y se detecta el idioma con `franc`. Aparte: alfabetos propios (japonés, coreano, ruso, árabe…), etiquetas para japonés, coreano, chino, euskera, gallego y catalán (los títulos engañan: el k-pop los tiene en inglés), y palabras propias para euskera y gallego. El país no cuenta: Hinds es "spanish" y canta en inglés. Instrumental: por etiquetas.
- **Precisión (2026-11-24, con Last.fm):** 169 de 172 artistas de idioma conocido. Es el mismo grupo con el que se afinó, así que en otros será algo menor. Falla en bilingües (Izaro, Måneskin) y en algún grupo vasco que canta en español (Piperrak).
- **Región no es idioma:** las etiquetas vascas, gallegas y catalanas se contrastan con los títulos (Lendakaris Muertos o Novedades Carminha cantan en español). Las palabras compartidas entre lenguas vecinas no cuentan ("El riu" no es español), y el reguetón con títulos en jerga se toma como español.
- **Por canción:** si el título está claramente en un idioma, manda el título; si no, el idioma principal del artista. Un segundo idioma solo cuenta si lo tiene un tercio de sus títulos.
- **Lo que no se sabe no sale** cuando hay idiomas elegidos. Se guarda 90 días (7 si no se sabe) en `artist_languages`; lo que falta se calcula en segundo plano y la página avisa.
- Si en esos idiomas hay pocos artistas cercanos, se buscan más con etiquetas del idioma ("spanish", "j-pop"…) que compartan estilo, y parecidos a los que ya han salido.

## Más datos, más recomendaciones

Cinco niveles (`recommendations/level.ts`) según lo que la web sabe de ti: artista o canción en los gustos, 2 puntos; género o me gusta, 1; no me gusta, 0,5. Niveles a 0, 12, 30, 60 y 110 puntos. Del primero al último: de 18 a 42 artistas por modo, de 20 a 60 canciones, de 12 a 30 álbumes, de 10 a 24 artistas de partida y de 2 a 12 secciones extra.
- **"Más para ti" (`GET /me/recommendations/more`), al final de Descubrir:** porque te gusta X, canciones y discos de tus artistas, joyas ocultas, muy conocidos que te faltan, la radio de una canción, para relajarte, para venirte arriba, imprescindibles de tus géneros, para asomarte a géneros nuevos y discos de emergentes. Sin repetir lo de arriba ni entre secciones, alternando artistas, canciones y discos. Cada día empieza por otros. Primero sale una sección de cada clase y solo si sobra sitio se repiten; con idiomas elegidos se parte antes de los artistas y canciones en esos idiomas. Llegan por partes (`GET /me/recommendations/more/progress`): el orden se decide antes, cada una se enseña en cuanto está y una que tarda más de 12 s se salta.
- **Géneros cuando MusicBrainz falla (19 de diciembre de 2026):** MusicBrainz → Wikidata → géneros de los discos en Deezer. A MusicBrainz se le deja descansar 1 minuto tras 4 fallos seguidos, en vez de insistir con toda la web esperando. Los artistas de un género salen entonces de ListenBrainz. Un perfil nuevo de 20 artistas y 10 géneros pasó de unos 4 minutos a 1 con MusicBrainz caído. El cálculo del sonido cede el turno en la cola de Deezer a lo que se está esperando ver.
- **Límites:** hasta 10.000 gustos por perfil (un tope de seguridad; en la práctica, sin límite), 1.000 en el test y por cada guardado al importar (la web los envía en tandas de 500) y 2.000 favoritos. Las recomendaciones parten cada vez de unos 20 artistas, 12 canciones y 10 géneros de tus gustos.
- **Tiempos medidos:** primera vez, de 1 a 23 s (hasta 55 s la primera vez que se usa un idioma nuevo, con todo por averiguar); después, al instante. Si ninguno de tus artistas canta en el idioma elegido, hay menos secciones extra.
- Enseña el nivel y cuánto falta para el siguiente.

## Recomendaciones por partes

Descubrir no espera a tenerlo todo (2026-11-24). Al guardar el test (`POST /me/import`) el servidor ya empieza a calcular, y la página pregunta por `GET /me/recommendations/progress?job&since`, que contesta en cuanto hay algo nuevo (como mucho 8 s).
- **Servidor (`recommendations/progress.ts`, `Job`):** un solo cálculo por perfil aunque lo pidan varias páginas. Orden: 6 artistas, 12, discos y canciones de esos, y el resto según llegan los perfiles de sonido y los idiomas.
- **Página (`descubrir/en-vivo.tsx`, `lib/progreso.ts`):** lo que ya se ve no se mueve, lo nuevo va debajo. Al recargar sale ordenado por afinidad. Tras un cambio de gustos se deja lo anterior hasta tener lo nuevo; si cambia el idioma, se empieza de cero.
- **Tiempos con todo sin guardar:** primeros artistas a los 2-5 s (antes 20-25 s) y todo a los 14-20 s. Con un idioma ajeno a tus gustos, entre 5 y 10 s.

## Géneros

293 géneros (antes 82), los mismos en el test y en las fichas de artistas y discos. Se compararon con las etiquetas de 5.062 artistas (1.122 de los más escuchados): antes solo el 57 % estaba en el test, ahora el 86 % (90 % en los populares). Lo que queda son etiquetas muy raras o que no son géneros, y no se enseñan; si un artista no tiene ninguno de la lista (64 de 5.062), salen los suyos.
- **Listas:** `frontend/src/lib/genres.ts` (nombre y familia) y `backend/src/genres/genre-tags.ts` (etiquetas y otras formas de escribirlas: "rap francais" → Rap francés). Una prueba comprueba que son iguales.
- **Lugares y lenguas no son géneros:** galiza, català, basque, brasil… ya no salen como género.
- **Test:** a la vista están los 82 de siempre; los 211 añadidos (`searchOnly`) solo salen al buscarlos.

## Escuchas (2026-11-25)

Al importar se puede guardar cuántas veces se ha escuchado cada canción. Es opcional: una casilla, sin marcar de entrada, en "Elige qué añadir".
- **Qué se guarda:** canción, artista y número de veces (tabla `listens`, migración `escuchas`), de las 2.000 canciones más oídas por sitio. Sin fechas ni horas. El archivo sigue sin subirse: el navegador manda solo eso, en tandas de 500 canciones u 80 KB.
- **Qué cuenta:** solo reproducciones (Spotify, Apple y YouTube Music, o la columna de reproducciones de un CSV). Estar en la biblioteca o en una playlist da puntos, pero no es una escucha. De Last.fm, hasta 2.000 canciones del periodo elegido (4 peticiones).
- **No se suma dos veces:** al volver a importar del mismo sitio se queda el número mayor. Spotify, Apple, YouTube y listas se suman entre sí; Last.fm no, porque suele apuntar lo mismo: se queda el mayor.
- **Verlo y borrarlo:** "Lo que más has escuchado" en Mi Música (solo el propio usuario), con botón para borrarlo todo. "Quitar" en Importar borra los gustos y las escuchas de ese sitio. Al borrar la cuenta se borran; al entrar desde invitado pasan a la cuenta.
- **API:** `GET/POST/DELETE /me/listens`, `POST /me/listens/lastfm`.
- **Todavía no** cambia las recomendaciones. **Sin comprobar:** Last.fm real (el 25/11 no había conexión) y copias de datos reales.

## Amigos (2026-12-03)

Buscar a amigos y ver sus gustos y lo que les gusta (página **Amigos**, en el menú).
- **Quién:** solo cuentas registradas; los invitados ven un aviso para crear cuenta.
- **Cómo te encuentran:** cada uno elige un nombre de usuario (`@nombre`, de 3 a 20 letras sin acentos, números, puntos o guiones bajos; único). Se busca por nombre de usuario o por nombre, **nunca por email**. Sin nombre de usuario no sales en las búsquedas ni puedes pedir amistad.
- **Privacidad:** amistad con solicitud. Hasta que la otra persona acepta no se ve nada; aceptada, los dos ven los gustos (artistas, canciones y géneros) y los me gusta (favoritos) del otro. Las escuchas, las playlists y los "no me gusta" no se enseñan. Rechazar, cancelar o dejar de ser amigos borra la amistad. Si los dos se piden amistad, quedan como amigos.
- **Perfil del amigo** (`/amigos/@usuario`): lo que tenéis en común (artistas en gustos o favoritos de los dos) y sus gustos y me gusta, con lo común primero y marcado. El corazón guarda en tus favoritos.
- **Datos:** columna `username` en `users` y tabla `friendships` (migración `amigos`). Al borrar una cuenta se borran sus amistades.
- **API:** `GET /me/friends`, `PUT /me/friends/username`, `GET /me/friends/search?q=`, `POST /me/friends/requests`, `POST /me/friends/requests/:usuario/accept`, `GET /me/friends/:usuario`, `DELETE /me/friends/:usuario`. Límites por minuto en búsqueda (60), solicitudes (30) y cambio de nombre (10); hasta 100 solicitudes sin contestar y 500 amigos.
- **Menú:** con 7 apartados, la barra de arriba sale desde 1.024 px; por debajo (móvil y tableta), la de abajo.

**Comprobado:** 168 pruebas unitarias y 16 e2e del backend (una nueva con el recorrido de amigos), 23 del frontend, y en el navegador con dos cuentas de prueba (ya borradas): buscar, aceptar, ver gustos y me gusta, guardar con el corazón, dejar de ser amigos, invitado, móvil, tableta y 1.024 px.

## Despliegue en Google Cloud (2026-12-04)

Preparado para Cloud Run (web y API) con Cloud SQL (PostgreSQL 17) y Secret Manager: `backend/Dockerfile`, `frontend/Dockerfile` y el script `despliegue/desplegar-google-cloud.ps1`. Guía completa en `docs/desplegar-google-cloud.md`.
- La web lee la dirección de la API al arrancar (`/api` se reenvía en `src/proxy.ts`, ya no en `next.config.ts`) y se compila como servidor independiente (`output: "standalone"`).
- Límites de peticiones por persona aunque todo pase por la web: la web manda la IP del visitante con una clave compartida (`PROXY_KEY`) y la API solo se fía de ella si la clave coincide.
- La API escucha en `API_PORT` (local) o `PORT` (Cloud Run) y aplica las migraciones al arrancar.
- **Sin comprobar:** el despliegue real (no había `gcloud` ni Docker). Sí comprobado en local, compilado como en producción.

## Servicios y credenciales

| Servicio | Para qué | Variable de entorno | Fase | Estado |
|---|---|---|---|---|
| GitHub | Guardar el código ([Saul-Beneito/mussic-sonnar](https://github.com/Saul-Beneito/mussic-sonnar), privado) | — | 0 | Listo |
| Node.js | Ejecutar frontend y backend | — | 0 | Instalado |
| PostgreSQL local | Base de datos (usuario `mussic`, base `mussic_sonnar`) | `DATABASE_URL` | 0 | Listo |
| Last.fm | Datos y similitud de artistas | `LASTFM_API_KEY` | 2 | Listo |
| Email por SMTP (p. ej. una cuenta de Gmail con contraseña de aplicación, gratis) | Recuperar contraseña | `SMTP_USER`, `SMTP_PASSWORD` | 2 | Listo (sin él, el enlace sale en la consola del backend) |
| ReccoBeats | Perfiles de sonido | — (sin clave) | 3 | Listo |
| Despliegue (servidor, acceso remoto) | Que los amigos usen la web | — | Más adelante | Aplazado |

Las sesiones no necesitan secreto: son tokens aleatorios guardados en la base de datos.
