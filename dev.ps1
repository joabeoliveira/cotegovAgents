param(
    [switch]$Stop,
    [switch]$StopDb,
    [switch]$NoBrowser,
    [switch]$NoDb,
    [int]$WebPort = 3000,
    [int]$ApiPort = 8000
)

$ErrorActionPreference = "Continue"
$RootDir = $PSScriptRoot
Set-Location $RootDir

$LocalDir = Join-Path $RootDir ".local"
$LogDir = Join-Path $LocalDir "dev-logs"
$PidFile = Join-Path $LocalDir "dev-pids.json"

function Write-Step($msg) {
    Write-Host "[Cotegov] $msg" -ForegroundColor Cyan
}

function Write-Ok($msg) {
    Write-Host "[Cotegov] $msg" -ForegroundColor Green
}

function Write-Warn($msg) {
    Write-Host "[Cotegov] $msg" -ForegroundColor Yellow
}

function Stop-ProcessTree([int]$ProcessId) {
    if ($ProcessId -le 0) { return }
    try {
        & taskkill /PID $ProcessId /T /F 2>$null | Out-Null
    } catch {}
}

function Stop-PortListener([int]$Port) {
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        foreach ($c in $conns) {
            if ($c.OwningProcess -and $c.OwningProcess -gt 0) {
                Stop-ProcessTree -ProcessId $c.OwningProcess
            }
        }
    } catch {}
}

function Stop-DevServices {
    Write-Step "Encerrando servicos locais (API :$ApiPort e Web :$WebPort)..."
    if (Test-Path $PidFile) {
        try {
            $saved = Get-Content $PidFile -Raw | ConvertFrom-Json
            if ($saved.apiPid) { Stop-ProcessTree -ProcessId ([int]$saved.apiPid) }
            if ($saved.webPid) { Stop-ProcessTree -ProcessId ([int]$saved.webPid) }
        } catch {}
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    }
    Stop-PortListener -Port $ApiPort
    Stop-PortListener -Port $WebPort
    if ($StopDb) {
        Write-Step "Parando container PostgreSQL..."
        & docker compose stop db 2>$null | Out-Null
    }
    Write-Ok "Ambiente local encerrado."
}

if ($Stop) {
    Stop-DevServices
    exit 0
}

Write-Host ""
Write-Host "==========================================" -ForegroundColor DarkCyan
Write-Host "   Cotegov Agents — Ambiente Local" -ForegroundColor White
Write-Host "==========================================" -ForegroundColor DarkCyan
Write-Host ""

# 1. Garantir .env
if (-not (Test-Path (Join-Path $RootDir ".env"))) {
    if (Test-Path (Join-Path $RootDir ".env.example")) {
        Copy-Item (Join-Path $RootDir ".env.example") (Join-Path $RootDir ".env")
        Write-Ok "Arquivo .env criado a partir de .env.example."
    }
}

# 2. Garantir dependencias Python (.venv)
$PythonExe = Join-Path $RootDir ".venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
    Write-Step "Ambiente virtual .venv nao encontrado. Criando e instalando dependencias da API..."
    & python -m venv .venv
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[Erro] Python nao encontrado no PATH. Instale Python 3.11+ e tente novamente." -ForegroundColor Red
        exit 1
    }
    & $PythonExe -m pip install -e "apps/api[dev]"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[Erro] Falha ao instalar dependencias da API." -ForegroundColor Red
        exit 1
    }
    Write-Ok "Ambiente Python pronto."
}

# 3. Garantir dependencias Node (node_modules)
if (-not (Test-Path (Join-Path $RootDir "node_modules"))) {
    Write-Step "Instalando dependencias do frontend (npm install)..."
    & npm install
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[Erro] Falha no npm install. Verifique se o Node.js esta instalado." -ForegroundColor Red
        exit 1
    }
    Write-Ok "Dependencias Node prontas."
}

# 4. PostgreSQL opcional via Docker (nao bloqueia se Docker Desktop estiver fechado)
if (-not $NoDb) {
    $dockerAvailable = $false
    try {
        & docker info 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { $dockerAvailable = $true }
    } catch {}

    if ($dockerAvailable) {
        Write-Step "Docker ativo. Subindo PostgreSQL (db) em segundo plano..."
        & docker compose up -d db 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            Write-Ok "PostgreSQL pronto em localhost:55432."
        } else {
            Write-Warn "Nao foi possivel iniciar o container db; seguindo com fallback em memoria."
        }
    } else {
        Write-Warn "Docker Desktop fechado — iniciando em modo rapido (fallback em memoria)."
    }
}

# 5. Preparar pasta de logs local (ignorada pelo Git)
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
$ApiOutLog = Join-Path $LogDir "api.log"
$ApiErrLog = Join-Path $LogDir "api.err.log"
$WebOutLog = Join-Path $LogDir "web.log"
$WebErrLog = Join-Path $LogDir "web.err.log"

# Limpar instancias antigas nas portas alvo
Stop-PortListener -Port $ApiPort
Stop-PortListener -Port $WebPort

# 6. Iniciar API FastAPI e Frontend Next.js
Write-Step "Iniciando API FastAPI em http://localhost:$ApiPort ..."
$apiProc = Start-Process -FilePath $PythonExe `
    -ArgumentList @("-m", "uvicorn", "cotegov_api.main:app", "--app-dir", "apps/api/src", "--reload", "--port", "$ApiPort") `
    -WorkingDirectory $RootDir `
    -RedirectStandardOutput $ApiOutLog `
    -RedirectStandardError $ApiErrLog `
    -WindowStyle Hidden `
    -PassThru

Write-Step "Iniciando Frontend Next.js em http://localhost:$WebPort ..."
$webProc = Start-Process -FilePath "cmd.exe" `
    -ArgumentList @("/c", "npm run dev:web -- -p $WebPort") `
    -WorkingDirectory $RootDir `
    -RedirectStandardOutput $WebOutLog `
    -RedirectStandardError $WebErrLog `
    -WindowStyle Hidden `
    -PassThru

@{
    apiPid = $apiProc.Id
    webPid = $webProc.Id
    apiPort = $ApiPort
    webPort = $WebPort
} | ConvertTo-Json | Set-Content -Path $PidFile -Encoding UTF8

function Wait-Endpoint([string]$Url, [int]$TimeoutSeconds = 30) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500) {
                return $true
            }
        } catch {}
        Start-Sleep -Milliseconds 600
    }
    return $false
}

$apiReady = Wait-Endpoint -Url "http://127.0.0.1:$ApiPort/health" -TimeoutSeconds 25
$webReady = Wait-Endpoint -Url "http://127.0.0.1:$WebPort" -TimeoutSeconds 35

Write-Host ""
if ($apiReady) {
    Write-Ok "API pronta:      http://localhost:$ApiPort/docs"
} else {
    Write-Warn "API ainda iniciando. Veja logs em .local\dev-logs\api.err.log"
}

if ($webReady) {
    Write-Ok "Aplicacao pronta: http://localhost:$WebPort"
    Write-Ok "HUB dos Bots:     http://localhost:$WebPort/bots"
    Write-Ok "Login / Perfis:   http://localhost:$WebPort/login"
} else {
    Write-Warn "Frontend ainda compilando. Veja logs em .local\dev-logs\web.err.log"
}

if (-not $NoBrowser) {
    try {
        Start-Process "http://localhost:$WebPort"
    } catch {}
}

Write-Host ""
Write-Host "Logs gravados em .local\dev-logs\" -ForegroundColor DarkGray
Write-Host "Pressione Ctrl+C nesta janela para encerrar API e Web juntos." -ForegroundColor Yellow
Write-Host ""

try {
    while (-not $apiProc.HasExited -and -not $webProc.HasExited) {
        Start-Sleep -Seconds 1
    }
    if ($apiProc.HasExited) {
        Write-Warn "Processo da API encerrou (codigo $($apiProc.ExitCode)). Confira .local\dev-logs\api.err.log"
    }
    if ($webProc.HasExited) {
        Write-Warn "Processo do Frontend encerrou (codigo $($webProc.ExitCode)). Confira .local\dev-logs\web.err.log"
    }
} finally {
    Stop-DevServices
}
