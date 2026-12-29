<#
.SYNOPSIS
  One-step local setup for ASUS ROG Strix G16 (G614JU · RTX 4050 6GB · 16GB RAM).
  Creates isolated Python (uv + CUDA 12.8) and Remotion (pnpm) environments.
#>

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")

Write-Host "1/4 Setting up isolated Python ASR engine (CUDA 12.8)..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "asr-engine")
uv venv --python 3.12
$VenvPy = Join-Path (Get-Location) ".venv\Scripts\python.exe"
uv pip install --python $VenvPy torch torchaudio --index-url https://download.pytorch.org/whl/cu128
uv pip install --python $VenvPy -r requirements.txt
Pop-Location

Write-Host "2/4 Setting up isolated Remotion motion-studio..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "motion-studio")
pnpm install
Pop-Location

Write-Host "3/4 Installing root Studio Web UI & local Express bridge..." -ForegroundColor Cyan
Push-Location $Root
npm install
Pop-Location

Write-Host "4/4 Running G614JU Preflight Check..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "check-env.ps1")

Write-Host "`nSetup complete! Start the local studio with: npm run dev" -ForegroundColor Green
