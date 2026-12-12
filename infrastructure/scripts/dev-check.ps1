$ErrorActionPreference = "Stop"

Write-Host "Running JS/TS checks..." -ForegroundColor Cyan
npm run typecheck
npm run lint
npm run format:check
npm test

Write-Host "Running Python AI service checks..." -ForegroundColor Cyan
Push-Location "services/ai-service"
& ".\.venv\Scripts\ruff.exe" check .
& ".\.venv\Scripts\pytest.exe"
Pop-Location

Write-Host "All checks passed!" -ForegroundColor Green
