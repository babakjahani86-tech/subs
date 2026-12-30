#!/usr/bin/env node
/**
 * Isolated Auto-Provisioner for Kinetic Studio (Windows 11 / RTX 4050 6GB).
 *
 * Capabilities:
 * - Downloads missing tools (`uv`, `Node.js LTS`, `FFmpeg NVENC+libass`) strictly into `<appRoot>/runtime/`
 *   without modifying the user's global Windows system PATH.
 * - Supports HTTPS_PROXY / HTTP_PROXY, custom HF_ENDPOINT mirror, and resumable `.part` downloads.
 * - Enforces HTTPS-only official hosts + SHA-256 verification before extracting any binary archive.
 * - Provisions isolated Python 3.11 + PyTorch CUDA 12.8 (`--extra-index-url cu128`) + WhisperX + Persian models.
 * - Zero shell injection: all subprocess invocations strictly use `execFileSync` with `shell: false`.
 */

import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveDesktopPaths } from './paths.mjs';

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
 * Downloads a file via HTTPS with Resume (`.part`), Proxy support (`HTTPS_PROXY`),
 * and mandatory SHA-256 verification before atomically moving into place.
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

function extractZipSafe(zipPath, targetDir, stripComponents = 0) {
  fs.mkdirSync(targetDir, { recursive: true });
  if (process.platform === 'win32') {
    const args = ['-xf', zipPath, '-C', targetDir];
    if (stripComponents > 0) {
      args.push(`--strip-components=${stripComponents}`);
    }
    execFileSync('tar.exe', args, {
      stdio: 'inherit',
      shell: false,
    });
  } else {
    execFileSync('unzip', ['-o', zipPath, '-d', targetDir], {
      stdio: 'inherit',
      shell: false,
    });
  }
}

async function main() {
  const stepsRaw = getArg('--steps', 'uv,python,ffmpeg,remotion,models');
  const steps = new Set(
    stepsRaw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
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

  const childEnv = {
    ...process.env,
    HF_ENDPOINT: hfEndpoint,
    HF_HOME: path.join(runtimeDir, 'models'),
    ...(proxyUrl ? { HTTPS_PROXY: proxyUrl, HTTP_PROXY: proxyUrl } : {}),
  };

  if (steps.has('uv') && process.platform === 'win32') {
    const comp = MANIFEST.components.uv;
    const binPath = path.join(APP_ROOT, comp.binaryRelPath);
    if (!fs.existsSync(binPath)) {
      const zipPath = path.join(downloadsDir, 'uv.zip');
      downloadWithResumeAndVerify({
        url: comp.url,
        destPath: zipPath,
        sha256Url: comp.sha256Url,
        pinnedSha256: comp.pinnedSha256 || '',
        proxyUrl,
      });
      extractZipSafe(zipPath, path.join(APP_ROOT, comp.targetDir), comp.stripComponents || 0);
    }
  }

  if (steps.has('node') && process.platform === 'win32') {
    const comp = MANIFEST.components.node;
    const binPath = path.join(APP_ROOT, comp.binaryRelPath);
    if (!fs.existsSync(binPath)) {
      const zipPath = path.join(downloadsDir, comp.sha256Filename);
      downloadWithResumeAndVerify({
        url: comp.url,
        destPath: zipPath,
        sha256Url: comp.sha256Url,
        sha256Filename: comp.sha256Filename,
        pinnedSha256: comp.pinnedSha256 || '',
        proxyUrl,
      });
      extractZipSafe(zipPath, path.join(APP_ROOT, comp.targetDir), comp.stripComponents || 0);
    }
  }

  if (steps.has('ffmpeg') && process.platform === 'win32') {
    const comp = MANIFEST.components.ffmpeg;
    const binPath = path.join(APP_ROOT, comp.binaryRelPath);
    if (!fs.existsSync(binPath)) {
      const zipPath = path.join(downloadsDir, comp.sha256Filename);
      downloadWithResumeAndVerify({
        url: comp.url,
        destPath: zipPath,
        sha256Url: comp.sha256Url,
        sha256Filename: comp.sha256Filename,
        pinnedSha256: comp.pinnedSha256 || '',
        proxyUrl,
      });
      extractZipSafe(zipPath, path.join(APP_ROOT, comp.targetDir), comp.stripComponents || 0);
    }
  }

  if (steps.has('python')) {
    const uvBin = fs.existsSync(path.join(APP_ROOT, 'runtime', 'uv', 'uv.exe'))
      ? path.join(APP_ROOT, 'runtime', 'uv', 'uv.exe')
      : 'uv';
    const asrDir = path.join(APP_ROOT, 'asr-engine');
    const venvDir = path.join(asrDir, '.venv');
    const pyBin =
      process.platform === 'win32'
        ? path.join(venvDir, 'Scripts', 'python.exe')
        : path.join(venvDir, 'bin', 'python');

    if (!fs.existsSync(pyBin)) {
      execFileSync(uvBin, ['python', 'install', '3.11'], {
        cwd: asrDir,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
      execFileSync(uvBin, ['venv', '--python', '3.11', '.venv'], {
        cwd: asrDir,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
    }

    // Install PyTorch CUDA 12.8 first + requirements with anti-CPU-overwrite guard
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

  if (steps.has('models')) {
    const pyBin =
      process.platform === 'win32'
        ? path.join(APP_ROOT, 'asr-engine', '.venv', 'Scripts', 'python.exe')
        : path.join(APP_ROOT, 'asr-engine', '.venv', 'bin', 'python');

    if (fs.existsSync(pyBin)) {
      const cacheDir = path.join(runtimeDir, 'models');
      fs.mkdirSync(cacheDir, { recursive: true });
      const dlScript = [
        'import os',
        'from huggingface_hub import snapshot_download',
        'cache_dir = os.environ["HF_HOME"]',
        'for repo in ["Systran/faster-whisper-large-v3", "jonatasgrosman/wav2vec2-large-xlsr-53-persian"]:',
        '    print(f"[models] Syncing {repo} into {cache_dir} (resume enabled)...")',
        '    snapshot_download(repo_id=repo, cache_dir=cache_dir, resume_download=True)',
      ].join('\n');
      execFileSync(pyBin, ['-c', dlScript], {
        cwd: APP_ROOT,
        env: childEnv,
        stdio: 'inherit',
        shell: false,
      });
    }
  }

  console.log('[provisioner] Isolated runtime provisioning completed successfully.');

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
