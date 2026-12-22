# Optional helper to expose the local FastAPI backend over a temporary Cloudflare Quick Tunnel.
# Do NOT run this unless you explicitly want remote/GitHub Pages access to your local engine.
$ErrorActionPreference = 'Stop'

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
    Write-Host "cloudflared is not installed." -ForegroundColor Yellow
    Write-Host "Install via Winget: winget install --id Cloudflare.cloudflared -e" -ForegroundColor Cyan
    exit 1
}

if (-not $env:POLYMER_COPILOT_API_KEY) {
    Write-Host "WARNING: POLYMER_COPILOT_API_KEY is not set!" -ForegroundColor Red
    Write-Host "Before exposing your local engine remotely, set an API key in this shell:" -ForegroundColor Yellow
    Write-Host '  $env:POLYMER_COPILOT_API_KEY = "your-strong-random-token"' -ForegroundColor Cyan
    Write-Host "And paste the same token into the Polymer Co-Pilot Backend Settings popover." -ForegroundColor Yellow
    exit 1
}

Write-Host "Launching Cloudflare Quick Tunnel -> http://127.0.0.1:8000 ..." -ForegroundColor Cyan
Write-Host "Copy the generated https://*.trycloudflare.com URL into Backend Settings in the web app." -ForegroundColor DarkGray
cloudflared tunnel --url http://127.0.0.1:8000
