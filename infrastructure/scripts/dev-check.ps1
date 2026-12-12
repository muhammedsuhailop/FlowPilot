# FlowPilot AI - run every pre-commit check (mirrors .github/workflows/ci.yml).
# Usage (from repo root): powershell -ExecutionPolicy Bypass -File infrastructure/scripts/dev-check.ps1
$ErrorActionPreference = "Stop"
Set-Location (Resolve-Path (Join-Path $PSScriptRoot "..\.."))

# Native commands do not throw on non-zero exit codes in PowerShell 5.1, so check explicitly.
function Invoke-Check([string]$Name, [scriptblock]$Command) {
    Write-Host "> $Name" -ForegroundColor DarkGray
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "Check failed: $Name (exit $LASTEXITCODE)" }
}

Write-Host "Running JS/TS checks..." -ForegroundColor Cyan
Invoke-Check "typecheck" { npm run typecheck }
Invoke-Check "lint" { npm run lint }
Invoke-Check "format:check" { npm run format:check }
Invoke-Check "test" { npm test }
Invoke-Check "build" { npm run build }

Write-Host "Running Python AI service checks..." -ForegroundColor Cyan
Push-Location "services/ai-service"
try {
    if (-not (Test-Path ".venv\Scripts\python.exe")) {
        throw "services/ai-service/.venv missing. Run infrastructure/scripts/setup-dev.ps1 first."
    }
    Invoke-Check "ruff" { & ".\.venv\Scripts\python.exe" -m ruff check . }
    Invoke-Check "pytest" { & ".\.venv\Scripts\python.exe" -m pytest }
} finally {
    Pop-Location
}

Write-Host "All checks passed!" -ForegroundColor Green
