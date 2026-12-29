<#
.SYNOPSIS
  One-step local setup for ASUS ROG Strix G16 (G614JU · RTX 4050 6GB · 16GB RAM).
  Creates isolated Python 3.11 (uv + CUDA 12.8 with mandatory GPU verification)
  and Remotion (pnpm) environments.
#>

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")

Write-Host "1/4 Setting up isolated Python 3.11 ASR engine (CUDA 12.8)..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "asr-engine")
uv venv --python 3.11
$VenvPy = Join-Path (Get-Location) ".venv\Scripts\python.exe"

# Install PyTorch CUDA 12.8 first, then install requirements WITH --extra-index-url cu128
# so uv never silently overwrites CUDA torch with a CPU wheel from PyPI.
uv pip install --python $VenvPy torch torchaudio --index-url https://download.pytorch.org/whl/cu128
uv pip install --python $VenvPy -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match

# Best-effort optional Hazm install (built-in Regex/ZWNJ fallback works 100% if C++ tools are absent)
Write-Host "    Attempting optional hazm install (non-fatal if Windows C++ build tools are missing)..." -ForegroundColor DarkCyan
try {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  uv pip install --python $VenvPy hazm --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
  if ($LASTEXITCODE -ne 0) {
    Write-Host "    [WARN] Optional hazm skipped; built-in Persian Regex/ZWNJ normalizer will be used." -ForegroundColor Yellow
  }
  $ErrorActionPreference = $prevPref
} catch {
  Write-Host "    [WARN] Optional hazm skipped; built-in Persian Regex/ZWNJ normalizer will be used." -ForegroundColor Yellow
}

# Mandatory PyTorch CUDA verification gate
Write-Host "    Verifying PyTorch CUDA GPU availability..." -ForegroundColor Cyan
& $VenvPy -c "import torch, sys; ok = torch.cuda.is_available(); print(f'PyTorch {torch.__version__} | CUDA available: {ok}' + (f' ({torch.cuda.get_device_name(0)})' if ok else '')); sys.exit(0 if ok else 1)"
if ($LASTEXITCODE -ne 0) {
  Pop-Location
  throw "PyTorch CUDA check failed! A CPU-only wheel may have been installed or NVIDIA drivers/CUDA 12.8 are missing."
}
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
