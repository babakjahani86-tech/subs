#Requires -Version 5.1
<#
.SYNOPSIS
  Kinetic Studio — 1-Command Express Installer & Builder for Windows 11 (RTX 4050 / G614JU).
.DESCRIPTION
  Checks and installs missing prerequisites (Node.js 22 LTS and NSIS) strictly via official
  Microsoft winget packages, installs project dependencies, builds the hardened
  `dist-installer\KineticStudio-Setup.exe` (with Electron Fuses + non-Admin %LOCALAPPDATA% install),
  verifies the 12-stage Self-Audit (`npm run audit:all` == 0 FAIL), and optionally runs the installer.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\quick-install.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\quick-install.ps1 -SilentInstall -Profile express
#>
[CmdletBinding()]
param(
  [ValidateSet('express', 'full')]
  [string]$Profile = 'express',

  [switch]$SilentInstall,

  [switch]$SkipBuildExe
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')

function Write-Step([string]$Message) {
  Write-Host "`n[quick-install] $Message" -ForegroundColor Magenta
}

function Test-Node22Ready {
  $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $nodeCmd) { return $false }
  $verRaw = (& node -v).Trim()
  if ($verRaw -match '^v(\d+)\.') {
    return ([int]$Matches[1] -ge 22)
  }
  return $false
}

function Ensure-WingetPackage([string]$PackageId, [string]$DisplayName) {
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if (-not $winget) {
    throw "$DisplayName is missing and Microsoft winget was not found. Please install $DisplayName manually."
  }
  Write-Step "Installing $DisplayName via official Microsoft winget ($PackageId)..."
  & winget install --id $PackageId --exact --source winget --accept-package-agreements --accept-source-agreements --silent
  if ($LASTEXITCODE -ne 0) {
    throw "winget failed to install $DisplayName (exit code $LASTEXITCODE)."
  }
  # Refresh PATH in current PowerShell session
  $machinePath = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
  $userPath = [System.Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machinePath;$userPath"
}

Push-Location $RepoRoot
try {
  Write-Step "Checking Windows 11 prerequisites (Node.js 22+ LTS & NSIS)..."

  if (-not (Test-Node22Ready)) {
    Ensure-WingetPackage -PackageId 'OpenJS.NodeJS.LTS' -DisplayName 'Node.js 22 LTS'
    if (-not (Test-Node22Ready)) {
      throw "Node.js 22+ LTS was installed but is not yet active in PATH. Restart PowerShell and re-run quick-install.ps1."
    }
  } else {
    Write-Host "  Node.js ready: $(& node -v)" -ForegroundColor Green
  }

  if (-not $SkipBuildExe) {
    $nsisCmd = Get-Command makensis -ErrorAction SilentlyContinue
    if (-not $nsisCmd) {
      Ensure-WingetPackage -PackageId 'NSIS.NSIS' -DisplayName 'NSIS Installer Compiler'
    } else {
      Write-Host "  NSIS ready: $($nsisCmd.Source)" -ForegroundColor Green
    }
  }

  Write-Step "Installing project dependencies..."
  if (Test-Path (Join-Path $RepoRoot 'package-lock.json')) {
    & npm ci
  } else {
    & npm install --no-audit --no-fund
  }
  if ($LASTEXITCODE -ne 0) { throw "Root npm install failed." }

  if (-not $SkipBuildExe) {
    if (Test-Path (Join-Path $RepoRoot 'desktop\package-lock.json')) {
      & npm ci --prefix desktop
    } else {
      & npm install --prefix desktop --no-audit --no-fund
    }
    if ($LASTEXITCODE -ne 0) { throw "Desktop npm install failed." }
  }

  Write-Step "Running 12-stage Self-Audit Gate (npm run audit:all)..."
  & npm run audit:all
  if ($LASTEXITCODE -ne 0) {
    throw "Self-Audit reported a FAIL. Inspect reports\diagnostic-report.md before building."
  }

  if (-not $SkipBuildExe) {
    Write-Step "Building hardened Windows installer (dist-installer\KineticStudio-Setup.exe)..."
    & npm run build:exe
    if ($LASTEXITCODE -ne 0) { throw "npm run build:exe failed." }

    $exePath = Join-Path $RepoRoot 'dist-installer\KineticStudio-Setup.exe'
    if (Test-Path $exePath) {
      $sha = (Get-FileHash -Path $exePath -Algorithm SHA256).Hash.ToLowerInvariant()
      "$sha  KineticStudio-Setup.exe" | Set-Content -Path "$exePath.sha256" -Encoding Ascii
      Write-Host "  Installer ready: $exePath" -ForegroundColor Green
      Write-Host "  SHA-256: $sha" -ForegroundColor Cyan

      if ($SilentInstall) {
        Write-Step "Running silent per-user installation (%LOCALAPPDATA%\KineticStudio)..."
        & $exePath /S
        if ($LASTEXITCODE -ne 0) { throw "Silent installer exited with code $LASTEXITCODE." }
      }
    }
  }

  Write-Step "Provisioning local runtime ($Profile profile, parallel downloads + Smart Skip)..."
  & node desktop\provisioner.mjs --profile $Profile --audit
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Runtime provisioning exited with code $LASTEXITCODE. You can also finish provisioning inside the app's Setup Wizard."
  }

  Write-Host "`n[quick-install] Kinetic Studio Windows 11 express setup complete!" -ForegroundColor Green
} finally {
  Pop-Location
}
