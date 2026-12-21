# Despliega Mussic Sonnar en Google Cloud: base de datos en Cloud SQL, backend y web en Cloud Run,
# y las claves en Secret Manager. Se puede volver a ejecutar para subir una versión nueva: lo que ya
# existe se reutiliza (la base de datos y sus datos no se tocan).
#
# Uso, desde la carpeta del proyecto (ver docs/desplegar-google-cloud.md):
#   powershell -ExecutionPolicy Bypass -File despliegue\desplegar-google-cloud.ps1 -Proyecto mi-proyecto
# Opcional: -Region europe-southwest1 (Madrid, por defecto: API y base de datos), -RegionWeb europe-west1
# (Bélgica, por defecto: la web, porque Madrid no admite dominio propio) y -Dominio https://midominio.com

param(
    [Parameter(Mandatory = $true)][string]$Proyecto,
    [string]$Region = 'europe-southwest1',
    [string]$RegionWeb = 'europe-west1',
    [string]$Dominio = 'https://mussicsonnar.es'
)

$ErrorActionPreference = 'Continue'
Set-Location -Path (Split-Path -Parent $PSScriptRoot)

# Nombres de lo que se crea en Google Cloud
$Instancia = 'mussic-db'
$BaseDatos = 'mussic_sonnar'
$UsuarioDb = 'mussic'
$Api = 'mussic-api'
$Web = 'mussic-web'
$Cuenta = 'mussic-run'

function Paso($texto) { Write-Host "`n> $texto" -ForegroundColor Magenta }
function Fallo($texto) { Write-Host "`nERROR: $texto" -ForegroundColor Red; exit 1 }
function Comprobar($texto) { if ($LASTEXITCODE -ne 0) { Fallo $texto } }
# Ejecuta gcloud sin mostrar errores y devuelve lo que escribe (para preguntar si algo existe)
function Consultar { $salida = & gcloud @args 2>$null; if ($LASTEXITCODE -eq 0) { return ($salida -join "`n").Trim() } return $null }
function Aleatorio($bytes) { $b = New-Object byte[] $bytes; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); return -join ($b | ForEach-Object { $_.ToString('x2') }) }

# Guarda un secreto en Secret Manager (solo añade una versión nueva si ha cambiado). El valor no se muestra.
function Guardar-Secreto($nombre, $valor) {
    if (-not (Consultar secrets describe $nombre --project $Proyecto --format 'value(name)')) {
        gcloud secrets create $nombre --replication-policy automatic --project $Proyecto --quiet | Out-Null
        Comprobar "No se pudo crear el secreto $nombre"
    } elseif ((Consultar secrets versions access latest --secret $nombre --project $Proyecto) -eq $valor) {
        return
    }
    $tmp = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($tmp, $valor, (New-Object Text.UTF8Encoding $false))
        gcloud secrets versions add $nombre --data-file $tmp --project $Proyecto --quiet | Out-Null
        Comprobar "No se pudo guardar el secreto $nombre"
    } finally { Remove-Item $tmp -Force }
}

# Lee una variable del backend\.env local (sin comillas). Vacío si no está.
function Leer-Env($clave) {
    if (-not (Test-Path 'backend\.env')) { return '' }
    foreach ($linea in Get-Content 'backend\.env' -Encoding UTF8) {
        if ($linea -match "^\s*$clave\s*=\s*(.*)$") { return $Matches[1].Trim().Trim('"').Trim("'") }
    }
    return ''
}

Write-Host 'Mussic Sonnar: despliegue en Google Cloud' -ForegroundColor Magenta

Paso 'Comprobando gcloud y la sesión'
if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) { Fallo 'No se encuentra gcloud. Instala Google Cloud CLI: https://cloud.google.com/sdk/docs/install' }
$cuentaGoogle = Consultar auth list --filter 'status:ACTIVE' --format 'value(account)'
if (-not $cuentaGoogle) { Fallo 'No has iniciado sesión. Ejecuta: gcloud auth login' }
$numero = Consultar projects describe $Proyecto --format 'value(projectNumber)'
if (-not $numero) { Fallo "No se encuentra el proyecto $Proyecto o no tienes acceso." }
Write-Host "Proyecto $Proyecto ($numero), región $Region"

Paso 'Activando los servicios de Google Cloud (la primera vez tarda un poco)'
gcloud services enable run.googleapis.com sqladmin.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com iam.googleapis.com --project $Proyecto
Comprobar 'No se pudieron activar los servicios. ¿Tiene el proyecto una cuenta de facturación?'

Paso 'Base de datos (Cloud SQL, PostgreSQL 17)'
if (-not (Consultar sql instances describe $Instancia --project $Proyecto --format 'value(name)')) {
    Write-Host 'Creando la instancia. Tarda unos 10 minutos...'
    gcloud sql instances create $Instancia --project $Proyecto --region $Region --database-version POSTGRES_17 --edition ENTERPRISE --tier db-f1-micro --storage-size 10 --storage-auto-increase --backup-start-time 03:00 --quiet
    Comprobar 'No se pudo crear la base de datos.'
}
if (-not (Consultar sql databases describe $BaseDatos --instance $Instancia --project $Proyecto --format 'value(name)')) {
    gcloud sql databases create $BaseDatos --instance $Instancia --project $Proyecto --quiet | Out-Null
    Comprobar 'No se pudo crear la base de datos mussic_sonnar.'
}
$conexion = Consultar sql instances describe $Instancia --project $Proyecto --format 'value(connectionName)'
$usuarios = Consultar sql users list --instance $Instancia --project $Proyecto --format 'value(name)'
$hayUsuario = $usuarios -and (($usuarios -split "`n") -contains $UsuarioDb)
$haySecreto = Consultar secrets describe 'mussic-database-url' --project $Proyecto --format 'value(name)'
if (-not $hayUsuario -or -not $haySecreto) {
    # Contraseña nueva y aleatoria: solo se guarda en Secret Manager
    $clave = Aleatorio 24
    if ($hayUsuario) {
        gcloud sql users set-password $UsuarioDb --instance $Instancia --password $clave --project $Proyecto --quiet | Out-Null
    } else {
        gcloud sql users create $UsuarioDb --instance $Instancia --password $clave --project $Proyecto --quiet | Out-Null
    }
    Comprobar 'No se pudo preparar el usuario de la base de datos.'
    Guardar-Secreto 'mussic-database-url' "postgresql://${UsuarioDb}:$clave@localhost/${BaseDatos}?host=/cloudsql/$conexion"
}

Paso 'Claves en Secret Manager'
if (-not (Consultar secrets describe 'mussic-proxy-key' --project $Proyecto --format 'value(name)')) { Guardar-Secreto 'mussic-proxy-key' (Aleatorio 32) }
$secretosApi = @('DATABASE_URL=mussic-database-url:latest', 'PROXY_KEY=mussic-proxy-key:latest')
# Se copian del backend\.env de este ordenador, si están
$opcionales = [ordered]@{ LASTFM_API_KEY = 'mussic-lastfm-api-key'; SMTP_USER = 'mussic-smtp-user'; SMTP_PASSWORD = 'mussic-smtp-password' }
foreach ($clave in $opcionales.Keys) {
    $valor = Leer-Env $clave
    if ($valor) {
        Guardar-Secreto $opcionales[$clave] $valor
        $secretosApi += "$clave=$($opcionales[$clave]):latest"
        Write-Host "$clave guardada"
    } else {
        Write-Host "$clave no está en backend\.env: se despliega sin ella" -ForegroundColor DarkYellow
    }
}

Paso 'Cuenta de servicio con permisos para la base de datos y las claves'
$email = "$Cuenta@$Proyecto.iam.gserviceaccount.com"
if (-not (Consultar iam service-accounts describe $email --project $Proyecto --format 'value(email)')) {
    gcloud iam service-accounts create $Cuenta --display-name 'Mussic Sonnar en Cloud Run' --project $Proyecto --quiet | Out-Null
    Comprobar 'No se pudo crear la cuenta de servicio.'
}
foreach ($rol in 'roles/cloudsql.client', 'roles/secretmanager.secretAccessor') {
    gcloud projects add-iam-policy-binding $Proyecto --member "serviceAccount:$email" --role $rol --condition None --quiet | Out-Null
    Comprobar "No se pudo dar el permiso $rol."
}
# La cuenta que construye las imágenes con --source
gcloud projects add-iam-policy-binding $Proyecto --member "serviceAccount:$numero-compute@developer.gserviceaccount.com" --role 'roles/run.builder' --condition None --quiet | Out-Null

# Direcciones: las de Cloud Run son fijas (servicio-número.región.run.app)
$urlApi = "https://$Api-$numero.$Region.run.app"
$urlWeb = if ($Dominio) { $Dominio.TrimEnd('/') } else { "https://$Web-$numero.$RegionWeb.run.app" }
$entornoApi = "NODE_ENV=production,FRONTEND_URL=$urlWeb"
foreach ($clave in 'SMTP_HOST', 'SMTP_PORT') { $valor = Leer-Env $clave; if ($valor) { $entornoApi += ",$clave=$valor" } }

Paso "Backend ($Api): construyendo y publicando (5-10 minutos)"
gcloud run deploy $Api --source backend --project $Proyecto --region $Region --service-account $email `
    --add-cloudsql-instances $conexion --set-secrets ($secretosApi -join ',') --set-env-vars $entornoApi `
    --allow-unauthenticated --memory 512Mi --cpu 1 --min-instances 0 --max-instances 1 --timeout 300 --quiet
Comprobar "No se pudo desplegar el backend. Mira el registro con: gcloud run services logs read $Api --region $Region"

Paso "Web ($Web): construyendo y publicando (5-10 minutos)"
gcloud run deploy $Web --source frontend --project $Proyecto --region $RegionWeb --service-account $email `
    --set-secrets 'PROXY_KEY=mussic-proxy-key:latest' --set-env-vars "API_URL=$urlApi" `
    --allow-unauthenticated --memory 512Mi --cpu 1 --min-instances 0 --max-instances 2 --quiet
Comprobar "No se pudo desplegar la web. Mira el registro con: gcloud run services logs read $Web --region $RegionWeb"

Paso 'Comprobando'
try {
    $estado = Invoke-RestMethod -Uri "$urlApi/health" -TimeoutSec 60
    Write-Host "Backend: $($estado.status), base de datos: $($estado.database)"
} catch { Write-Host "El backend aún no responde en $urlApi/health. Mira el registro." -ForegroundColor DarkYellow }

Write-Host "`nListo. La web está en: $urlWeb" -ForegroundColor Green
if ($Dominio) { Write-Host 'Recuerda conectar el dominio al servicio mussic-web (ver docs/desplegar-google-cloud.md).' }
