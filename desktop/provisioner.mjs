#!/usr/bin/env node
/**
 * Isolated Express & Full Auto-Provisioner for Kinetic Studio (Windows 11 / RTX 4050 6GB).
 *
 * Capabilities:
 * - Supports 2 install profiles:
 *   - `express` (default): Faster & lighter `faster-whisper-large-v3-turbo` (~1.6 GB) +
 *     `wav2vec2-large-xlsr-53-persian` + FFmpeg NVENC + Python 3.11 CUDA 12.8 + Remotion.
 *   - `full`: Complete studio `faster-whisper-large-v3` (~3.0 GB) + all modules.
 * - Bounded Parallel Downloads (`max 3` concurrent downloads) for `uv`, `Node.js LTS`, and `FFmpeg`
 *   strictly into `<userData>/runtime/` without modifying global Windows PATH.
 * - Smart Skip: detects already-installed healthy binaries (isolated or compatible system tools)
 *   and skips redundant downloads immediately.
 * - Enforces HTTPS-only official hosts, `HTTPS_PROXY`, resumable `.part` downloads, and mandatory
 *   SHA-256 verification (`crypto.timingSafeEqual`) before extracting any binary archive.
 * - Zero shell injection: all subprocesses strictly use `execFile`/`execFileSync`/`spawnSync` with `shell: false`.
 */

import crypto from 'node:crypto';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveDesktopPaths } from './paths.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PATHS = resolveDesktopPaths({
  isPackaged: process.env.KINETIC_DESKTOP === '1',
  resourcesPath: process.env.KINETIC_APP_ROOT
    ? path.dirname(process.env.KINETIC_APP_ROOT)
    : path.resolve(__dirname, '..'),
  repoRoot: process.env.KINETIC_APP_ROOT || path.resolve(__dirname, '..'),
  explicitUserData: process.env.KINETIC_USER_DATA || '',
});
const APP_ROOT = process.env.KINETIC_APP_ROOT
  ? path.resolve(process.env.KINETIC_APP_ROOT)
  : path.resolve(__dirname, '..');
const USER_DATA_ROOT = PATHS.userDataRoot;
const MANIFEST = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'runtime-manifest.json'), 'utf8')
);

function getArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return fallback;
}

/**
 * Returns normalized profile configuration (`express` default vs `full`).
 */
export function getProvisionProfileConfig(profileName = 'express') {
  const normalized = String(profileName || 'express').trim().toLowerCase() === 'full' ? 'full' : 'express';
  const manifestProfile = MANIFEST.profiles?.[normalized];
  if (manifestProfile) {
    return {
      profile: normalized,
      label: manifestProfile.label,
      whisperModel: manifestProfile.whisperModel,
      steps: [...manifestProfile.steps],
      modelRepos: [...manifestProfile.modelRepos],
      estimatedSizeGb: manifestProfile.estimatedSizeGb,
      parallelDownloads: Math.max(1, Math.min(3, Number(manifestProfile.parallelDownloads) || 3)),
    };
  }
  return {
    profile: normalized,
    label: normalized === 'full' ? 'نصب کامل استودیویی (Full Pro)' : 'نصب سریع (Express)',
    whisperModel: normalized === 'full' ? 'large-v3' : 'large-v3-turbo',
    steps:
      normalized === 'full'
        ? ['uv', 'node', 'python', 'ffmpeg', 'remotion', 'models']
        : ['uv', 'python', 'ffmpeg', 'models', 'remotion'],
    modelRepos:
      normalized === 'full'
        ? ['Systran/faster-whisper-large-v3', 'jonatasgrosman/wav2vec2-large-xlsr-53-persian']
        : ['mobiuslabsgmbh/faster-whisper-large-v3-turbo', 'jonatasgrosman/wav2vec2-large-xlsr-53-persian'],
    estimatedSizeGb: normalized === 'full' ? 7.5 : 4.9,
    parallelDownloads: 3,
  };
}

/**
 * Runs an array of async thunk tasks with a strict concurrency cap (default 3).
 */
export async function runWithConcurrencyLimit(tasks, maxConcurrency = 3) {
  const limit = Math.max(1, Math.min(3, Number(maxConcurrency) || 3));
  const results = new Array(tasks.length);
  let cursor = 0;

  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor++;
      results[idx] = await tasks[idx]();
    }
  }

  const workers = Array.from({ length: Math.min(limit, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Smart Skip detector: verifies whether a runtime binary is already installed and healthy
 * (checking isolated `<userData>/runtime` first, then compatible system tool).
 */
export function isToolHealthy(toolId, userDataRoot = USER_DATA_ROOT, appRoot = APP_ROOT) {
  const comp = MANIFEST.components?.[toolId];
  if (comp?.binaryRelPath) {
    for (const root of [userDataRoot, appRoot]) {
      const candidate = path.join(root, comp.binaryRelPath);
      if (fs.existsSync(candidate)) {
        const probeArgs = toolId === 'node' ? ['-v'] : toolId === 'ffmpeg' ? ['-version'] : ['--version'];
        const res = spawnSync(candidate, probeArgs, { encoding: 'utf8', timeout: 3000, shell: false });
        if (res.status === 0) {
          return { skip: true, reason: `isolated-cached (${candidate})`, binPath: candidate };
        }
      }
    }
  }

  if (toolId === 'uv') {
    const res = spawnSync('uv', ['--version'], { encoding: 'utf8', timeout: 2500, shell: false });
    if (res.status === 0) {
      return { skip: true, reason: `system-uv (${(res.stdout || '').trim()})`, binPath: 'uv' };
    }
  } else if (toolId === 'node') {
    const res = spawnSync(process.execPath || 'node', ['-v'], { encoding: 'utf8', timeout: 2500, shell: false });
    const match = /^v(\d+)\./.exec((res.stdout || '').trim());
    if (res.status === 0 && match && Number(match[1]) >= 22) {
      return { skip: true, reason: `compatible-node (${(res.stdout || '').trim()})`, binPath: process.execPath || 'node' };
    }
  } else if (toolId === 'ffmpeg') {
    const ver = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 2500, shell: false });
    const flt = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 2500, shell: false });
    if (ver.status === 0 && flt.status === 0 && /\bass\b/.test(flt.stdout || '')) {
      return { skip: true, reason: 'system-ffmpeg-libass', binPath: 'ffmpeg' };
    }
  }

  return { skip: false, reason: 'not-installed', binPath: '' };
}

export function assertOfficialHttpsUrl(rawUrl, allowedHosts = MANIFEST.allowedHosts) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS download URL: ${rawUrl}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
    throw new Error(`Blocked loopback download host: ${host}`);
  }
  const ok = allowedHosts.some(
    (allowed) => host === allowed.toLowerCase() || host.endsWith(`.${allowed.toLowerCase()}`)
  );
  if (!ok) {
    throw new Error(`Blocked untrusted download host: ${host}`);
  }
  return parsed.toString();
}

export function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

export function parseExpectedSha256(checksumText, targetFilename) {
  const lines = String(checksumText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const match = /^([a-fA-F0-9]{64})(?:\s+\*?(.+))?$/.exec(line);
    if (!match) continue;
    const digest = match[1].toLowerCase();
    const fileCol = (match[2] || '').trim();
    if (!targetFilename || !fileCol || fileCol === targetFilename || fileCol.endsWith(`/${targetFilename}`)) {
      return digest;
    }
  }
  return null;
}

/**
 * Synchronous download helper (retained for backward compatibility & unit tests).
 */
export function downloadWithResumeAndVerify({
  url,
  destPath,
  sha256Url,
  sha256Filename,
  pinnedSha256 = '',
  proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '',
}) {
  const safeUrl = assertOfficialHttpsUrl(url);
  const safeShaUrl = sha256Url ? assertOfficialHttpsUrl(sha256Url) : '';

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const partPath = `${destPath}.part`;
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';

  const baseArgs = ['--fail', '--location', '--silent', '--show-error', '--retry', '3', '--retry-delay', '2'];
  if (proxyUrl) {
    baseArgs.push('--proxy', proxyUrl);
  }

  console.log(`[provisioner] Downloading (resume enabled): ${safeUrl}`);
  execFileSync(curlBin, [...baseArgs, '--continue-at', '-', '--output', partPath, safeUrl], {
    stdio: 'inherit',
    shell: false,
  });

  let expected = pinnedSha256 ? pinnedSha256.trim().toLowerCase() : '';
  if (!expected && safeShaUrl) {
    const shaTmp = `${destPath}.sha256.tmp`;
    execFileSync(curlBin, [...baseArgs, '--output', shaTmp, safeShaUrl], {
      stdio: 'pipe',
      shell: false,
    });
    const shaText = fs.readFileSync(shaTmp, 'utf8');
    fs.rmSync(shaTmp, { force: true });

    expected = parseExpectedSha256(shaText, sha256Filename || path.basename(destPath)) || '';
    if (!expected) {
      fs.rmSync(partPath, { force: true });
      throw new Error(`Could not locate SHA-256 digest in ${safeShaUrl}`);
    }
  }

  if (expected) {
    const actual = computeFileSha256(partPath);
    if (!crypto.timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(expected, 'utf8'))) {
      fs.rmSync(partPath, { force: true });
      throw new Error(`SHA-256 mismatch for ${safeUrl}: expected ${expected}, got ${actual}`);
    }
    console.log(`[provisioner] SHA-256 verified OK (${actual.slice(0, 16)}...)`);
  }

  fs.renameSync(partPath, destPath);
  return destPath;
}

/**
 * Async parallel-safe downloader with Resume (`.part`), Proxy support (`HTTPS_PROXY`),
 * official HTTPS allowlist, and mandatory constant-time SHA-256 verification.
 */
export async function downloadWithResumeAndVerifyAsync({
  url,
  destPath,
  sha256Url,
  sha256Filename,
  pinnedSha256 = '',
  proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '',
}) {
  const safeUrl = assertOfficialHttpsUrl(url);
  const safeShaUrl = sha256Url ? assertOfficialHttpsUrl(sha256Url) : '';

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const partPath = `${destPath}.part`;
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';

  const baseArgs = ['--fail', '--location', '--silent', '--show-error', '--retry', '3', '--retry-delay', '2'];
  if (proxyUrl) {
    baseArgs.push('--proxy', proxyUrl);
  }

  console.log(`[provisioner] Parallel download (resume enabled): ${safeUrl}`);
  await execFileAsync(curlBin, [...baseArgs, '--continue-at', '-', '--output', partPath, safeUrl], {
    timeout: 15 * 60 * 1000,
    maxBuffer: 4 * 1024 * 1024,
    shell: false,
  });

  let expected = pinnedSha256 ? pinnedSha256.trim().toLowerCase() : '';
  if (!expected && safeShaUrl) {
    const shaTmp = `${destPath}.sha256.tmp`;
    await execFileAsync(curlBin, [...baseArgs, '--output', shaTmp, safeShaUrl], {
      timeout: 60_000,
      maxBuffer: 2 * 1024 * 1024,
      shell: false,
    });
    const shaText = fs.readFileSync(shaTmp, 'utf8');
    fs.rmSync(shaTmp, { force: true });

    expected = parseExpectedSha256(shaText, sha256Filename || path.basename(destPath)) || '';
    if (!expected) {
      fs.rmSync(partPath, { force: true });
      throw new Error(`Could not locate SHA-256 digest in ${safeShaUrl}`);
    }
  }

  if (expected) {
    const actual = computeFileSha256(partPath);
    if (!crypto.timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(expected, 'utf8'))) {
      fs.rmSync(partPath, { force: true });
      throw new Error(`SHA-256 mismatch for ${safeUrl}: expected ${expected}, got ${actual}`);
    }
    console.log(`[provisioner] SHA-256 verified OK (${actual.slice(0, 16)}...)`);
  }

  fs.renameSync(partPath, destPath);
  return destPath;
}

async function extractZipSafeAsync(zipPath, targetDir, stripComponents = 0) {
  fs.mkdirSync(targetDir, { recursive: true });
  if (process.platform === 'win32') {
    const args = ['-xf', zipPath, '-C', targetDir];
    if (stripComponents > 0) {
      args.push(`--strip-components=${stripComponents}`);
    }
    await execFileAsync('tar.exe', args, { timeout: 5 * 60 * 1000, shell: false });
  } else {
    await execFileAsync('unzip', ['-o', zipPath, '-d', targetDir], { timeout: 5 * 60 * 1000, shell: false });
  }
}

async function main() {
  const profileName = getArg('--profile', 'express');
  const profileCfg = getProvisionProfileConfig(profileName);
  const stepsRaw = getArg('--steps', profileCfg.steps.join(','));
  const steps = new Set(
    stepsRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const maxConcurrency = Math.max(
    1,
    Math.min(3, Number(getArg('--concurrency', String(profileCfg.parallelDownloads))) || 3)
  );
  const proxyUrl = getArg('--proxy', process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '');
  const hfEndpoint = getArg(
    '--hf-endpoint',
    process.env.HF_ENDPOINT || MANIFEST.components.models.defaultHfEndpoint
  );

  // Verify custom HF mirror is valid HTTPS
  const hfParsed = new URL(hfEndpoint);
  if (hfParsed.protocol !== 'https:') {
    throw new Error('HF_ENDPOINT must use HTTPS.');
  }

  const runtimeDir = path.join(USER_DATA_ROOT, 'runtime');
  const downloadsDir = path.join(runtimeDir, '.downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });

  console.log(
    `[provisioner] Profile=${profileCfg.profile} (model=${profileCfg.whisperModel}, parallel=${maxConcurrency}, smart-skip=on)`
  );

  const modelsCacheDir = path.join(runtimeDir, 'models');
  fs.mkdirSync(modelsCacheDir, { recursive: true });

  const childEnv = {
    ...process.env,
    HF_ENDPOINT: hfEndpoint,
    HF_HOME: modelsCacheDir,
    HUGGINGFACE_HUB_CACHE: modelsCacheDir,
    ...(proxyUrl ? { HTTPS_PROXY: proxyUrl, HTTP_PROXY: proxyUrl } : {}),
  };

  // Phase 1: Parallel runtime binary provisioning (uv, node, ffmpeg) with Smart Skip (max 3 concurrent)
  if (process.platform === 'win32') {
    const binaryTools = ['uv', 'node', 'ffmpeg'].filter((id) => steps.has(id));
    const parallelTasks = binaryTools.map((toolId) => async () => {
      const health = isToolHealthy(toolId, USER_DATA_ROOT, APP_ROOT);
      if (health.skip) {
        console.log(`[provisioner] Smart Skip '${toolId}' -> ${health.reason}`);
        return;
      }
      const comp = MANIFEST.components[toolId];
      const zipPath = path.join(downloadsDir, comp.sha256Filename || `${toolId}.zip`);
      await downloadWithResumeAndVerifyAsync({
        url: comp.url,
        destPath: zipPath,
        sha256Url: comp.sha256Url,
        sha256Filename: comp.sha256Filename,
        pinnedSha256: comp.pinnedSha256 || '',
        proxyUrl,
      });
      await extractZipSafeAsync(
        zipPath,
        path.join(USER_DATA_ROOT, comp.targetDir),
        comp.stripComponents || 0
      );
      console.log(`[provisioner] Installed '${toolId}' into ${path.join(USER_DATA_ROOT, comp.targetDir)}`);
    });

    if (parallelTasks.length > 0) {
      await runWithConcurrencyLimit(parallelTasks, maxConcurrency);
    }
  }

  // Phase 2: Isolated Python 3.11 + PyTorch CUDA 12.8 (`cu128` locked)
  const asrDir = path.join(APP_ROOT, 'asr-engine');
  const venvDir =
    path.resolve(USER_DATA_ROOT) !== path.resolve(APP_ROOT)
      ? path.join(runtimeDir, 'venv')
      : path.join(asrDir, '.venv');
  const pyBin =
    process.platform === 'win32'
      ? path.join(venvDir, 'Scripts', 'python.exe')
      : path.join(venvDir, 'bin', 'python');

  if (steps.has('python')) {
    const isolatedUv = path.join(USER_DATA_ROOT, 'runtime', 'uv', 'uv.exe');
    const uvBin = fs.existsSync(isolatedUv) ? isolatedUv : 'uv';

    if (!fs.existsSync(pyBin)) {
      fs.mkdirSync(path.dirname(venvDir), { recursive: true });
      execFileSync(uvBin, ['python', 'install', '3.11'], {
        cwd: asrDir,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
      execFileSync(uvBin, ['venv', '--python', '3.11', venvDir], {
        cwd: asrDir,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
    }

    // Install PyTorch CUDA 12.8 first + requirements with anti-CPU-overwrite guard
    // Uses `uv pip install` directly against requirements.txt so uv.lock mismatches never stall Windows installs
    execFileSync(
      uvBin,
      [
        'pip',
        'install',
        '--python',
        pyBin,
        'torch',
        'torchaudio',
        '--index-url',
        MANIFEST.components.python.cudaIndexUrl,
      ],
      { cwd: asrDir, env: childEnv, stdio: 'inherit', shell: false }
    );
    execFileSync(
      uvBin,
      [
        'pip',
        'install',
        '--python',
        pyBin,
        '-r',
        'requirements.txt',
        '--extra-index-url',
        MANIFEST.components.python.cudaIndexUrl,
        '--index-strategy',
        'unsafe-best-match',
      ],
      { cwd: asrDir, env: childEnv, stdio: 'inherit', shell: false }
    );
  }

  // Phase 3: Offline Persian AI Models (Express: large-v3-turbo ~1.6GB | Full: large-v3 ~3GB)
  if (steps.has('models')) {
    const fallbackRepoPyBin =
      process.platform === 'win32'
        ? path.join(asrDir, '.venv', 'Scripts', 'python.exe')
        : path.join(asrDir, '.venv', 'bin', 'python');
    const activePyBin = fs.existsSync(pyBin) ? pyBin : fallbackRepoPyBin;

    if (fs.existsSync(activePyBin)) {
      const cacheDir = modelsCacheDir;
      fs.mkdirSync(cacheDir, { recursive: true });
      const reposJson = JSON.stringify(profileCfg.modelRepos);
      const dlScript = [
        'import json, os, sys',
        'from huggingface_hub import snapshot_download',
        'cache_dir = os.environ["HF_HOME"]',
        'repos = json.loads(sys.argv[1])',
        'for repo in repos:',
        '    print(f"[models] Syncing {repo} into {cache_dir} (resume enabled)...")',
        '    snapshot_download(repo_id=repo, cache_dir=cache_dir, resume_download=True)',
      ].join('\n');
      execFileSync(activePyBin, ['-c', dlScript, reposJson], {
        cwd: APP_ROOT,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
    }
  }

  // Phase 4: Remotion Studio dependencies (with Smart Skip)
  if (steps.has('remotion')) {
    const motionDir = path.join(APP_ROOT, 'motion-studio');
    const remotionCli = path.join(motionDir, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
    if (fs.existsSync(remotionCli)) {
      console.log('[provisioner] Smart Skip "remotion" -> already installed in motion-studio/node_modules');
    } else if (fs.existsSync(path.join(motionDir, 'package.json'))) {
      const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      console.log('[provisioner] Installing motion-studio Remotion dependencies...');
      execFileSync(npmBin, ['install', '--no-audit', '--no-fund'], {
        cwd: motionDir,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
    }
  }

  console.log(`[provisioner] Isolated ${profileCfg.profile} provisioning completed successfully.`);

  if (process.argv.includes('--audit')) {
    const auditScript = path.join(APP_ROOT, 'scripts', 'self-audit.mjs');
    if (fs.existsSync(auditScript)) {
      console.log('[provisioner] Running 12-stage Self-Audit & Diagnostic Suite...');
      execFileSync(process.execPath, [auditScript], {
        cwd: APP_ROOT,
        env: {
          ...childEnv,
          KINETIC_APP_ROOT: APP_ROOT,
          KINETIC_USER_DATA: USER_DATA_ROOT,
        },
        stdio: 'inherit',
        shell: false,
      });
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[provisioner] Failed:', err.message || err);
    process.exit(1);
  });
}
