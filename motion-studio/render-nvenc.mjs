#!/usr/bin/env node
/**
 * Zero-double-encoding Remotion + NVIDIA NVENC render pipeline for ASUS ROG Strix G16 (G614JU).
 *
 * Security & Reliability Hardening:
 * 1. Strictly binds the ephemeral HTTP 206 Range server to 127.0.0.1 with Host validation,
 *    a per-render 128-bit random URL token, media extension allowlist, and path confinement.
 * 2. Zero Command Injection: Every subprocess uses `spawnSync`/`execFileSync` with `shell: false`
 *    and executes `@remotion/cli/remotion-cli.js` directly via `process.execPath` (no `npx.cmd`).
 * 3. Validates input video containers via `ffprobe` before streaming or rendering.
 * 4. Zero Double Encoding: Lossless CRF 0 intermediate -> single h264_nvenc delivery pass (`-c:a copy`),
 *    or single-pass CRF 18 when `--single-pass` is requested or no NVIDIA GPU is present.
 */

import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
};

const ALLOWED_COMPOSITIONS = new Set(['PersianReel', 'PersianSquare', 'PersianWide']);

function getArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('--')) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

/**
 * Ensures `targetPath` resides strictly inside one of the allowed base directories
 * (defeating `..` path traversal and symlink escapes).
 */
export function assertConfinedVideoPath(videoFilePath, allowedRoots) {
  if (!videoFilePath || typeof videoFilePath !== 'string' || videoFilePath.includes('\0')) {
    throw new Error('Invalid video path.');
  }
  const resolved = path.resolve(videoFilePath);
  const ext = path.extname(resolved).toLowerCase();
  if (!MIME_BY_EXT[ext]) {
    throw new Error(`Unsupported video extension: ${ext || '(none)'}`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`Source video not found: ${resolved}`);
  }
  const realTarget = fs.realpathSync(resolved);
  const roots =
    Array.isArray(allowedRoots) && allowedRoots.length > 0
      ? allowedRoots
      : [
          path.join(REPO_ROOT, 'input'),
          path.join(REPO_ROOT, 'output'),
          path.join(REPO_ROOT, 'temp'),
          os.tmpdir(),
        ];

  const insideAllowed = roots.some((root) => {
    const resolvedRoot = path.resolve(root);
    const realRoot = fs.existsSync(resolvedRoot) ? fs.realpathSync(resolvedRoot) : resolvedRoot;
    return realTarget === realRoot || realTarget.startsWith(realRoot + path.sep);
  });

  if (!insideAllowed) {
    throw new Error('Source video path is outside allowed input/output/temp directories.');
  }

  return { resolved: realTarget, ext };
}

export function hasRealNvidiaNvenc(ffmpegBin) {
  const smi = spawnSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], {
    encoding: 'utf8',
    timeout: 2500,
    shell: false,
  });
  if (smi.status !== 0 || !(smi.stdout || '').trim()) {
    return false;
  }
  const res = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], {
    encoding: 'utf8',
    timeout: 2500,
    shell: false,
  });
  return res.status === 0 && /h264_nvenc/.test(res.stdout || '');
}

export function probeVideoDurationSec(videoPath, ffprobeBin = 'ffprobe') {
  const res = spawnSync(
    ffprobeBin,
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      videoPath,
    ],
    { encoding: 'utf8', timeout: 5000, shell: false }
  );
  if (res.status === 0) {
    const val = Number.parseFloat((res.stdout || '').trim());
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

/**
 * Pure planner that guarantees zero generational double-encoding:
 * - nvencLosslessPipe=true: Remotion outputs lossless CRF 0 ultrafast -> single lossy h264_nvenc pass (-c:a copy)
 * - nvencLosslessPipe=false: Remotion outputs single-pass CRF 18 directly to finalOutput
 */
export function buildRemotionAndNvencPlan({
  composition,
  propsFile,
  finalOutput,
  concurrency,
  useNvenc,
  singlePass,
}) {
  const safeComposition = ALLOWED_COMPOSITIONS.has(composition) ? composition : 'PersianReel';
  const safeConcurrency = Math.max(1, Math.min(4, Number(concurrency) || 2));
  const nvencLosslessPipe = Boolean(useNvenc && !singlePass);
  const remotionTarget = nvencLosslessPipe ? `${finalOutput}.lossless.mkv` : finalOutput;

  const remotionArgs = [
    'render',
    'src/index.ts',
    safeComposition,
    remotionTarget,
    `--props=${propsFile}`,
    `--concurrency=${safeConcurrency}`,
    '--codec=h264',
    '--gl=angle',
    '--hardware-acceleration=if-possible',
    ...(nvencLosslessPipe
      ? ['--crf=0', '--x264-preset=ultrafast']
      : ['--crf=18', '--x264-preset=fast']),
  ];

  const nvencArgs = nvencLosslessPipe
    ? [
        '-y',
        '-i',
        remotionTarget,
        '-c:v',
        'h264_nvenc',
        '-preset',
        'p5',
        '-rc',
        'vbr',
        '-cq',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        finalOutput,
      ]
    : null;

  return {
    nvencLosslessPipe,
    remotionTarget,
    remotionArgs,
    nvencArgs,
  };
}

const FONT_MIME_BY_EXT = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
};

/**
 * Starts a hardened, zero-copy ephemeral HTTP byte-range server bound strictly to 127.0.0.1
 * with path confinement, Host header verification, and a per-render random route token.
 * Optionally serves confined user-uploaded custom font files under `/f/<secret>/<filename>`.
 */
export function startLocalVideoServer(videoFilePath, allowedRoots, options = {}) {
  const hasVideo = Boolean(videoFilePath);
  const videoMeta = hasVideo ? assertConfinedVideoPath(videoFilePath, allowedRoots) : null;
  const stat = videoMeta ? fs.statSync(videoMeta.resolved) : null;
  const contentType = videoMeta ? MIME_BY_EXT[videoMeta.ext] || 'application/octet-stream' : '';
  const sessionSecret = crypto.randomBytes(16).toString('hex');
  const routePath = videoMeta ? `/v/${sessionSecret}/source${videoMeta.ext}` : null;

  const fontsDir =
    options && typeof options.fontsDir === 'string' && fs.existsSync(options.fontsDir)
      ? fs.realpathSync(path.resolve(options.fontsDir))
      : null;
  const fontRoutePrefix = `/f/${sessionSecret}/`;

  return new Promise((resolvePromise, rejectPromise) => {
    const server = http.createServer((req, res) => {
      // Strict Host header validation (DNS Rebinding defense)
      const host = String(req.headers.host || '').toLowerCase();
      if (!/^127\.0\.0\.1:\d{1,5}$/.test(host) && !/^localhost:\d{1,5}$/.test(host)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end('Method Not Allowed');
        return;
      }

      const reqPath = (req.url || '/').split('?')[0];
      const securityHeaders = {
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      };

      // Custom font route (strictly confined to user-fonts directory + allowlisted extensions)
      if (fontsDir && reqPath.startsWith(fontRoutePrefix)) {
        const requestedName = path.basename(reqPath.slice(fontRoutePrefix.length));
        const fontExt = path.extname(requestedName).toLowerCase();
        if (!FONT_MIME_BY_EXT[fontExt] || !/^font_[a-f0-9]{12}\.(ttf|otf|woff2)$/.test(requestedName)) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const fontFullPath = path.resolve(fontsDir, requestedName);
        if (!fontFullPath.startsWith(fontsDir + path.sep) || !fs.existsSync(fontFullPath)) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const fStat = fs.statSync(fontFullPath);
        res.writeHead(200, {
          ...securityHeaders,
          'Content-Length': String(fStat.size),
          'Content-Type': FONT_MIME_BY_EXT[fontExt],
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(fontFullPath).pipe(res);
        return;
      }

      if (!videoMeta || !stat || reqPath !== routePath) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      const fileSize = stat.size;
      const rangeHeader = req.headers.range;

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.writeHead(416, { ...securityHeaders, 'Content-Range': `bytes */${fileSize}` });
          res.end();
          return;
        }
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2]
          ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
          : fileSize - 1;
        if (start >= fileSize || start > end) {
          res.writeHead(416, { ...securityHeaders, 'Content-Range': `bytes */${fileSize}` });
          res.end();
          return;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          ...securityHeaders,
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': contentType,
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(videoMeta.resolved, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        ...securityHeaders,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(fileSize),
        'Content-Type': contentType,
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(videoMeta.resolved).pipe(res);
    });

    server.on('error', rejectPromise);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolvePromise({
        url: routePath ? `http://127.0.0.1:${port}${routePath}` : '',
        fontUrlFor: (storedFilename) =>
          fontsDir ? `http://127.0.0.1:${port}${fontRoutePrefix}${storedFilename}` : '',
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

function findCustomFontInDir(fontsDir, customFontId, fontFamily) {
  if (!fontsDir || !fs.existsSync(fontsDir)) return null;
  const regPath = path.join(fontsDir, 'registry.json');
  if (!fs.existsSync(regPath)) return null;
  try {
    const entries = JSON.parse(fs.readFileSync(regPath, 'utf8'));
    if (!Array.isArray(entries)) return null;
    const match =
      (customFontId && entries.find((e) => e && e.id === customFontId)) ||
      entries.find((e) => e && e.fontFamily === fontFamily);
    if (match && typeof match.storedFilename === 'string') {
      return match;
    }
  } catch {
    // ignore corrupt registry
  }
  return null;
}

async function main() {
  const videoArg = getArg('--video');
  const captionsArg = getArg('--captions');
  const styleArg = getArg('--style');
  const fontsDirArg = getArg('--fonts-dir');
  const outputArg = getArg('--output', path.resolve(__dirname, '../output/kinetic-reel.mp4'));
  const composition = getArg('--composition', 'PersianReel');
  const concurrency = getArg('--concurrency', process.env.REMOTION_CONCURRENCY || '2');
  const singlePass = hasFlag('--single-pass');
  const ffmpegBin = process.env.FFMPEG_BIN || 'ffmpeg';
  const ffprobeBin = process.env.FFPROBE_BIN || 'ffprobe';

  if (!captionsArg || !fs.existsSync(captionsArg)) {
    console.error('Missing --captions <path/to/captions.json>');
    process.exit(1);
  }

  const captions = JSON.parse(fs.readFileSync(captionsArg, 'utf8'));
  const style =
    styleArg && fs.existsSync(styleArg) ? JSON.parse(fs.readFileSync(styleArg, 'utf8')) : {};

  const customFontEntry = findCustomFontInDir(fontsDirArg, style.customFontId, style.fontFamily);

  let videoServer = null;
  let videoUrl = '';
  let customFontUrl = '';
  let customFontFormat = '';
  let probedDurationSec = null;

  if (videoArg || customFontEntry) {
    videoServer = await startLocalVideoServer(videoArg || null, undefined, {
      fontsDir: fontsDirArg || undefined,
    });
    if (videoArg) {
      videoUrl = videoServer.url;
      probedDurationSec = probeVideoDurationSec(videoArg, ffprobeBin);
      if (!probedDurationSec) {
        await videoServer.close();
        console.error('Source video failed ffprobe validation.');
        process.exit(1);
      }
      console.log(`[motion-studio] Streaming local video without copy via ${videoUrl}`);
    }
    if (customFontEntry) {
      customFontUrl = videoServer.fontUrlFor(customFontEntry.storedFilename);
      customFontFormat = customFontEntry.format || 'ttf';
      console.log(`[motion-studio] Serving custom font "${customFontEntry.fontFamily}" via ${customFontUrl}`);
    }
  }

  const maxCaptionEndMs = captions.reduce((m, c) => Math.max(m, Number(c.endMs) || 0), 3000);
  const fps = Number(style.fps) || 30;
  const totalSec = probedDurationSec
    ? Math.max(probedDurationSec, (maxCaptionEndMs + 250) / 1000)
    : (maxCaptionEndMs + 500) / 1000;
  const durationInFrames = Math.max(fps * 2, Math.ceil(totalSec * fps));

  const publicDir = path.join(__dirname, 'public');
  fs.mkdirSync(publicDir, { recursive: true });
  const propsFile = path.join(publicDir, `props-${Date.now()}.json`);

  const propsPayload = {
    videoSrc: videoUrl,
    captions,
    preset: style.preset || 'kinetic-box',
    fontFamily: style.fontFamily || 'Vazirmatn',
    customFontUrl: customFontUrl || undefined,
    customFontFormat: customFontFormat || undefined,
    fontSize: Number(style.fontSize) || 64,
    verticalPosition: Number(style.verticalPosition) || 74,
    textColor: style.textColor || '#FDF2F8',
    activeColor: style.activeColor || '#F472B6',
    emphasisColor: style.emphasisColor || '#F43F8E',
    boxColor: style.boxColor || '#F472B6',
    activeScale: Number(style.activeScale) || 1.14,
    combineWithinMs: 950,
    durationInFrames,
    fps,
  };
  fs.writeFileSync(propsFile, JSON.stringify(propsPayload, null, 2), 'utf8');

  const finalOutput = path.resolve(outputArg);
  fs.mkdirSync(path.dirname(finalOutput), { recursive: true });

  const useNvenc = hasRealNvidiaNvenc(ffmpegBin);
  const plan = buildRemotionAndNvencPlan({
    composition,
    propsFile,
    finalOutput,
    concurrency,
    useNvenc,
    singlePass,
  });

  const remotionCliJs = path.join(
    __dirname,
    'node_modules',
    '@remotion',
    'cli',
    'remotion-cli.js'
  );
  if (!fs.existsSync(remotionCliJs)) {
    throw new Error('Remotion CLI is not installed in motion-studio/node_modules.');
  }

  try {
    console.log(
      `[motion-studio] Rendering ${composition} (${durationInFrames} frames @ ${fps}fps, concurrency=${concurrency}, mode=${
        plan.nvencLosslessPipe ? 'lossless->h264_nvenc' : 'single-pass-h264'
      })...`
    );

    // Execute Remotion JS CLI directly via Node (shell: false, immune to Windows .cmd shell injection)
    execFileSync(process.execPath, [remotionCliJs, ...plan.remotionArgs], {
      cwd: __dirname,
      stdio: 'inherit',
      shell: false,
    });

    if (plan.nvencLosslessPipe && plan.nvencArgs) {
      console.log(
        '[motion-studio] Encoding lossless intermediate via NVIDIA h264_nvenc (audio stream-copied)...'
      );
      execFileSync(ffmpegBin, plan.nvencArgs, { stdio: 'inherit', shell: false });
      fs.rmSync(plan.remotionTarget, { force: true });
    }

    console.log(`[motion-studio] Output ready -> ${finalOutput}`);
  } finally {
    fs.rmSync(propsFile, { force: true });
    if (plan.nvencLosslessPipe && fs.existsSync(plan.remotionTarget)) {
      fs.rmSync(plan.remotionTarget, { force: true });
    }
    if (videoServer) {
      await videoServer.close();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[motion-studio] Render failed:', err);
    process.exit(1);
  });
}
