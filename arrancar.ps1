# Arranca Mussic Sonnar en local y abre la web en el navegador.
# Uso: doble clic en arrancar.bat (o: powershell -ExecutionPolicy Bypass -File arrancar.ps1)
# Para pararlo: Ctrl+C en esta ventana.

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot
$Host.UI.RawUI.WindowTitle = 'Mussic Sonnar'
$url = 'http://localhost:3000'

function Paso($texto) { Write-Host "`n> $texto" -ForegroundColor Magenta }
function Fallo($texto) {
    Write-Host "`nERROR: $texto" -ForegroundColor Red
    Read-Host 'Pulsa Enter para cerrar'
    exit 1
}
function Responde($u) {
    try { Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2 | Out-Null; return $true } catch { return $false }
}

Write-Host 'Mussic Sonnar' -ForegroundColor Magenta

# 0. Si ya está en marcha, solo abrir el navegador
if (Responde $url) {
    Write-Host 'La web ya estaba en marcha. Abriendo el navegador...'
    Start-Process $url
    exit 0
}

# 1. Node.js
Paso 'Comprobando Node.js'
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fallo 'No se encuentra Node.js. Instálalo desde https://nodejs.org' }

# 2. PostgreSQL
Paso 'Comprobando PostgreSQL'
$pg = Get-Service -Name 'postgresql*' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pg) { Fallo 'No se encuentra el servicio de PostgreSQL.' }
if ($pg.Status -ne 'Running') {
    Write-Host "El servicio $($pg.Name) está parado. Intentando arrancarlo..."
    try { Start-Service -Name $pg.Name } catch {
        Fallo "No se pudo arrancar $($pg.Name). Abre 'Servicios' de Windows como administrador y arráncalo, o ejecuta este script como administrador."
    }
}
Write-Host "$($pg.Name): en marcha"

# 3. Archivos .env
Paso 'Comprobando variables de entorno'
if (-not (Test-Path 'backend\.env')) { Fallo 'Falta backend\.env. Cópialo de backend\.env.example y rellena DATABASE_URL (ver README.md).' }
if (-not (Test-Path 'frontend\.env.local')) {
    Copy-Item 'frontend\.env.example' 'frontend\.env.local'
    Write-Host 'Creado frontend\.env.local a partir de la plantilla'
}

# 4. Dependencias (solo la primera vez o si faltan)
if (-not (Test-Path 'node_modules') -or -not (Test-Path 'frontend\node_modules') -or -not (Test-Path 'backend\node_modules')) {
    Paso 'Instalando dependencias (solo la primera vez, tarda un poco)'
    npm install
    if ($LASTEXITCODE -ne 0) { Fallo 'npm install ha fallado.' }
}

# 5. Migraciones pendientes de la base de datos
Paso 'Aplicando migraciones de la base de datos'
Push-Location backend
npx prisma migrate deploy
$codigo = $LASTEXITCODE
Pop-Location
if ($codigo -ne 0) { Fallo 'No se pudieron aplicar las migraciones. ¿Está bien DATABASE_URL en backend\.env?' }

# 6. Abrir el navegador cuando la web responda (en segundo plano)
Start-Job -ArgumentList $url -ScriptBlock {
    param($u)
    for ($i = 0; $i -lt 120; $i++) {
        try { Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process $u; return } catch { Start-Sleep -Seconds 1 }
    }
} | Out-Null

# 7. Arrancar frontend y backend (se queda aquí hasta Ctrl+C)
Paso "Arrancando frontend ($url) y backend (http://localhost:4000)"
Write-Host 'El navegador se abrirá solo en cuanto la web esté lista. Para parar: Ctrl+C' -ForegroundColor DarkGray
npm run dev
