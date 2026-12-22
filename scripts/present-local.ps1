# One-command live presentation launcher for Polymer & Controlled-Release Formulation Co-Pilot.
# Pairs the deployed GitHub Pages UI (https://abinr6.github.io/polymer-copilot/)
# with the local FastAPI (SciPy + scikit-learn) engine bound strictly to 127.0.0.1:8000.

$ErrorActionPreference = 'Stop'

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendUrl = "https://abinr6.github.io/polymer-copilot/"
$HealthUrl = "http://127.0.0.1:8000/health"

$startedChildProc = $null
$reusedExisting = $false

# 1. Check whether port 8000 is already listening and whether it is our healthy backend.
$existingListeners = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($existingListeners) {
    $holderPid = ($existingListeners | Select-Object -First 1).OwningProcess
    try {
        $health = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2
        if ($health.status -eq "ok" -and $health.service -eq "polymer-copilot-backend") {
            Write-Host "Reusing already-running Polymer Co-Pilot backend on http://127.0.0.1:8000 (PID $holderPid)." -ForegroundColor Green
            $reusedExisting = $true
        } else {
            Write-Host "ERROR: Port 8000 is occupied by another service (PID $holderPid). Stop it or free port 8000 before presenting." -ForegroundColor Red
            exit 1
        }
    } catch {
        Write-Host "ERROR: Port 8000 is already in use by PID $holderPid and did not respond as Polymer Co-Pilot." -ForegroundColor Red
        exit 1
    }
}

# 2. Configure loopback-friendly session environment (never leaked globally or to disk).
if ($env:POLYMER_COPILOT_API_KEY) {
    Write-Host "NOTE: Clearing leftover POLYMER_COPILOT_API_KEY in this presentation session so loopback UI connects without a token." -ForegroundColor Yellow
    Write-Host "      If you intentionally require API key auth, restart with X-API-Key configured in the UI popover." -ForegroundColor DarkGray
    Remove-Item Env:POLYMER_COPILOT_API_KEY -ErrorAction SilentlyContinue
}
$env:ALLOWED_ORIGINS = "https://abinr6.github.io,http://localhost:5173,http://127.0.0.1:5173,http://127.0.0.1:4173"

function Open-PresentationBrowser {
    param([string]$Url)
    $edgePaths = @(
        "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
    )
    $edgeExe = $edgePaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($edgeExe) {
        Start-Process -FilePath $edgeExe -ArgumentList $Url | Out-Null
    } else {
        Start-Process $Url | Out-Null
    }
}

try {
    # 3. Launch Uvicorn bound strictly to 127.0.0.1:8000 (no --reload overhead during presentation).
    if (-not $reusedExisting) {
        Write-Host "Starting Polymer Co-Pilot FastAPI engine on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
        $startedChildProc = Start-Process `
            -FilePath "uv" `
            -ArgumentList "run", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
            -WorkingDirectory $BackendDir `
            -NoNewWindow `
            -PassThru

        # 4. Poll /health up to 15 seconds until 200 OK.
        $ready = $false
        $deadline = (Get-Date).AddSeconds(15)
        while ((Get-Date) -lt $deadline) {
            if ($startedChildProc.HasExited) {
                throw "Backend process exited unexpectedly with code $($startedChildProc.ExitCode)."
            }
            try {
                $resp = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2
                if ($resp.status -eq "ok") {
                    $ready = $true
                    break
                }
            } catch {
                Start-Sleep -Milliseconds 350
            }
        }
        if (-not $ready) {
            throw "Timed out waiting 15s for http://127.0.0.1:8000/health."
        }
    }

    # Open the deployed GitHub Pages frontend in Edge (or default browser).
    Open-PresentationBrowser -Url $FrontendUrl

    # 5. Print crisp presenter status banner.
    Write-Host ""
    Write-Host "========================================================================" -ForegroundColor Cyan
    Write-Host "  POLYMER & CONTROLLED-RELEASE FORMULATION CO-PILOT — PRESENTATION READY" -ForegroundColor Cyan
    Write-Host "========================================================================" -ForegroundColor Cyan
    Write-Host "  Live Frontend : $FrontendUrl" -ForegroundColor White
    Write-Host "  Local Backend : http://127.0.0.1:8000 (loopback only)" -ForegroundColor Green
    Write-Host "  Status Pill   : Confirm green 'Local Engine Connected' in top-right." -ForegroundColor White
    Write-Host "                  If Chromium asks to allow local network access, click Allow." -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  Venue Fallback (if strict browser blocks https -> 127.0.0.1):" -ForegroundColor DarkGray
    Write-Host "    cd C:\Dev\polymer-copilot\frontend; npm run preview -- --host 127.0.0.1 --port 4173" -ForegroundColor DarkGray
    Write-Host "    Then open: http://127.0.0.1:4173/polymer-copilot/" -ForegroundColor DarkGray
    Write-Host "------------------------------------------------------------------------" -ForegroundColor DarkGray
    if ($reusedExisting) {
        Write-Host "  Press Enter to exit this window (existing backend was left running)." -ForegroundColor Gray
    } else {
        Write-Host "  Press Enter (or Ctrl+C) to shut down the local backend cleanly." -ForegroundColor Gray
    }
    Write-Host "========================================================================" -ForegroundColor Cyan

    # Wait for presenter to finish (Enter or Ctrl+C triggers finally cleanup).
    [void](Read-Host)
} finally {
    # 6. Cleanly terminate only the child Uvicorn process tree launched by this script.
    if ($startedChildProc -and -not $startedChildProc.HasExited) {
        Write-Host "`nShutting down local FastAPI engine (PID $($startedChildProc.Id))..." -ForegroundColor Yellow
        & taskkill /PID $startedChildProc.Id /T /F | Out-Null
        Write-Host "Port 8000 released cleanly." -ForegroundColor Green
    }
}
