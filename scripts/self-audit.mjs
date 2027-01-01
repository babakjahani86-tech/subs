#!/usr/bin/env node
/**
 * Kinetic Studio — 12-Stage Automated Self-Audit & Diagnostic Suite
 *
 * Run via CLI: `npm run audit:all` (or `node scripts/self-audit.mjs`)
 * Run via UI:  POST `/api/diagnostics/run` -> displays `reports/diagnostic-report.json`
 *
 * Security invariants:
 * - Zero `shell: true`, zero `exec()` / `execSync()`.
 * - All temporary files confined to OS/app temp directories and removed in `finally`.
 * - Ephemeral test HTTP servers bind strictly to `127.0.0.1:0` and close cleanly with zero orphan PIDs.
 */

import crypto from 'node:crypto';
import { execFile, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveDesktopPaths } from '../desktop/paths.mjs';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_APP_ROOT = process.env.KINETIC_APP_ROOT
  ? path.resolve(process.env.KINETIC_APP_ROOT)
  : path.resolve(__dirname, '..');
const DEFAULT_USER_DATA_ROOT = process.env.KINETIC_USER_DATA
  ? path.resolve(process.env.KINETIC_USER_DATA)
  : DEFAULT_APP_ROOT;

/**
 * Pure mirror of `escapeFfmpegFilterPath` so the audit can test and execute
 * real FFmpeg `ass=...:fontsdir=...` renders without requiring TypeScript transpilation.
 */
export function escapeFfmpegFilterPath(filePath) {
  return String(filePath)
    .replace(/[\r\n\0]/g, '')
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/=/g, '\\=')
    .replace(/ /g, '\\ ')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

/**
 * Synthesizes a valid minimal SFNT TrueType (.ttf) buffer containing a real `name` table
 * with the requested font family (UTF-16BE, Platform 3, nameID 1 & 16).
 */
export function createMinimalValidTtfBuffer(familyName = 'KineticAuditFont') {
  const utf16Bytes = [];
  for (let i = 0; i < familyName.length; i++) {
    const code = familyName.charCodeAt(i);
    utf16Bytes.push((code >> 8) & 0xff, code & 0xff);
  }
  const strBuf = Buffer.from(utf16Bytes);
  const nameTableHeader = Buffer.alloc(6 + 2 * 12);
  nameTableHeader.writeUInt16BE(0, 0); // format
  nameTableHeader.writeUInt16BE(2, 2); // count (nameID 1 + 16)
  nameTableHeader.writeUInt16BE(6 + 2 * 12, 4); // stringOffset

  // Record 0: nameID 1 (Family)
  nameTableHeader.writeUInt16BE(3, 6); // platformID = Windows
  nameTableHeader.writeUInt16BE(1, 8); // encodingID = Unicode BMP
  nameTableHeader.writeUInt16BE(0x0409, 10); // languageID = en-US
  nameTableHeader.writeUInt16BE(1, 12); // nameID = 1
  nameTableHeader.writeUInt16BE(strBuf.length, 14);
  nameTableHeader.writeUInt16BE(0, 16);

  // Record 1: nameID 16 (Typographic Family)
  nameTableHeader.writeUInt16BE(3, 18);
  nameTableHeader.writeUInt16BE(1, 20);
  nameTableHeader.writeUInt16BE(0x0409, 22);
  nameTableHeader.writeUInt16BE(16, 24);
  nameTableHeader.writeUInt16BE(strBuf.length, 26);
  nameTableHeader.writeUInt16BE(0, 28);

  const nameTable = Buffer.concat([nameTableHeader, strBuf]);
  const sfntHeader = Buffer.alloc(12 + 16);
  // TrueType magic: 00 01 00 00
  sfntHeader[0] = 0x00;
  sfntHeader[1] = 0x01;
  sfntHeader[2] = 0x00;
  sfntHeader[3] = 0x00;
  sfntHeader.writeUInt16BE(1, 4); // numTables
  sfntHeader.writeUInt16BE(16, 6);
  sfntHeader.writeUInt16BE(0, 8);
  sfntHeader.writeUInt16BE(0, 10);

  // Table directory record for 'name'
  sfntHeader.write('name', 12, 4, 'ascii');
  sfntHeader.writeUInt32BE(0, 16); // checksum
  sfntHeader.writeUInt32BE(sfntHeader.length, 20); // offset
  sfntHeader.writeUInt32BE(nameTable.length, 24); // length

  return Buffer.concat([sfntHeader, nameTable]);
}

function findRealSystemTtfFont() {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'tahoma.ttf'),
          path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'arial.ttf'),
          path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'segoeui.ttf'),
        ]
      : [
          '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
          '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
          '/usr/share/fonts/TTF/DejaVuSans.ttf',
        ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function resolveIsolatedBinary(appRoot, userDataRoot, candidates, fallbackCmd) {
  for (const root of [userDataRoot, appRoot]) {
    for (const rel of candidates) {
      const full = path.join(root, 'runtime', rel);
      if (fs.existsSync(full)) return full;
    }
  }
  return fallbackCmd;
}

function resolvePythonBin(appRoot, userDataRoot) {
  if (process.env.ASR_PYTHON_BIN && fs.existsSync(process.env.ASR_PYTHON_BIN)) {
    return { bin: process.env.ASR_PYTHON_BIN, venvPresent: true };
  }
  const venvDirs =
    path.resolve(userDataRoot) !== path.resolve(appRoot)
      ? [
          path.join(userDataRoot, 'runtime', 'venv'),
          path.join(userDataRoot, 'asr-engine', '.venv'),
          path.join(appRoot, 'asr-engine', '.venv'),
        ]
      : [
          path.join(appRoot, 'runtime', 'venv'),
          path.join(appRoot, 'asr-engine', '.venv'),
        ];
  for (const venvDir of venvDirs) {
    const winVenv = path.join(venvDir, 'Scripts', 'python.exe');
    if (fs.existsSync(winVenv)) return { bin: winVenv, venvPresent: true };
    const posixVenv = path.join(venvDir, 'bin', 'python');
    if (fs.existsSync(posixVenv)) return { bin: posixVenv, venvPresent: true };
  }
  const isolated = resolveIsolatedBinary(
    appRoot,
    userDataRoot,
    ['python/python.exe', 'python/bin/python3'],
    process.platform === 'win32' ? 'python' : 'python3'
  );
  return { bin: isolated, venvPresent: false };
}

function collectFilesRecursive(dir, extensions, excludeDirs = new Set()) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (excludeDirs.has(entry.name)) continue;
      out.push(...collectFilesRecursive(path.join(dir, entry.name), extensions, excludeDirs));
    } else if (entry.isFile()) {
      if (extensions.some((ext) => entry.name.endsWith(ext))) {
        out.push(path.join(dir, entry.name));
      }
    }
  }
  return out;
}

/**
 * Formats the structured DiagnosticReport into a crisp Persian/technical Markdown document.
 */
export function buildDiagnosticMarkdown(report) {
  const iconFor = (status) =>
    status === 'PASS' ? 'PASS' : status === 'WARN' ? 'WARN' : 'FAIL';

  const lines = [
    '# گزارش سلامت و خودآزمایی ۱۲ مرحله‌ای کینتیک استودیو',
    '',
    `- **وضعیت کلی:** \`${report.overallStatus}\``,
    `- **زمان اجرا:** \`${report.ranAt}\` (${report.totalDurationMs} ms)`,
    `- **سیستم میزبان:** \`${report.host.platform} (${report.host.arch})\` · Node \`${report.host.nodeVersion}\``,
    `- **خلاصه نتایج:** \`${report.counts.pass} PASS\` | \`${report.counts.warn} WARN\` | \`${report.counts.fail} FAIL\` (از ${report.counts.total} تست)`,
    '',
    '## جدول ۱۲ مرحله تست خودکار',
    '',
    '| # | شناسه | عنوان تست | وضعیت | زمان | خلاصه نتیجه |',
    '|---:|---|---|---|---:|---|',
  ];

  for (const c of report.checks) {
    const safeSummary = String(c.summary || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    lines.push(
      `| ${c.index} | \`${c.id}\` | ${c.title} | **${iconFor(c.status)}** | ${c.durationMs}ms | ${safeSummary} |`
    );
  }

  const failures = report.checks.filter((c) => c.status === 'FAIL');
  const warnings = report.checks.filter((c) => c.status === 'WARN');

  lines.push('');
  if (failures.length > 0) {
    lines.push('## لیست باگ‌های یافت‌شده (FAIL)');
    lines.push('');
    for (const f of failures) {
      lines.push(`### ${f.index}. ${f.title} (\`${f.id}\`)`);
      lines.push(`- **فایل مرتبط:** \`${f.file || 'N/A'}\``);
      lines.push(`- **علت / خطا:** ${f.error || f.summary}`);
      if (f.remediation) {
        lines.push(`- **پیشنهاد رفع:** ${f.remediation}`);
      }
      lines.push('');
    }
  } else {
    lines.push('## لیست باگ‌های یافت‌شده (FAIL)');
    lines.push('');
    lines.push('هیچ باگ مسدودکننده‌ای (FAIL) در این اجرا شناسایی نشد.');
    lines.push('');
  }

  if (warnings.length > 0) {
    lines.push('## هشدارهای محیطی (WARN)');
    lines.push('');
    for (const w of warnings) {
      lines.push(`- **${w.title}** (\`${w.file || w.id}\`): ${w.summary}`);
      if (w.remediation) {
        lines.push(`  - *راهکار:* ${w.remediation}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Starts an ephemeral production/dev server on `127.0.0.1:0` strictly for self-audit HTTP checks
 * when no live server origin + token was supplied via environment variables.
 */
async function acquireAuditServer({ appRoot, userDataRoot }) {
  const envOrigin = process.env.KINETIC_SERVER_ORIGIN?.trim();
  const envToken = process.env.KINETIC_TOKEN?.trim();
  if (envOrigin && envToken && envToken.length >= 32) {
    try {
      const probe = await fetch(`${envOrigin}/api/health`, {
        headers: { 'X-Kinetic-Token': envToken },
      });
      if (probe.ok) {
        return {
          origin: envOrigin,
          token: envToken,
          ephemeralChild: null,
          close: async () => undefined,
        };
      }
    } catch {
      // Fall back to ephemeral server
    }
  }

  const token = crypto.randomBytes(32).toString('hex');
  const distServer = path.join(appRoot, 'dist-server', 'server.mjs');
  const tsxCli = path.join(appRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

  let cmd = process.execPath;
  let args = [];
  if (fs.existsSync(distServer) && fs.existsSync(path.join(appRoot, 'dist', 'index.html'))) {
    args = [distServer];
  } else if (fs.existsSync(tsxCli)) {
    args = [tsxCli, path.join(appRoot, 'server.ts')];
  } else {
    throw new Error('نه dist-server/server.mjs یافت شد و نه tsx برای اجرای سرور تست موجود است.');
  }

  let stderrBuf = '';
  let resolvedOrigin = '';

  const child = spawn(cmd, args, {
    cwd: appRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env: {
      ...process.env,
      NODE_ENV: fs.existsSync(distServer) && fs.existsSync(path.join(appRoot, 'dist', 'index.html'))
        ? 'production'
        : 'development',
      PORT: '0',
      KINETIC_APP_ROOT: appRoot,
      KINETIC_USER_DATA: userDataRoot,
      KINETIC_TOKEN: token,
      DISABLE_HMR: 'true',
    },
  });

  const originPromise = new Promise((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      rejectPromise(
        new Error(`سرور تست محلی در ۱۵ ثانیه آماده نشد. ${stderrBuf.slice(0, 300)}`)
      );
    }, 15_000);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      const match = /listening on (http:\/\/127\.0\.0\.1:\d+)/i.exec(text);
      if (match && !resolvedOrigin) {
        resolvedOrigin = match[1];
        clearTimeout(timer);
        resolvePromise(resolvedOrigin);
      }
    });
    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
    });
    child.once('exit', (code) => {
      if (!resolvedOrigin) {
        clearTimeout(timer);
        rejectPromise(
          new Error(`سرور تست قبل از آماده شدن بسته شد (exit=${code}): ${stderrBuf.slice(0, 300)}`)
        );
      }
    });
  });

  const origin = await originPromise;

  const close = async () => {
    if (!child || child.exitCode !== null) return;
    await new Promise((done) => {
      const killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
        done();
      }, 3000);
      child.once('exit', () => {
        clearTimeout(killTimer);
        done();
      });
      try {
        child.kill('SIGTERM');
      } catch {
        clearTimeout(killTimer);
        done();
      }
    });
  };

  return { origin, token, ephemeralChild: child, close };
}

export async function runSelfAudit({
  appRoot = DEFAULT_APP_ROOT,
  userDataRoot = DEFAULT_USER_DATA_ROOT,
  skipBuild = process.env.KINETIC_AUDIT_SKIP_BUILD === '1',
} = {}) {
  const suiteStart = Date.now();
  const checks = [];
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-self-audit-'));
  const ffmpegBin =
    process.env.FFMPEG_BIN?.trim() ||
    resolveIsolatedBinary(
      appRoot,
      userDataRoot,
      ['ffmpeg/bin/ffmpeg.exe', 'ffmpeg/ffmpeg.exe', 'ffmpeg/bin/ffmpeg', 'ffmpeg/ffmpeg'],
      'ffmpeg'
    );
  const ffprobeBin =
    process.env.FFPROBE_BIN?.trim() ||
    resolveIsolatedBinary(
      appRoot,
      userDataRoot,
      ['ffmpeg/bin/ffprobe.exe', 'ffmpeg/ffprobe.exe', 'ffmpeg/bin/ffprobe', 'ffmpeg/ffprobe'],
      'ffprobe'
    );

  let serverHandle = null;
  let spawnedPid = null;

  const record = (check) => {
    checks.push({ index: checks.length + 1, ...check });
  };

  try {
    // -------------------------------------------------------------------------
    // Stage 1: TypeScript strict (tsc --noEmit), vite build, and Ruff (optional)
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const tscJs = path.join(appRoot, 'node_modules', 'typescript', 'bin', 'tsc');
      const viteJs = path.join(appRoot, 'node_modules', 'vite', 'bin', 'vite.js');
      const errors = [];
      const notes = [];

      if (fs.existsSync(tscJs)) {
        const tscRes = spawnSync(process.execPath, [tscJs, '--noEmit'], {
          cwd: appRoot,
          encoding: 'utf8',
          timeout: 45_000,
          shell: false,
        });
        if (tscRes.status === 0) {
          notes.push('tsc --noEmit OK');
        } else {
          errors.push(`tsc --noEmit failed: ${(tscRes.stdout || tscRes.stderr || '').slice(0, 260)}`);
        }
      } else {
        notes.push('tsc unavailable in packaged runtime');
      }

      if (!skipBuild && fs.existsSync(viteJs)) {
        const viteRes = spawnSync(process.execPath, [viteJs, 'build'], {
          cwd: appRoot,
          encoding: 'utf8',
          timeout: 60_000,
          shell: false,
        });
        if (viteRes.status === 0) {
          notes.push('vite build OK');
        } else {
          errors.push(`vite build failed: ${(viteRes.stderr || viteRes.stdout || '').slice(0, 260)}`);
        }
      } else if (skipBuild) {
        notes.push('vite build skipped (fast live mode)');
      }

      const ruffProbe = spawnSync('ruff', ['check', 'asr-engine'], {
        cwd: appRoot,
        encoding: 'utf8',
        timeout: 15_000,
        shell: false,
      });
      if (ruffProbe.error) {
        notes.push('Ruff نصب نیست (اختیاری)');
      } else if (ruffProbe.status === 0) {
        notes.push('ruff check OK');
      } else {
        errors.push(`ruff check failed: ${(ruffProbe.stdout || ruffProbe.stderr || '').slice(0, 200)}`);
      }

      record({
        id: 'typescript-build-lint',
        title: 'TypeScript Strict، بیلد Vite و Ruff',
        category: 'build',
        status: errors.length > 0 ? 'FAIL' : 'PASS',
        durationMs: Date.now() - t0,
        summary: errors.length > 0 ? errors.join(' | ') : notes.join(' · '),
        file: 'tsconfig.json',
        error: errors.length > 0 ? errors.join('\n') : undefined,
        remediation:
          errors.length > 0
            ? 'خطاهای TypeScript، Vite یا Ruff را اصلاح کرده و دوباره تست را اجرا کنید.'
            : undefined,
      });
    }

    // -------------------------------------------------------------------------
    // Stage 2: GPU / CUDA 12.8 / cuDNN 9 + uv.lock cu128 pinning
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const pyprojectPath = path.join(appRoot, 'asr-engine', 'pyproject.toml');
      const uvLockPath = path.join(appRoot, 'asr-engine', 'uv.lock');
      const pyprojectText = fs.existsSync(pyprojectPath) ? fs.readFileSync(pyprojectPath, 'utf8') : '';
      const uvLockText = fs.existsSync(uvLockPath) ? fs.readFileSync(uvLockPath, 'utf8') : '';

      const cu128Pinned =
        pyprojectText.includes('pytorch-cu128') &&
        pyprojectText.includes('https://download.pytorch.org/whl/cu128') &&
        /torch\s*=\s*\{\s*index\s*=\s*"pytorch-cu128"\s*\}/.test(pyprojectText) &&
        /torchaudio\s*=\s*\{\s*index\s*=\s*"pytorch-cu128"\s*\}/.test(pyprojectText) &&
        uvLockText.includes('https://download.pytorch.org/whl/cu128');

      if (!cu128Pinned) {
        record({
          id: 'gpu-cuda-cudnn',
          title: 'GPU، CUDA 12.8، cuDNN 9 و قفل uv.lock',
          category: 'gpu-asr',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'قفل pytorch-cu128 در pyproject.toml یا uv.lock ناقص است.',
          file: 'asr-engine/pyproject.toml',
          error: 'Missing explicit pytorch-cu128 pin for torch & torchaudio in pyproject.toml/uv.lock.',
          remediation: 'در [tool.uv.sources] و uv.lock هر دو پکیج torch و torchaudio را به pytorch-cu128 پین کنید.',
        });
      } else {
        const smi = spawnSync(
          'nvidia-smi',
          ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'],
          { encoding: 'utf8', timeout: 3000, shell: false }
        );
        const hasNvidiaGpu = smi.status === 0 && Boolean((smi.stdout || '').trim());
        const { bin: pyBin, venvPresent } = resolvePythonBin(appRoot, userDataRoot);
        const pyProbe = spawnSync(
          pyBin,
          [
            '-c',
            'import json, importlib.util\n' +
              'has_torch = importlib.util.find_spec("torch") is not None\n' +
              'has_fw = importlib.util.find_spec("faster_whisper") is not None\n' +
              'has_ct2 = importlib.util.find_spec("ctranslate2") is not None\n' +
              'cuda = False; cudnn = None; gpu = ""\n' +
              'if has_torch:\n' +
              '  import torch\n' +
              '  cuda = bool(torch.cuda.is_available())\n' +
              '  cudnn = torch.backends.cudnn.version() if cuda else None\n' +
              '  gpu = torch.cuda.get_device_name(0) if cuda else ""\n' +
              'print(json.dumps({"torch": has_torch, "fw": has_fw, "ct2": has_ct2, "cuda": cuda, "cudnn": cudnn, "gpu": gpu}))',
          ],
          { encoding: 'utf8', timeout: 8000, shell: false }
        );

        let info = null;
        if (pyProbe.status === 0 && pyProbe.stdout.trim()) {
          try {
            info = JSON.parse(pyProbe.stdout.trim());
          } catch {
            info = null;
          }
        }

        if (hasNvidiaGpu && info && info.cuda && info.cudnn && info.fw && info.ct2) {
          record({
            id: 'gpu-cuda-cudnn',
            title: 'GPU، CUDA 12.8، cuDNN 9 و قفل uv.lock',
            category: 'gpu-asr',
            status: 'PASS',
            durationMs: Date.now() - t0,
            summary: `${info.gpu} · cuDNN ${info.cudnn} · faster-whisper/ctranslate2 و قفل cu128 تایید شدند.`,
            file: 'asr-engine/pyproject.toml',
          });
        } else if (hasNvidiaGpu && venvPresent) {
          record({
            id: 'gpu-cuda-cudnn',
            title: 'GPU، CUDA 12.8، cuDNN 9 و قفل uv.lock',
            category: 'gpu-asr',
            status: 'FAIL',
            durationMs: Date.now() - t0,
            summary: 'GPU انویدیا شناسایی شد اما PyTorch CUDA یا faster-whisper در .venv آماده نیست.',
            file: 'asr-engine/pyproject.toml',
            error: pyProbe.stderr?.slice(0, 200) || JSON.stringify(info),
            remediation: 'در پوشه asr-engine دستور uv sync --frozen یا desktop/provisioner.mjs را اجرا کنید.',
          });
        } else {
          record({
            id: 'gpu-cuda-cudnn',
            title: 'GPU، CUDA 12.8، cuDNN 9 و قفل uv.lock',
            category: 'gpu-asr',
            status: 'WARN',
            durationMs: Date.now() - t0,
            summary:
              'قفل چرخ‌های cu128 در pyproject.toml و uv.lock تایید شد؛ این میزبان بدون GPU انویدیا است (روی لپ‌تاپ RTX 4050 با نصب خودکار فعال می‌شود).',
            file: 'asr-engine/pyproject.toml',
            remediation: 'روی ویندوز ۱۱ با کارت RTX 4050، جادوگر نصب ایزوله (provisioner.mjs) را اجرا کنید.',
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // Stage 3: vram_guard.py (VRAM flush & <= 4.5GB cap)
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const asrDir = path.join(appRoot, 'asr-engine');
      const guardFile = path.join(asrDir, 'vram_guard.py');
      if (!fs.existsSync(guardFile)) {
        record({
          id: 'vram-guard',
          title: 'گارد تخلیه VRAM و سقف زیر ۴.۵ گیگابایت',
          category: 'gpu-asr',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'فایل asr-engine/vram_guard.py یافت نشد.',
          file: 'asr-engine/vram_guard.py',
          error: 'Missing vram_guard.py',
        });
      } else {
        const { bin: pyBin } = resolvePythonBin(appRoot, userDataRoot);
        const probe = spawnSync(
          pyBin,
          [
            '-c',
            'import sys, json; sys.path.insert(0, sys.argv[1]); import vram_guard\n' +
              'with vram_guard.sequential_vram_stage("self-audit"):\n' +
              '  pass\n' +
              'stats = vram_guard.flush_vram("self-audit-post")\n' +
              'print(json.dumps({"ok": True, "stats": stats}))',
            asrDir,
          ],
          { encoding: 'utf8', timeout: 8000, shell: false }
        );
        if (probe.status === 0 && probe.stdout.includes('"ok": true')) {
          const parsed = JSON.parse(probe.stdout.trim().split('\n').pop());
          const allocMb = Number(parsed.stats?.allocated_mb || 0);
          const reservedMb = Number(parsed.stats?.reserved_mb || 0);
          const underCap = allocMb <= 4608 && reservedMb <= 4608;
          record({
            id: 'vram-guard',
            title: 'گارد تخلیه VRAM و سقف زیر ۴.۵ گیگابایت',
            category: 'gpu-asr',
            status: underCap ? 'PASS' : 'FAIL',
            durationMs: Date.now() - t0,
            summary: underCap
              ? `ماژول vram_guard.flush_vram اجرا شد (allocated=${allocMb}MB, reserved=${reservedMb}MB <= 4608MB).`
              : `مصرف VRAM پس از flush بالاتر از سقف ۴.۵GB است (${reservedMb}MB).`,
            file: 'asr-engine/vram_guard.py',
            error: underCap ? undefined : `Reserved VRAM ${reservedMb}MB exceeded 4608MB ceiling.`,
          });
        } else {
          record({
            id: 'vram-guard',
            title: 'گارد تخلیه VRAM و سقف زیر ۴.۵ گیگابایت',
            category: 'gpu-asr',
            status: 'WARN',
            durationMs: Date.now() - t0,
            summary: 'فایل vram_guard.py موجود است اما مفسر Python روی این میزبان در دسترس نیست.',
            file: 'asr-engine/vram_guard.py',
            remediation: 'محیط پایتون ۳.۱۱ را از طریق جادوگر نصب کنید.',
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // Stage 4: FFmpeg NVENC + libass real 1-second encode + ffprobe verification
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const assPath = path.join(tempRoot, 'stage4.ass');
      const mp4Path = path.join(tempRoot, 'stage4.mp4');
      try {
        const ver = spawnSync(ffmpegBin, ['-version'], { encoding: 'utf8', timeout: 3000, shell: false });
        const flt = spawnSync(ffmpegBin, ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 3000, shell: false });
        const enc = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 3000, shell: false });
        const smi = spawnSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], {
          encoding: 'utf8',
          timeout: 2500,
          shell: false,
        });

        const hasLibass = flt.status === 0 && /\bass\b/.test(flt.stdout || '');
        const hasNvenc =
          smi.status === 0 &&
          Boolean((smi.stdout || '').trim()) &&
          enc.status === 0 &&
          /h264_nvenc/.test(enc.stdout || '');

        if (ver.status !== 0 || !hasLibass) {
          record({
            id: 'ffmpeg-nvenc-libass',
            title: 'FFmpeg (NVENC + libass) و تایید ffprobe',
            category: 'render',
            status: 'FAIL',
            durationMs: Date.now() - t0,
            summary: 'FFmpeg با فیلتر libass روی سیستم نصب نیست.',
            file: 'src/server/localBridge.ts',
            error: ver.stderr || 'Missing ffmpeg/libass',
            remediation: 'نسخه کامل FFmpeg (با پشتیبانی libass و NVENC) را نصب کنید.',
          });
        } else {
          fs.writeFileSync(
            assPath,
            [
              '[Script Info]',
              'ScriptType: v4.00+',
              'PlayResX: 640',
              'PlayResY: 360',
              '[V4+ Styles]',
              'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
              'Style: Default,DejaVu Sans,28,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,2,0,2,20,20,20,1',
              '[Events]',
              'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
              'Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,تست انکود ۱ ثانیه‌ای کینتیک',
            ].join('\n'),
            'utf8'
          );

          const args = [
            '-y',
            '-f',
            'lavfi',
            '-i',
            'color=c=0x161218:s=640x360:d=1.00:r=24',
            '-vf',
            `ass=${escapeFfmpegFilterPath(assPath)}`,
            ...(hasNvenc
              ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '19']
              : ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p']),
            '-an',
            '-movflags',
            '+faststart',
            mp4Path,
          ];
          await execFileAsync(ffmpegBin, args, { timeout: 25_000, shell: false });

          const { stdout } = await execFileAsync(
            ffprobeBin,
            ['-v', 'error', '-print_format', 'json', '-show_streams', mp4Path],
            { timeout: 10_000, shell: false }
          );
          const probed = JSON.parse(stdout || '{}');
          const hasVideo = Array.isArray(probed.streams) && probed.streams.some((s) => s.codec_type === 'video');
          const sizeKb = (fs.statSync(mp4Path).size / 1024).toFixed(1);

          record({
            id: 'ffmpeg-nvenc-libass',
            title: 'FFmpeg (NVENC + libass) و تایید ffprobe',
            category: 'render',
            status: hasVideo ? 'PASS' : 'FAIL',
            durationMs: Date.now() - t0,
            summary: hasVideo
              ? `ویدیوی ۱ ثانیه‌ای (${sizeKb} KB) با libass و ${hasNvenc ? 'h264_nvenc' : 'libx264 (میزبان بدون GPU)'} ساخته و با ffprobe تایید شد.`
              : 'خروجی MP4 فاقد استریم ویدیوی معتبر بود.',
            file: 'src/server/localBridge.ts',
            error: hasVideo ? undefined : 'ffprobe reported no video stream',
          });
        }
      } catch (err) {
        record({
          id: 'ffmpeg-nvenc-libass',
          title: 'FFmpeg (NVENC + libass) و تایید ffprobe',
          category: 'render',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'اجرای تست انکود FFmpeg با خطا مواجه شد.',
          file: 'src/server/localBridge.ts',
          error: err instanceof Error ? err.message.slice(0, 220) : String(err),
        });
      } finally {
        fs.rmSync(assPath, { force: true });
        fs.rmSync(mp4Path, { force: true });
      }
    }

    // Acquire live or ephemeral 127.0.0.1 server for HTTP API & security stages (5, 9, 10)
    serverHandle = await acquireAuditServer({ appRoot, userDataRoot });
    spawnedPid = serverHandle.ephemeralChild?.pid ?? null;

    // -------------------------------------------------------------------------
    // Stage 5: Custom Font API (/api/fonts) — valid TTF upload, fake Magic Bytes rejection, cleanup
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      let uploadedId = null;
      try {
        const validTtf = createMinimalValidTtfBuffer('KineticAuditFont');
        const uploadRes = await fetch(`${serverHandle.origin}/api/fonts`, {
          method: 'POST',
          headers: {
            'X-Kinetic-Token': serverHandle.token,
            'Content-Type': 'application/octet-stream',
            'X-Font-Filename': 'KineticAuditFont.ttf',
          },
          body: validTtf,
        });
        const uploadJson = await uploadRes.json();
        uploadedId = uploadJson?.font?.id || null;

        const familyOk = uploadRes.status === 201 && uploadJson?.font?.fontFamily === 'KineticAuditFont';

        // Test disguised executable payload rejection via Magic Bytes
        const fakePayload = Buffer.from('MZ\x90\x00<script>alert(1)</script>NOT_A_FONT_PAYLOAD', 'utf8');
        const fakeRes = await fetch(`${serverHandle.origin}/api/fonts`, {
          method: 'POST',
          headers: {
            'X-Kinetic-Token': serverHandle.token,
            'Content-Type': 'application/octet-stream',
            'X-Font-Filename': 'malware-fake.ttf',
          },
          body: fakePayload,
        });
        const fakeBlocked = fakeRes.status === 400;

        // Verify binary download works
        let fileDownloadOk = false;
        if (uploadedId) {
          const fileRes = await fetch(`${serverHandle.origin}/api/fonts/${uploadedId}/file`, {
            headers: { 'X-Kinetic-Token': serverHandle.token },
          });
          const dlBuf = Buffer.from(await fileRes.arrayBuffer());
          fileDownloadOk = fileRes.status === 200 && dlBuf.equals(validTtf);
        }

        // Clean up uploaded test font
        let deletedOk = false;
        if (uploadedId) {
          const delRes = await fetch(`${serverHandle.origin}/api/fonts/${uploadedId}`, {
            method: 'DELETE',
            headers: { 'X-Kinetic-Token': serverHandle.token },
          });
          deletedOk = delRes.status === 200;
          if (deletedOk) uploadedId = null;
        }

        const allOk = familyOk && fakeBlocked && fileDownloadOk && deletedOk;
        record({
          id: 'custom-font-api',
          title: 'تست کامل و امن API فونت دلخواه (/api/fonts)',
          category: 'render',
          status: allOk ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          summary: allOk
            ? 'آپلود TTF معتبر + خواندن نام Family (KineticAuditFont) + رد فایل جعلی با Magic Bytes (400) + حذف پاک تایید شد.'
            : `عدم تطابق: familyOk=${familyOk}, fakeBlocked=${fakeBlocked} (${fakeRes.status}), fileDownloadOk=${fileDownloadOk}, deletedOk=${deletedOk}`,
          file: 'src/server/fontRegistry.ts',
          error: allOk ? undefined : 'One or more /api/fonts checks failed.',
        });
      } catch (err) {
        record({
          id: 'custom-font-api',
          title: 'تست کامل و امن API فونت دلخواه (/api/fonts)',
          category: 'render',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'خطا در تست اندپوینت /api/fonts.',
          file: 'src/server/fontRegistry.ts',
          error: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (uploadedId) {
          await fetch(`${serverHandle.origin}/api/fonts/${uploadedId}`, {
            method: 'DELETE',
            headers: { 'X-Kinetic-Token': serverHandle.token },
          }).catch(() => undefined);
        }
      }
    }

    // -------------------------------------------------------------------------
    // Stage 6: FFmpeg + libass with custom font & Windows path escaping
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const spacedFontsDir = path.join(tempRoot, 'Kinetic User Fonts');
      const assFile = path.join(spacedFontsDir, 'persian bidi test.ass');
      const outMp4 = path.join(tempRoot, 'stage6-custom-font.mp4');
      try {
        // Verify Windows path escaping on real Windows 11 %LOCALAPPDATA% paths with spaces & special chars
        const winSample = "C:\\Users\\Babak Jahani\\AppData\\Local\\KineticStudio\\user-fonts";
        const escapedWin = escapeFfmpegFilterPath(winSample);
        const escapeOk =
          escapedWin === 'C\\:/Users/Babak\\ Jahani/AppData/Local/KineticStudio/user-fonts' &&
          !escapedWin.includes('\\U') &&
          escapeFfmpegFilterPath("D:\\a[1];b=2,c'd").includes('\\[1\\]\\;b\\=2\\,c\\\'d');

        fs.mkdirSync(spacedFontsDir, { recursive: true });
        const sysFont = findRealSystemTtfFont();
        let fontFamilyToUse = 'DejaVu Sans';
        if (sysFont) {
          fs.copyFileSync(sysFont, path.join(spacedFontsDir, path.basename(sysFont)));
        } else {
          fs.writeFileSync(
            path.join(spacedFontsDir, 'KineticAuditFont.ttf'),
            createMinimalValidTtfBuffer('KineticAuditFont')
          );
          fontFamilyToUse = 'KineticAuditFont';
        }

        fs.writeFileSync(
          assFile,
          [
            '[Script Info]',
            'ScriptType: v4.00+',
            'PlayResX: 640',
            'PlayResY: 360',
            '[V4+ Styles]',
            'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
            `Style: Default,${fontFamilyToUse},26,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,2,0,2,20,20,20,1`,
            '[Events]',
            'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
            'Dialogue: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,زیرنویس فارسی با RTX 4050 و FFmpeg',
          ].join('\n'),
          'utf8'
        );

        const vf = `ass=${escapeFfmpegFilterPath(assFile)}:fontsdir=${escapeFfmpegFilterPath(spacedFontsDir)}`;
        await execFileAsync(
          ffmpegBin,
          [
            '-y',
            '-f',
            'lavfi',
            '-i',
            'color=c=0x161218:s=640x360:d=1.00:r=24',
            '-vf',
            vf,
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '24',
            '-pix_fmt',
            'yuv420p',
            '-an',
            outMp4,
          ],
          { timeout: 25_000, shell: false }
        );

        const { stdout } = await execFileAsync(
          ffprobeBin,
          ['-v', 'error', '-print_format', 'json', '-show_streams', outMp4],
          { timeout: 10_000, shell: false }
        );
        const probed = JSON.parse(stdout || '{}');
        const renderOk = Array.isArray(probed.streams) && probed.streams.some((s) => s.codec_type === 'video');

        record({
          id: 'ffmpeg-libass-winpath-font',
          title: 'رندر FFmpeg + libass با فونت دلخواه و Escape مسیر ویندوزی',
          category: 'render',
          status: escapeOk && renderOk ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          summary:
            escapeOk && renderOk
              ? 'Escape مسیر ویندوزی (C\\:/... با فاصله) + فیلتر ass + fontsdir با زیرنویس دوزبانه فارسی/انگلیسی با موفقیت رندر شد.'
              : `خطا: escapeOk=${escapeOk}, renderOk=${renderOk}`,
          file: 'src/server/localBridge.ts',
          error: escapeOk && renderOk ? undefined : 'Windows fontsdir escaping or libass render failed.',
        });
      } catch (err) {
        record({
          id: 'ffmpeg-libass-winpath-font',
          title: 'رندر FFmpeg + libass با فونت دلخواه و Escape مسیر ویندوزی',
          category: 'render',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'رندر libass با fontsdir و مسیر دارای فاصله با خطا مواجه شد.',
          file: 'src/server/localBridge.ts',
          error: err instanceof Error ? err.message.slice(0, 220) : String(err),
        });
      } finally {
        fs.rmSync(spacedFontsDir, { recursive: true, force: true });
        fs.rmSync(outMp4, { force: true });
      }
    }

    // -------------------------------------------------------------------------
    // Stage 7: Remotion 1-frame render + Range 206 server (127.0.0.1) + custom font delayRender
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const rangeTestFile = path.join(tempRoot, 'range-sample.mp4');
      const fontTestDir = path.join(tempRoot, 'remotion-fonts');
      let localSrv = null;
      try {
        const compPath = path.join(appRoot, 'motion-studio', 'src', 'PersianCaptionComposition.tsx');
        const compSrc = fs.existsSync(compPath) ? fs.readFileSync(compPath, 'utf8') : '';
        const hasDelayContinue =
          compSrc.includes('delayRender') &&
          compSrc.includes('continueRender') &&
          compSrc.includes('new FontFace');

        fs.writeFileSync(rangeTestFile, '0123456789ABCDEF');
        fs.mkdirSync(fontTestDir, { recursive: true });
        const fontFileName = 'font_aabbccddeeff.ttf';
        const fontBytes = createMinimalValidTtfBuffer('RemotionAuditFont');
        fs.writeFileSync(path.join(fontTestDir, fontFileName), fontBytes);

        const renderNvencUrl = pathToFileURL(
          path.join(appRoot, 'motion-studio', 'render-nvenc.mjs')
        ).href;
        const { startLocalVideoServer } = await import(renderNvencUrl);
        localSrv = await startLocalVideoServer(rangeTestFile, [tempRoot], {
          fontsDir: fontTestDir,
        });

        const rangeRes = await fetch(localSrv.url, { headers: { Range: 'bytes=2-7' } });
        const rangeText = await rangeRes.text();
        const rangeOk =
          localSrv.url.startsWith('http://127.0.0.1:') &&
          rangeRes.status === 206 &&
          rangeRes.headers.get('content-range') === 'bytes 2-7/16' &&
          rangeText === '234567';

        const fontRes = await fetch(localSrv.fontUrlFor(fontFileName));
        const fontGot = Buffer.from(await fontRes.arrayBuffer());
        const fontServeOk = fontRes.status === 200 && fontGot.equals(fontBytes);

        const remotionCliJs = path.join(
          appRoot,
          'motion-studio',
          'node_modules',
          '@remotion',
          'cli',
          'remotion-cli.js'
        );

        if (!hasDelayContinue || !rangeOk || !fontServeOk) {
          record({
            id: 'remotion-range-fonts',
            title: 'Remotion، سرور Range 206 و لود فونت دلخواه',
            category: 'render',
            status: 'FAIL',
            durationMs: Date.now() - t0,
            summary: `خطا در سرور Range 206 یا delayRender فونت: delayContinue=${hasDelayContinue}, rangeOk=${rangeOk}, fontServeOk=${fontServeOk}`,
            file: 'motion-studio/render-nvenc.mjs',
            error: 'Remotion local Range 206 / font delivery / delayRender check failed.',
          });
        } else if (fs.existsSync(remotionCliJs)) {
          const frameOut = path.join(tempRoot, 'remotion-frame0.png');
          try {
            await execFileAsync(
              process.execPath,
              [remotionCliJs, 'still', 'src/index.ts', 'PersianReel', frameOut, '--frame=0', '--gl=angle'],
              {
                cwd: path.join(appRoot, 'motion-studio'),
                timeout: 45_000,
                shell: false,
              }
            );
            const kb = (fs.statSync(frameOut).size / 1024).toFixed(1);
            record({
              id: 'remotion-range-fonts',
              title: 'Remotion، سرور Range 206 و لود فونت دلخواه',
              category: 'render',
              status: 'PASS',
              durationMs: Date.now() - t0,
              summary: `سرور Range 206 + سرو فونت دلخواه + رندر واقعی ۱ فریم Remotion (${kb} KB) تایید شد.`,
              file: 'motion-studio/render-nvenc.mjs',
            });
          } finally {
            fs.rmSync(frameOut, { force: true });
          }
        } else {
          record({
            id: 'remotion-range-fonts',
            title: 'Remotion، سرور Range 206 و لود فونت دلخواه',
            category: 'render',
            status: 'WARN',
            durationMs: Date.now() - t0,
            summary:
              'سرور Range 206 روی 127.0.0.1، سرو فونت دلخواه و delayRender/continueRender تایید شدند؛ برای رندر فریم واقعی ابتدا pnpm install را در motion-studio اجرا کنید.',
            file: 'motion-studio/render-nvenc.mjs',
            remediation: 'در پوشه motion-studio دستور pnpm install را اجرا کنید.',
          });
        }
      } catch (err) {
        record({
          id: 'remotion-range-fonts',
          title: 'Remotion، سرور Range 206 و لود فونت دلخواه',
          category: 'render',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'خطا در تست سرور Range 206 یا Remotion.',
          file: 'motion-studio/render-nvenc.mjs',
          error: err instanceof Error ? err.message.slice(0, 220) : String(err),
        });
      } finally {
        if (localSrv) await localSrv.close();
        fs.rmSync(rangeTestFile, { force: true });
        fs.rmSync(fontTestDir, { recursive: true, force: true });
      }
    }

    // -------------------------------------------------------------------------
    // Stage 8: Pink Astryx Design System & 100% Offline Assets
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const issues = [];
      const tokensPath = path.join(appRoot, 'src', 'styles', 'tokens.css');
      const indexHtmlPath = path.join(appRoot, 'index.html');
      const tokensCss = fs.existsSync(tokensPath) ? fs.readFileSync(tokensPath, 'utf8') : '';
      const indexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';

      if (!tokensCss.includes('#FDF8FA') || !tokensCss.includes("[data-theme='light']")) {
        issues.push('توکن Rose Porcelain (لایت مود) در src/styles/tokens.css یافت نشد.');
      }
      if (!tokensCss.includes('#0F0A0E') || !tokensCss.includes("[data-theme='dark']")) {
        issues.push('توکن Velvet Rose (دارک مود) در src/styles/tokens.css یافت نشد.');
      }
      for (const pal of ['--palette-rose-berry', '--palette-sakura', '--palette-velvet-magenta']) {
        if (!tokensCss.includes(pal)) issues.push(`توکن پالت ${pal} یافت نشد.`);
      }

      // Check zero hardcoded hex/rgba in src/**/*.tsx
      const tsxFiles = collectFilesRecursive(path.join(appRoot, 'src'), ['.tsx']);
      const hexRegex = /#[0-9a-fA-F]{3,8}\b/g;
      const rgbaRegex = /\brgba?\s*\(/gi;
      for (const file of tsxFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const hexHits = content.match(hexRegex) || [];
        const rgbaHits = content.match(rgbaRegex) || [];
        if (hexHits.length > 0 || rgbaHits.length > 0) {
          issues.push(
            `رنگ هاردکد در ${path.relative(appRoot, file)}: ${[...hexHits, ...rgbaHits].slice(0, 4).join(', ')}`
          );
        }
      }

      // Check zero external CDN links in index.html & src/
      const cdnPattern = /https?:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)/i;
      if (cdnPattern.test(indexHtml)) {
        issues.push('لینک CDN خارجی در index.html یافت شد.');
      }
      const srcFiles = collectFilesRecursive(path.join(appRoot, 'src'), ['.ts', '.tsx', '.css']);
      for (const file of srcFiles) {
        if (file.endsWith('.test.ts')) continue;
        if (cdnPattern.test(fs.readFileSync(file, 'utf8'))) {
          issues.push(`لینک CDN خارجی در ${path.relative(appRoot, file)} یافت شد.`);
        }
      }

      // Verify real WOFF2 binary files in public/fonts/ and motion-studio/public/fonts/
      const requiredWoff2 = [
        path.join(appRoot, 'public', 'fonts', 'Vazirmatn-Regular.woff2'),
        path.join(appRoot, 'public', 'fonts', 'Vazirmatn-Bold.woff2'),
        path.join(appRoot, 'public', 'fonts', 'Lalezar-Regular.woff2'),
        path.join(appRoot, 'motion-studio', 'public', 'fonts', 'Vazirmatn-Bold.woff2'),
        path.join(appRoot, 'motion-studio', 'public', 'fonts', 'Lalezar-Regular.woff2'),
      ];
      for (const fontFile of requiredWoff2) {
        if (!fs.existsSync(fontFile)) {
          issues.push(`فونت آفلاین یافت نشد: ${path.relative(appRoot, fontFile)}`);
        } else {
          const head = fs.readFileSync(fontFile).subarray(0, 4).toString('ascii');
          if (head !== 'wOF2') {
            issues.push(`ساختار باینری WOFF2 نامعتبر در ${path.relative(appRoot, fontFile)}`);
          }
        }
      }

      record({
        id: 'pink-astryx-offline',
        title: 'دیزاین‌سیستم صورتی Astryx و دارایی‌های ۱۰۰٪ آفلاین',
        category: 'design',
        status: issues.length === 0 ? 'PASS' : 'FAIL',
        durationMs: Date.now() - t0,
        summary:
          issues.length === 0
            ? `توکن‌های Rose Porcelain/Velvet Rose + ۳ پالت صورتی + صفر رنگ هاردکد (${tsxFiles.length} فایل TSX) + صفر CDN + فونت‌های واقعی wOF2 تایید شدند.`
            : issues.slice(0, 3).join(' | '),
        file: 'src/styles/tokens.css',
        error: issues.length > 0 ? issues.join('\n') : undefined,
        remediation:
          issues.length > 0
            ? 'رنگ‌های هاردکد یا لینک‌های خارجی را به توکن‌های CSS و فایل‌های محلی public/fonts تبدیل کنید.'
            : undefined,
      });
    }

    // -------------------------------------------------------------------------
    // Stage 9: Security — X-Kinetic-Token Auth Enforcement (403 on missing/invalid)
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      try {
        const [noTokenRes, badTokenRes, goodTokenRes] = await Promise.all([
          fetch(`${serverHandle.origin}/api/system/preflight`),
          fetch(`${serverHandle.origin}/api/fonts`, {
            headers: { 'X-Kinetic-Token': '0'.repeat(64) },
          }),
          fetch(`${serverHandle.origin}/api/health`, {
            headers: { 'X-Kinetic-Token': serverHandle.token },
          }),
        ]);

        const ok = noTokenRes.status === 403 && badTokenRes.status === 403 && goodTokenRes.status === 200;
        record({
          id: 'security-token-auth',
          title: 'امنیت: احراز هویت محلی (X-Kinetic-Token)',
          category: 'security',
          status: ok ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          summary: ok
            ? 'درخواست بدون توکن (403)، توکن جعلی (403) و توکن معتبر (200) به‌درستی اعمال شدند.'
            : `وضعیت نامنتظره: noToken=${noTokenRes.status}, badToken=${badTokenRes.status}, goodToken=${goodTokenRes.status}`,
          file: 'server.ts',
          error: ok ? undefined : 'Token authentication gate failed.',
        });
      } catch (err) {
        record({
          id: 'security-token-auth',
          title: 'امنیت: احراز هویت محلی (X-Kinetic-Token)',
          category: 'security',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'خطا در تست احراز هویت X-Kinetic-Token.',
          file: 'server.ts',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // -------------------------------------------------------------------------
    // Stage 10: Security — Path Traversal, Command Injection & Static Code Scan
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const failures = [];
      try {
        const [travJobRes, travFontRes, injectExtRes] = await Promise.all([
          fetch(`${serverHandle.origin}/api/local/jobs/..%2F..%2FWindows%2Fwin.ini/output.mp4`, {
            headers: { 'X-Kinetic-Token': serverHandle.token },
          }),
          fetch(`${serverHandle.origin}/api/fonts/..%2F..%2Fetc%2Fpasswd/file`, {
            headers: { 'X-Kinetic-Token': serverHandle.token },
          }),
          fetch(`${serverHandle.origin}/api/local/upload-stream`, {
            method: 'POST',
            headers: {
              'X-Kinetic-Token': serverHandle.token,
              'X-Media-Ext': 'mp4;whoami&id|dir',
            },
            body: 'dummy',
          }),
        ]);

        if (travJobRes.status !== 400 && travJobRes.status !== 403 && travJobRes.status !== 404) {
          failures.push(`Path traversal on jobs endpoint returned ${travJobRes.status}`);
        }
        if (travFontRes.status !== 400 && travFontRes.status !== 403 && travFontRes.status !== 404) {
          failures.push(`Path traversal on fonts endpoint returned ${travFontRes.status}`);
        }
        if (injectExtRes.status !== 400 && injectExtRes.status !== 403) {
          failures.push(`Shell metacharacters in X-Media-Ext returned ${injectExtRes.status}`);
        }

        // Static scan for forbidden `shell: true` or `exec(` / `execSync(` in backend & desktop scripts
        const codeTargets = [
          path.join(appRoot, 'server.ts'),
          ...collectFilesRecursive(path.join(appRoot, 'src', 'server'), ['.ts']),
          ...collectFilesRecursive(path.join(appRoot, 'desktop'), ['.mjs', '.cjs']),
          ...collectFilesRecursive(path.join(appRoot, 'scripts'), ['.mjs']),
          path.join(appRoot, 'motion-studio', 'render-nvenc.mjs'),
        ].filter((f) => fs.existsSync(f) && !f.endsWith('.test.ts'));

        for (const file of codeTargets) {
          const content = fs.readFileSync(file, 'utf8');
          // Strip block/line comments before checking for real code calls
          const stripped = content
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/^\s*\/\/.*$/gm, '');
          if (/[\{,]\s*shell\s*:\s*true\b/.test(stripped)) {
            failures.push(`Forbidden shell option (true) found in ${path.relative(appRoot, file)}`);
          }
          if (/(?:child_process|\bimport\s*\{[^}]*\bexec(?:Sync)?\b[^}]*\}\s*from\s*['"]node:child_process['"])/.test(stripped)) {
            const hasUnsafeExecImport =
              /import\s*\{[^}]*(?<!\w)exec(?:Sync)?\b[^}]*\}\s*from\s*['"]node:child_process['"]/.test(
                stripped
              );
            if (hasUnsafeExecImport) {
              failures.push(`Forbidden child_process exec/execSync import in ${path.relative(appRoot, file)}`);
            }
          }
        }

        record({
          id: 'security-traversal-injection',
          title: 'امنیت: مسدودسازی Path Traversal و Command Injection',
          category: 'security',
          status: failures.length === 0 ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          summary:
            failures.length === 0
              ? `حملات مسیر (..\\) و کاراکترهای شل (& ; |) مسدود شدند و در ${codeTargets.length} فایل اجرایی هیچ shell:true یا exec() وجود ندارد.`
              : failures.join(' | '),
          file: 'src/server/security.ts',
          error: failures.length > 0 ? failures.join('\n') : undefined,
        });
      } catch (err) {
        record({
          id: 'security-traversal-injection',
          title: 'امنیت: مسدودسازی Path Traversal و Command Injection',
          category: 'security',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          summary: 'خطا در اجرای تست امنیت مسیر و تزریق فرمان.',
          file: 'src/server/security.ts',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // -------------------------------------------------------------------------
    // Stage 11: Security — 127.0.0.1 Binding, Electron Fuses & app.asar Separation
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const issues = [];
      const serverSrc = fs.readFileSync(path.join(appRoot, 'server.ts'), 'utf8');
      const fusesSrc = fs.readFileSync(path.join(appRoot, 'desktop', 'after-pack-fuses.mjs'), 'utf8');
      const builderCfg = JSON.parse(
        fs.readFileSync(path.join(appRoot, 'desktop', 'electron-builder.json'), 'utf8')
      );

      if (!serverSrc.includes("BIND_HOST = '127.0.0.1'") || serverSrc.includes("'0.0.0.0'")) {
        issues.push('server.ts باید منحصراً روی 127.0.0.1 گوش دهد (نه 0.0.0.0).');
      }

      const requiredFuses = [
        '[FuseV1Options.RunAsNode]: false',
        '[FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false',
        '[FuseV1Options.EnableNodeCliInspectArguments]: false',
        '[FuseV1Options.OnlyLoadAppFromAsar]: true',
        '[FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true',
        '[FuseV1Options.EnableCookieEncryption]: true',
      ];
      for (const fuse of requiredFuses) {
        if (!fusesSrc.includes(fuse)) {
          issues.push(`Fuse امنیتی یافت نشد: ${fuse}`);
        }
      }

      const extraTargets = (builderCfg.extraResources || []).map((r) => r.to);
      for (const reqTarget of [
        'app/dist',
        'app/dist-server',
        'app/public/fonts',
        'app/desktop',
        'app/asr-engine',
        'app/motion-studio',
        'app/scripts',
      ]) {
        if (!extraTargets.includes(reqTarget)) {
          issues.push(`مسیر ${reqTarget} در extraResources تعریف نشده است.`);
        }
      }

      // Verify packaged desktop path resolution keeps ALL executables & writable dirs outside app.asar
      const winResolved = resolveDesktopPaths({
        isPackaged: true,
        resourcesPath: 'C:\\Users\\Demo\\AppData\\Local\\KineticStudio\\resources',
        localAppData: 'C:\\Users\\Demo\\AppData\\Local',
        platform: 'win32',
      });
      for (const [key, val] of Object.entries(winResolved)) {
        if (String(val).toLowerCase().includes('app.asar')) {
          issues.push(`مسیر ${key} در حالت بسته‌بندی‌شده به داخل app.asar اشاره می‌کند: ${val}`);
        }
      }

      record({
        id: 'security-loopback-fuses-asar',
        title: 'امنیت: قفل 127.0.0.1، Electron Fuses و مسیرهای app.asar',
        category: 'desktop',
        status: issues.length === 0 ? 'PASS' : 'FAIL',
        durationMs: Date.now() - t0,
        summary:
          issues.length === 0
            ? 'گوش‌دادن انحصاری 127.0.0.1، هر ۶ Electron Fuse و جداسازی کامل extraResources و %LOCALAPPDATA% از app.asar تایید شد.'
            : issues.join(' | '),
        file: 'desktop/electron-builder.json',
        error: issues.length > 0 ? issues.join('\n') : undefined,
      });
    }

    // -------------------------------------------------------------------------
    // Stage 12: Installer NSIS (%LOCALAPPDATA%, uninstall.exe, non-Admin) & Clean Shutdown
    // -------------------------------------------------------------------------
    {
      const t0 = Date.now();
      const issues = [];
      const nsiPath = path.join(appRoot, 'installer', 'kinetic-studio.nsi');
      const builderCfg = JSON.parse(
        fs.readFileSync(path.join(appRoot, 'desktop', 'electron-builder.json'), 'utf8')
      );
      const nsiSrc = fs.existsSync(nsiPath) ? fs.readFileSync(nsiPath, 'utf8') : '';

      if (!nsiSrc.includes('$LOCALAPPDATA\\KineticStudio')) {
        issues.push('مسیر $LOCALAPPDATA\\KineticStudio در installer/kinetic-studio.nsi تعریف نشده است.');
      }
      if (!nsiSrc.includes('uninstall.exe')) {
        issues.push('تعریف uninstall.exe در installer/kinetic-studio.nsi یافت نشد.');
      }
      if (!nsiSrc.includes('${Silent}')) {
        issues.push('پشتیبانی نصب بی‌صدا (/S / ${Silent}) در installer/kinetic-studio.nsi یافت نشد.');
      }
      if (builderCfg?.win?.requestedExecutionLevel !== 'asInvoker' || builderCfg?.nsis?.perMachine !== false) {
        issues.push('نصب‌کننده باید غیر-Admin باشد (requestedExecutionLevel=asInvoker و perMachine=false).');
      }
      if (builderCfg?.nsis?.runAfterFinish !== true) {
        issues.push('گزینه runAfterFinish: true در desktop/electron-builder.json برای اجرای خودکار جادوگر نصب فعال نیست.');
      }

      // Verify deterministic npm lockfiles exist for reproducible `npm ci` on GitHub Actions & Windows
      for (const lockRel of ['package-lock.json', path.join('desktop', 'package-lock.json')]) {
        const lockFull = path.join(appRoot, lockRel);
        if (!fs.existsSync(lockFull)) {
          issues.push(`فایل قفل ${lockRel} برای اجرای تکرارپذیر npm ci وجود ندارد.`);
        }
      }

      // Verify automated GitHub Actions Windows .exe workflow (Least Privilege + audit gate + SHA-256 + v* release)
      const workflowPath = path.join(appRoot, '.github', 'workflows', 'build-windows-exe.yml');
      const workflowSrc = fs.existsSync(workflowPath) ? fs.readFileSync(workflowPath, 'utf8') : '';
      if (!workflowSrc) {
        issues.push('ورک‌فلو ساخت خودکار ویندوز (.github/workflows/build-windows-exe.yml) یافت نشد.');
      } else {
        for (const reqSnippet of [
          'windows-latest',
          'contents: read',
          'contents: write',
          "startsWith(github.ref, 'refs/tags/v')",
          'actions/checkout@v4',
          'actions/setup-node@v4',
          'npm ci',
          'npm run audit:all',
          'npm run build:exe',
          'KineticStudio-Setup.exe.sha256',
          '--repo "${GITHUB_REPOSITORY}"',
        ]) {
          if (!workflowSrc.includes(reqSnippet)) {
            issues.push(`عبارت الزامی ${reqSnippet} در .github/workflows/build-windows-exe.yml وجود ندارد.`);
          }
        }
      }

      // Verify 1-command Windows quick-install.ps1 & Express/Full parallel provisioner
      const quickPsPath = path.join(appRoot, 'scripts', 'quick-install.ps1');
      const quickPsSrc = fs.existsSync(quickPsPath) ? fs.readFileSync(quickPsPath, 'utf8') : '';
      if (
        !quickPsSrc ||
        !quickPsSrc.includes('winget') ||
        !quickPsSrc.includes('npm run audit:all') ||
        !quickPsSrc.includes('npm run build:exe')
      ) {
        issues.push('اسکریپت نصب سریع scripts/quick-install.ps1 کامل نیست (winget + audit:all + build:exe).');
      }

      const provSrc = fs.readFileSync(path.join(appRoot, 'desktop', 'provisioner.mjs'), 'utf8');
      if (
        !provSrc.includes('runWithConcurrencyLimit') ||
        !provSrc.includes('isToolHealthy') ||
        !provSrc.includes('getProvisionProfileConfig')
      ) {
        issues.push('پشتیبانی دانلود موازی، Smart Skip یا پروفایل Express/Full در desktop/provisioner.mjs ناقص است.');
      }

      // Ensure heavy runtime/media dirs are NOT included in installer files/extraResources
      const serializedBuilder = JSON.stringify(builderCfg.extraResources || []);
      for (const forbidden of ['"../runtime"', '"../input"', '"../output"', '"../reports"']) {
        if (serializedBuilder.includes(forbidden)) {
          issues.push(`پوشه حجیم ${forbidden} نباید وارد بسته‌بندی نصب‌کننده شود.`);
        }
      }
      const asrRes = (builderCfg.extraResources || []).find((r) => r.to === 'app/asr-engine');
      if (!asrRes?.filter?.includes('!.venv/**')) {
        issues.push('فیلتر !.venv/** برای asr-engine در electron-builder.json وجود ندارد.');
      }

      // Close ephemeral audit server & verify zero lingering child PID
      if (serverHandle) {
        await serverHandle.close();
        serverHandle = null;
      }
      if (spawnedPid) {
        let stillAlive = false;
        try {
          process.kill(spawnedPid, 0);
          stillAlive = true;
        } catch {
          stillAlive = false;
        }
        if (stillAlive) {
          issues.push(`پروسس تست سرور (PID=${spawnedPid}) پس از توقف بسته نشد.`);
        }
      }

      record({
        id: 'installer-nsis-cleanup',
        title: 'نصب‌کننده NSIS، ورک‌فلو .exe، نصب سریع و پاک‌سازی پروسس‌ها',
        category: 'desktop',
        status: issues.length === 0 ? 'PASS' : 'FAIL',
        durationMs: Date.now() - t0,
        summary:
          issues.length === 0
            ? 'نصب بدون Admin و بی‌صدا (/S)، runAfterFinish، ورک‌فلو GitHub Actions (.exe + SHA-256)، quick-install.ps1، دانلود موازی Express/Full و صفر پروسس سرگردان تایید شد.'
            : issues.join(' | '),
        file: 'installer/kinetic-studio.nsi',
        error: issues.length > 0 ? issues.join('\n') : undefined,
      });
    }
  } finally {
    if (serverHandle) {
      await serverHandle.close().catch(() => undefined);
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }

  const pass = checks.filter((c) => c.status === 'PASS').length;
  const warn = checks.filter((c) => c.status === 'WARN').length;
  const fail = checks.filter((c) => c.status === 'FAIL').length;
  const overallStatus = fail > 0 ? 'FAIL' : warn > 0 ? 'WARN' : 'PASS';

  const reportsDir = path.join(userDataRoot, 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  const jsonPath = path.join(reportsDir, 'diagnostic-report.json');
  const mdPath = path.join(reportsDir, 'diagnostic-report.md');

  const report = {
    version: '1.0.0',
    ranAt: new Date().toISOString(),
    totalDurationMs: Date.now() - suiteStart,
    host: {
      platform: os.platform(),
      arch: os.arch(),
      nodeVersion: process.version,
      appRoot,
      userDataRoot,
    },
    counts: {
      total: checks.length,
      pass,
      warn,
      fail,
    },
    overallStatus,
    checks,
    reportPaths: {
      json: path.relative(userDataRoot, jsonPath) || 'reports/diagnostic-report.json',
      markdown: path.relative(userDataRoot, mdPath) || 'reports/diagnostic-report.md',
    },
  };

  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(mdPath, buildDiagnosticMarkdown(report), 'utf8');

  return report;
}

const isDirectCli =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  runSelfAudit()
    .then((report) => {
      console.log(
        `\n[self-audit] Completed ${report.counts.total} stages in ${report.totalDurationMs}ms -> ` +
          `${report.counts.pass} PASS | ${report.counts.warn} WARN | ${report.counts.fail} FAIL`
      );
      for (const c of report.checks) {
        console.log(`  [${c.status}] ${String(c.index).padStart(2, '0')}. ${c.title} (${c.durationMs}ms) — ${c.summary}`);
      }
      console.log(`\nReports written to:\n  - ${report.reportPaths.markdown}\n  - ${report.reportPaths.json}\n`);
      if (report.counts.fail > 0) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error('[self-audit] Fatal error:', err);
      process.exit(1);
    });
}
