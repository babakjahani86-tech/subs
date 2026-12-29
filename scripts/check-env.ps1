<#
.SYNOPSIS
  Preflight hardware & environment check for ASUS ROG Strix G16 (G614JU)
  Local Persian Kinetic Subtitle Pipeline.
#>

$ErrorActionPreference = "Continue"
Write-Host "=== Kinetic Persian Studio · G614JU Preflight Check ===" -ForegroundColor Cyan

function Check-Item($Name, $Ok, $Detail) {
  if ($Ok) {
    Write-Host ("[OK]   {0,-28} {1}" -f $Name, $Detail) -ForegroundColor Green
  } else {
    Write-Host ("[FAIL] {0,-28} {1}" -f $Name, $Detail) -ForegroundColor Red
  }
}

# 1. System RAM
$ramGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
Check-Item "System RAM" ($ramGb -ge 15) "$ramGb GB (Recommended: 16GB with --concurrency=2, or 32GB)"

# 2. NVIDIA GPU & VRAM
$gpuOut = & nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader 2>$null
Check-Item "NVIDIA GPU" ($LASTEXITCODE -eq 0 -and $gpuOut) ($gpuOut -join " | ")

# 3. CUDA Toolkit (target 12.8)
$nvccOut = (& nvcc --version 2>$null | Select-String "release") -join ""
Check-Item "CUDA Toolkit" ($LASTEXITCODE -eq 0 -and $nvccOut) ($nvccOut.Trim())

# 4. FFmpeg + h264_nvenc + libass
$ffEnc = (& ffmpeg -hide_banner -encoders 2>$null | Select-String "h264_nvenc") -join ""
$ffAss = (& ffmpeg -hide_banner -filters 2>$null | Select-String " subtitles ") -join ""
Check-Item "FFmpeg h264_nvenc" ($ffEnc -ne "") "NVIDIA 8th-gen NVENC hardware encoder"
Check-Item "FFmpeg libass (subtitles)" ($ffAss -ne "") "HarfBuzz RTL Persian subtitle burning"

# 5. Python & asr-engine venv (enforces CUDA torch + core ASR; hazm is optional)
$venvPy = Join-Path $PSScriptRoot "..\asr-engine\.venv\Scripts\python.exe"
if (Test-Path $venvPy) {
  $pyCheck = & $venvPy -c "import importlib.util, sys, torch, faster_whisper, whisperx; hazm = importlib.util.find_spec('hazm') is not None; ok = torch.cuda.is_available(); print(f'torch={torch.__version__} CUDA={ok} hazm={hazm}'); sys.exit(0 if ok else 2)" 2>$null
  Check-Item "asr-engine (.venv + CUDA)" ($LASTEXITCODE -eq 0) (($pyCheck -join " ") + $(if ($LASTEXITCODE -eq 2) { " [CPU-only torch detected!]" } else { "" }))
} else {
  Check-Item "asr-engine (.venv + CUDA)" $false "Not initialized. Run .\scripts\setup-g614ju.ps1"
}

# 6. Node.js & motion-studio Remotion
$nodeVer = & node --version 2>$null
Check-Item "Node.js" ($LASTEXITCODE -eq 0) "$nodeVer"
$remotionBin = Join-Path $PSScriptRoot "..\motion-studio\node_modules\.bin\remotion.cmd"
Check-Item "motion-studio (Remotion)" (Test-Path $remotionBin) "Isolated Remotion studio dependencies"

# 7. Custom Agent Skills (root .claude/skills/)
$skillsOk = (Test-Path (Join-Path $PSScriptRoot "..\.claude\skills\persian-rtl-captions\SKILL.md"))
Check-Item ".claude/skills" $skillsOk "persian-rtl-captions, vram-6gb-orchestrator, g614ju-render-profile"
