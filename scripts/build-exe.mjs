#!/usr/bin/env node
/**
 * Builds the production Windows desktop installer (`dist-installer/KineticStudio-Setup.exe`):
 * 1. Verifies local offline Persian fonts exist in `public/fonts` and `motion-studio/public/fonts`
 * 2. Builds Vite production frontend (`dist/`)
 * 3. Compiles Production Express backend (`dist-server/server.mjs`) via esbuild
 * 4. Runs `electron-builder` inside `desktop/` to package `KineticStudio.exe` + NSIS Setup + `uninstall.exe`
 *
 * Strictly uses `execFileSync` with `shell: false` (zero shell injection).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DESKTOP_DIR = path.join(REPO_ROOT, 'desktop');

function assertOfflineFonts() {
  const required = [
    path.join(REPO_ROOT, 'public', 'fonts', 'Vazirmatn-Regular.woff2'),
    path.join(REPO_ROOT, 'public', 'fonts', 'Vazirmatn-Medium.woff2'),
    path.join(REPO_ROOT, 'public', 'fonts', 'Vazirmatn-Bold.woff2'),
    path.join(REPO_ROOT, 'public', 'fonts', 'Lalezar-Regular.woff2'),
    path.join(REPO_ROOT, 'motion-studio', 'public', 'fonts', 'Vazirmatn-Bold.woff2'),
  ];
  const missing = required.filter((p) => !fs.existsSync(p));
  if (missing.length > 0) {
    throw new Error(`Missing local offline font assets:\n${missing.join('\n')}`);
  }
  console.log('[build:exe] Local offline .woff2 Persian fonts verified.');
}

function runNodeCli(scriptPath, args, cwd) {
  execFileSync(process.execPath, [scriptPath, ...args], {
    cwd,
    stdio: 'inherit',
    shell: false,
  });
}

function assertNode22OrNewer() {
  const major = Number.parseInt(process.versions.node.split('.')[0] || '0', 10);
  if (major < 22) {
    throw new Error(`Node.js 22+ LTS is required (detected v${process.versions.node}).`);
  }
}

function main() {
  const skipElectronPack = process.argv.includes('--prepare-only');
  assertNode22OrNewer();
  assertOfflineFonts();

  // 1. Build frontend production bundle (dist/)
  const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) {
    throw new Error('Vite is not installed. Run pnpm install in repo root first.');
  }
  console.log('[build:exe] 1/3 Building production Vite frontend -> dist/ ...');
  runNodeCli(viteBin, ['build'], REPO_ROOT);

  // 2. Compile self-contained production Express backend (dist-server/server.mjs)
  //    Bundles express, zod, dotenv, and @google/genai directly so packaged KineticStudio.exe
  //    never needs root node_modules at runtime (only dev-only `vite` stays external).
  const esbuildBin = path.join(REPO_ROOT, 'node_modules', 'esbuild', 'bin', 'esbuild');
  const distServerDir = path.join(REPO_ROOT, 'dist-server');
  fs.mkdirSync(distServerDir, { recursive: true });
  console.log('[build:exe] 2/3 Compiling standalone production server -> dist-server/server.mjs ...');
  runNodeCli(
    esbuildBin,
    [
      'server.ts',
      '--bundle',
      '--platform=node',
      '--format=esm',
      '--target=node22',
      '--external:vite',
      "--banner:js=import { createRequire as __kineticCreateRequire } from 'node:module'; const require = __kineticCreateRequire(import.meta.url);",
      '--outfile=dist-server/server.mjs',
    ],
    REPO_ROOT
  );

  // Guard against NSIS 2GB limit & verify Electron Fuses hook is enabled
  const builderCfg = JSON.parse(
    fs.readFileSync(path.join(DESKTOP_DIR, 'electron-builder.json'), 'utf8')
  );
  if (builderCfg.afterPack !== './after-pack-fuses.mjs' || builderCfg.asar !== true) {
    throw new Error('Electron Fuses afterPack hook and asar packaging must be enabled in electron-builder.json.');
  }
  const resourceSources = (builderCfg.extraResources || []).map((r) => String(r.from || ''));
  for (const forbidden of ['runtime', 'input', 'output', '.venv', 'user-fonts']) {
    if (resourceSources.some((s) => s.includes(forbidden))) {
      throw new Error(`Forbidden heavy/user directory "${forbidden}" found in electron-builder extraResources!`);
    }
  }
  console.log('[build:exe] NSIS payload hygiene & Electron Fuses configuration verified.');

  if (skipElectronPack) {
    console.log('[build:exe] --prepare-only complete (dist/ + dist-server/server.mjs ready).');
    return;
  }

  // 3. Package Electron app + NSIS Windows installer (dist-installer/KineticStudio-Setup.exe)
  const builderCli = path.join(
    DESKTOP_DIR,
    'node_modules',
    'electron-builder',
    'cli.js'
  );
  if (!fs.existsSync(builderCli)) {
    console.log('[build:exe] Installing desktop Electron packaging dependencies in desktop/ ...');
    const pnpmCmd = process.platform === 'win32' ? 'pnpm.exe' : 'pnpm';
    const npmCliJs = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    try {
      execFileSync(pnpmCmd, ['install'], {
        cwd: DESKTOP_DIR,
        stdio: 'inherit',
        shell: false,
      });
    } catch {
      if (fs.existsSync(npmCliJs)) {
        runNodeCli(npmCliJs, ['install', '--no-audit', '--no-fund'], DESKTOP_DIR);
      } else {
        execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], {
          cwd: DESKTOP_DIR,
          stdio: 'inherit',
          shell: false,
        });
      }
    }
  }

  console.log('[build:exe] 3/3 Packaging Windows NSIS installer -> dist-installer/KineticStudio-Setup.exe ...');
  runNodeCli(
    builderCli,
    ['--win', 'nsis', '--x64', '--config', 'electron-builder.json'],
    DESKTOP_DIR
  );

  const expectedExe = path.join(REPO_ROOT, 'dist-installer', 'KineticStudio-Setup.exe');
  if (fs.existsSync(expectedExe)) {
    console.log(`[build:exe] Installer ready -> ${expectedExe}`);
  }
}

try {
  main();
} catch (err) {
  console.error('[build:exe] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
}
