# FlowPilot AI - one-time local development setup (Windows PowerShell 5.1+ / PowerShell 7).
# Idempotent: safe to re-run. Never overwrites an existing .env.
# Usage (from repo root): powershell -ExecutionPolicy Bypass -File infrastructure/scripts/setup-dev.ps1
$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $RepoRoot

function New-Secret {
    $bytes = New-Object byte[] 48
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return [Convert]::ToBase64String($bytes).TrimEnd("=").Replace("+", "-").Replace("/", "_")
}

Write-Host "Checking prerequisites..." -ForegroundColor Cyan
foreach ($cmd in @("node", "npm")) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "$cmd not found. Install Node.js 22+." }
}
$python = if (Get-Command py -ErrorAction SilentlyContinue) { @("py", "-3.13") } else { @("python") }
& $python[0] $python[1..($python.Length - 1)] --version
if ($LASTEXITCODE -ne 0) { throw "Python 3.13 not found. Install it from python.org." }
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host "  Docker not found: install Docker Desktop to run MongoDB/Redis/Qdrant/RustFS via docker compose." -ForegroundColor Yellow
}

Write-Host "Installing Node workspaces..." -ForegroundColor Cyan
npm ci
if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }

Write-Host "Setting up Python AI service venv..." -ForegroundColor Cyan
Push-Location "services/ai-service"
try {
    if (-not (Test-Path ".venv\Scripts\python.exe")) {
        & $python[0] $python[1..($python.Length - 1)] -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw "venv creation failed" }
    }
    & ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
    & ".\.venv\Scripts\python.exe" -m pip install -r requirements-dev.txt
    if ($LASTEXITCODE -ne 0) { throw "pip install failed" }
} finally {
    Pop-Location
}

if (Test-Path ".env") {
    Write-Host ".env already exists - left untouched." -ForegroundColor Yellow
} else {
    Write-Host "Creating .env from .env.example with generated dev secrets..." -ForegroundColor Cyan
    $content = Get-Content ".env.example" -Raw
    $content = $content -replace "JWT_ACCESS_SECRET=.*", "JWT_ACCESS_SECRET=$(New-Secret)"
    $content = $content -replace "JWT_REFRESH_SECRET=.*", "JWT_REFRESH_SECRET=$(New-Secret)"
    $content = $content -replace "INTERNAL_SERVICE_TOKEN=.*", "INTERNAL_SERVICE_TOKEN=$(New-Secret)"
    [System.IO.File]::WriteAllText((Join-Path $RepoRoot ".env"), $content, (New-Object System.Text.UTF8Encoding $false))
    Write-Host "  Set LLM_API_KEY in .env before using AI features." -ForegroundColor Yellow
}

Write-Host "Setup complete. Run infrastructure/scripts/dev-check.ps1 to verify." -ForegroundColor Green
