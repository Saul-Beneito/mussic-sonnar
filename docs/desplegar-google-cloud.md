# Desplegar Mussic Sonnar en Google Cloud

Así queda montado:

| Pieza | Servicio de Google Cloud | Nombre |
|---|---|---|
| Web (Next.js) | Cloud Run | `mussic-web` |
| API (NestJS) | Cloud Run | `mussic-api` |
| Base de datos (PostgreSQL 17) | Cloud SQL | `mussic-db` |
| Claves (base de datos, Last.fm, email) | Secret Manager | `mussic-*` |

El navegador solo habla con la web. La web reenvía `/api/...` a la API, y la API es la única que entra en la base de datos. Las imágenes las construye Google con los `Dockerfile` de `backend/` y `frontend/`, así que no hace falta instalar Docker.

## Lo que necesitas

1. Una cuenta de Google Cloud con un **proyecto** y una **cuenta de facturación** asociada. Las cuentas nuevas tienen crédito gratuito.
2. **Google Cloud CLI** (`gcloud`) instalado en Windows: https://cloud.google.com/sdk/docs/install
3. Haber iniciado sesión. En PowerShell:

   ```powershell
   gcloud auth login
   ```

4. El `backend\.env` de este ordenador con `LASTFM_API_KEY` (y `SMTP_USER` y `SMTP_PASSWORD` si quieres emails de recuperación). El script los copia a Secret Manager; el `.env` nunca se sube.

## Desplegar

Desde la carpeta del proyecto, con el ID de tu proyecto de Google Cloud (lo ves arriba en la consola, por ejemplo `mussic-sonnar-123456`):

```powershell
powershell -ExecutionPolicy Bypass -File despliegue\desplegar-google-cloud.ps1 -Proyecto TU-PROYECTO
```

La primera vez tarda unos 25 minutos: 10 en crear la base de datos y unos 5-10 en cada imagen. Al terminar escribe la dirección de la web, del tipo `https://mussic-web-123456789.europe-southwest1.run.app`.

Qué hace, en orden:
1. Activa los servicios de Google Cloud que hacen falta.
2. Crea la base de datos (PostgreSQL 17, la máquina más pequeña, copia de seguridad diaria a las 03:00) con un usuario y una contraseña aleatoria que solo se guarda en Secret Manager.
3. Guarda las claves en Secret Manager: la de la base de datos, una clave interna entre la web y la API, y las de Last.fm y el email copiadas de tu `backend\.env`.
4. Crea una cuenta de servicio `mussic-run` que solo puede leer esas claves y conectarse a la base de datos.
5. Construye y publica la API. Al arrancar aplica sola las migraciones de la base de datos.
6. Construye y publica la web, y comprueba que la API responde y llega a la base de datos.

**Región:** por defecto la API y la base de datos en Madrid (`europe-southwest1`, se cambia con `-Region`) y la web en Bélgica (`europe-west1`, se cambia con `-RegionWeb`).

## Subir una versión nueva

Fusiona el pull request en `main`, haz `git pull` y vuelve a ejecutar el mismo comando. Lo que ya existe se reutiliza: la base de datos y sus datos no se tocan, y las migraciones nuevas se aplican solas.

## Tu propio dominio

Montado el 2026-12-21: **https://mussicsonnar.es**, comprado en STRATO. La web está en Bélgica (`europe-west1`) porque Cloud Run no admite dominio propio en Madrid; la API y la base de datos siguen en Madrid. Google da esta función como versión preliminar.

| Registro en STRATO | Valor |
|---|---|
| TXT | `google-site-verification=…` (demuestra a Google que el dominio es tuyo: no lo borres) |
| A | `216.239.32.21` |
| AAAA | `2001:4860:4802:32::15` |
| CNAME `www` | `ghs.googlehosted.com.` |

El certificado HTTPS lo pone y lo renueva Google. `www.mussicsonnar.es` redirige a `mussicsonnar.es` (`frontend/next.config.ts`). Para ver el estado:

```powershell
gcloud beta run domain-mappings list --region europe-west1 --project mussic-sonnar-ed96
```

Para usar otro dominio:

1. Verifícalo en Google Search Console con la misma cuenta de Google Cloud y únelo con `gcloud beta run domain-mappings create --service mussic-web --domain tudominio.com --region europe-west1`. Crea en tu proveedor los registros DNS que indique.
2. Vuelve a ejecutar el script con el dominio, para que los emails de recuperación lleven bien el enlace:

   ```powershell
   powershell -ExecutionPolicy Bypass -File despliegue\desplegar-google-cloud.ps1 -Proyecto TU-PROYECTO -Dominio https://tudominio.com
   ```

## Ver qué pasa

```powershell
gcloud run services logs read mussic-api --region europe-southwest1 --limit 50
```

```powershell
gcloud run services logs read mussic-web --region europe-west1 --limit 50
```

También en la consola: Cloud Run → servicio → *Registros*.

## Cuánto cuesta (aproximado)

- **Cloud SQL** (`db-f1-micro`, 10 GB): unos 10-12 € al mes. Es lo único que se paga aunque no entre nadie.
- **Cloud Run**: con pocas visitas entra en la capa gratuita. Se apaga cuando no hay visitas (`--min-instances 0`), así que la primera visita tras un rato tarda unos segundos más. Para quitar esa espera, pon `--min-instances 1` en el script (unos 10-15 € más al mes por servicio).
- **Secret Manager y Cloud Build**: céntimos.

Para no llevarte sorpresas, pon una alerta de presupuesto en Facturación → *Presupuestos y alertas*.

## Que la tarjeta no pague nada (corte automático)

Montado el 2026-12-04 en el proyecto `mussic-sonnar-ed96`. La cuenta de facturación es de pago con créditos (273 € que caducan el 5 de marzo de 2027): sin esto, cuando se acaben o caduquen, Google cobraría a la tarjeta.

- **Presupuesto** «Mussic Sonnar: tarjeta a 0» en toda la cuenta de facturación. Cuenta solo el gasto que **no** cubren los créditos (`INCLUDE_ALL_CREDITS`). Manda el gasto varias veces al día al tema de Pub/Sub `corte-facturacion` y un correo si pasa de 0 €.
- **Programa** `corte-facturacion` (Cloud Run functions, código en `despliegue/corte-facturacion/`): si ese gasto pasa de 0 €, **quita la facturación** del proyecto. Google para la web, la API y la base de datos, y deja de cobrar. Su cuenta de servicio solo puede quitar la facturación de este proyecto.
- **Límite real:** Google tarda unas horas en contar el gasto, así que entre que se acaba el crédito y el corte se podrían cobrar unos céntimos o algún euro. Para no llegar a eso, mira de vez en cuando Facturación → Créditos.
- **Los demás proyectos** de la cuenta (prod, nonprod, development, central-logging-monitoring y My First Project) estaban vacíos y se les quitó la facturación el 2026-12-04, porque la cuenta solo deja 5 proyectos con facturación. Si alguno se vuelve a unir, el presupuesto avisará por correo, pero el corte solo apaga Mussic Sonnar.

**Si salta el corte**, la web se apaga. Los datos se conservan un tiempo, pero no conviene dejarlo así semanas. Para volver a encenderla, una vez decidido cómo pagar (créditos nuevos o la tarjeta):

```powershell
gcloud billing projects link mussic-sonnar-ed96 --billing-account=01466C-BC57B0-182039
```

**Probar el corte sin cortar nada:** cambia a simulación, manda un aviso falso y mira el registro:

```powershell
gcloud run services update corte-facturacion --region europe-southwest1 --project mussic-sonnar-ed96 --update-env-vars SIMULAR=true
```

```powershell
gcloud pubsub topics publish corte-facturacion --project mussic-sonnar-ed96 --message '{"costAmount":3.5,"currencyCode":"EUR"}'
```

```powershell
gcloud functions logs read corte-facturacion --gen2 --region europe-southwest1 --project mussic-sonnar-ed96 --limit 5
```

Debe poner «SIMULACIÓN: se cortaría… ¿Tiene permiso? sí». Después vuelve a dejarlo activo con `--update-env-vars SIMULAR=false`.

## Detalles técnicos

- **Variables de la API:** `DATABASE_URL`, `PROXY_KEY`, `LASTFM_API_KEY`, `SMTP_*` (secretos); `NODE_ENV=production`, `FRONTEND_URL` (dirección de la web, para los enlaces de los emails). El puerto lo da Cloud Run en `PORT`.
- **Variables de la web:** `API_URL` (dirección de la API) y `PROXY_KEY`. Se leen al arrancar, no al compilar, así que la misma imagen vale para cualquier dirección.
- **Límites de peticiones por persona:** en la nube todo llega a la API desde la web, así que la web le pasa la IP de cada visitante (la última de `X-Forwarded-For`, que es la que pone Google) junto con `PROXY_KEY`. La API solo se fía de esa IP si la clave coincide (`backend/src/common/client-ip.ts`). Así los 10 intentos de inicio de sesión por minuto son de cada persona y no de todos juntos.
- **Cookies:** con `NODE_ENV=production` la cookie de sesión lleva `Secure`, que exige HTTPS. Cloud Run siempre usa HTTPS.
- **Una sola instancia de la API** (`--max-instances 1`): el progreso de las recomendaciones se guarda en memoria y con varias instancias podría perderse entre peticiones. Una instancia aguanta muchas personas a la vez (80 peticiones simultáneas).
- **Base de datos:** la API se conecta por el socket de Cloud SQL (`?host=/cloudsql/...`), sin abrir la base de datos a internet.

## Comprobado y sin comprobar

**Comprobado en este ordenador (2026-12-04):** la web y la API compiladas como en producción, en otros puertos y con la dirección de la API dada al arrancar. La web llega a la API y a la base de datos; el invitado se crea con cookie `Secure`; el reenvío de `/api` funciona con datos y cookies. Los límites van por persona: a la décima vez se bloquea esa IP y no las demás, y no se pueden engañar ni inventando la IP ni llamando directamente a la API sin la clave.

**Comprobado con Docker (2026-12-04):** las dos imágenes se construyen con estos `Dockerfile` y funcionan con `PORT=8080` como en Cloud Run. Con una base de datos vacía, la API aplica las 12 migraciones y, al reiniciar, no repite ninguna. Funcionan el registro, los gustos, los amigos, la búsqueda real en Last.fm y Deezer y todas las páginas; los contenedores no se ejecutan como administrador y no llevan ningún `.env`. La primera vez que se calculan recomendaciones con la base de datos vacía tarda alrededor de un minuto (la página se ve enseguida con «Buscando artistas…»); después, menos de un segundo. Tamaño: API 875 MB (sin las herramientas de desarrollo; casi todo es Prisma, que hace falta para las migraciones) y web 389 MB.

**Desplegado de verdad (2026-12-04)** en el proyecto `mussic-sonnar-ed96`, región Madrid:
- Web: https://mussic-web-1099329452852.europe-southwest1.run.app
- API: https://mussic-api-1099329452852.europe-southwest1.run.app

El script terminó sin errores a la primera (unos 25 minutos). Comprobado en la web publicada: invitado con cookie `Secure`, la web llega a la API y a la base de datos, búsqueda real en Last.fm y Deezer, y las páginas principales sin errores. También que la IP del visitante es la última de `X-Forwarded-For`: poniendo IPs falsas delante, a la décima vez se bloquea igual. Last.fm y el email (SMTP) se copiaron del `backend\.env` a Secret Manager.
