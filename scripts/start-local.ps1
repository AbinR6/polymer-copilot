# Start the Polymer & Controlled-Release Formulation Co-Pilot local FastAPI engine
$ErrorActionPreference = 'Stop'
$BackendDir = Resolve-Path (Join-Path $PSScriptRoot "..\backend")

Write-Host "Starting Polymer Co-Pilot FastAPI engine on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Write-Host "Allowed CORS origins default to localhost:5173 and https://abinr6.github.io" -ForegroundColor DarkGray

Push-Location $BackendDir
try {
    uv run uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
} finally {
    Pop-Location
}
