#!/usr/bin/env node
/**
 * Zero-double-encoding Remotion + NVIDIA NVENC render pipeline for ASUS ROG Strix G16 (G614JU).
 *
 * Fixes two common local Windows/Remotion pitfalls:
 * 1. Local video access: Serves `--video` via a zero-copy ephemeral HTTP byte-range server on
 *    127.0.0.1 (supporting HTTP 206 Partial Content for Chromium <OffthreadVideo>) instead of
 *    `file://` paths (blocked by Chromium) or duplicating multi-GB files into `public/`.
 * 2. Zero Double Encoding:
 *    - When NVIDIA `h264_nvenc` is available and `--single-pass` is NOT forced, Remotion writes a
 *      mathematically LOSSLESS ultra-fast intermediate (`--crf=0 --x264-preset=ultrafast`) and
 *      FFmpeg performs the single lossy hardware delivery encode (`h264_nvenc`, `-c:a copy`).
 *    - When `--single-pass` is specified or no NVIDIA GPU is present, Remotion writes the final
 *      MP4 in one single pass (`--codec=h264 --crf=18 --x264-preset=fast`) with no re-encode.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
};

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

export function hasRealNvidiaNvenc(ffmpegBin) {
  const smi = spawnSync('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], {
    encoding: 'utf8',
    timeout: 2500,
  });
  if (smi.status !== 0 || !(smi.stdout || '').trim()) {
    return false;
  }
  const res = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], {
    encoding: 'utf8',
    timeout: 2500,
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
    { encoding: 'utf8', timeout: 5000 }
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
  const nvencLosslessPipe = Boolean(useNvenc && !singlePass);
  const remotionTarget = nvencLosslessPipe ? `${finalOutput}.lossless.mkv` : finalOutput;

  const remotionArgs = [
    'remotion',
    'render',
    'src/index.ts',
    composition,
    remotionTarget,
    `--props=${propsFile}`,
    `--concurrency=${concurrency}`,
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

/**
 * Starts a zero-copy ephemeral HTTP byte-range server bound strictly to 127.0.0.1
 * so Remotion's Chromium <OffthreadVideo> can stream local Windows/Linux video files safely.
 */
export function startLocalVideoServer(videoFilePath) {
  const resolved = path.resolve(videoFilePath);
  const stat = fs.statSync(resolved);
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const routePath = `/source${ext || '.mp4'}`;

  return new Promise((resolvePromise, rejectPromise) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (reqPath !== routePath) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      const fileSize = stat.size;
      const rangeHeader = req.headers.range;

      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
          res.end();
          return;
        }
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
        if (start >= fileSize || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
          res.end();
          return;
        }
        const chunkSize = end - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': contentType,
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(resolved, { start, end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Accept-Ranges': 'bytes',
        'Content-Length': String(fileSize),
        'Content-Type': contentType,
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(resolved).pipe(res);
    });

    server.on('error', rejectPromise);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolvePromise({
        url: `http://127.0.0.1:${port}${routePath}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

async function main() {
  const videoArg = getArg('--video');
  const captionsArg = getArg('--captions');
  const styleArg = getArg('--style');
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

  let videoServer = null;
  let videoUrl = '';
  let probedDurationSec = null;

  if (videoArg) {
    if (!fs.existsSync(videoArg)) {
      console.error(`Source video not found: ${videoArg}`);
      process.exit(1);
    }
    videoServer = await startLocalVideoServer(videoArg);
    videoUrl = videoServer.url;
    probedDurationSec = probeVideoDurationSec(videoArg, ffprobeBin);
    console.log(`[motion-studio] Streaming local video without copy via ${videoUrl}`);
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
    fontSize: Number(style.fontSize) || 64,
    verticalPosition: Number(style.verticalPosition) || 74,
    textColor: style.textColor || '#F8FAFC',
    activeColor: style.activeColor || '#F59E0B',
    emphasisColor: style.emphasisColor || '#FB7185',
    boxColor: style.boxColor || '#F59E0B',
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

  try {
    console.log(
      `[motion-studio] Rendering ${composition} (${durationInFrames} frames @ ${fps}fps, concurrency=${concurrency}, mode=${plan.nvencLosslessPipe ? 'lossless->h264_nvenc' : 'single-pass-h264'})...`
    );

    execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', plan.remotionArgs, {
      cwd: __dirname,
      stdio: 'inherit',
    });

    if (plan.nvencLosslessPipe && plan.nvencArgs) {
      console.log('[motion-studio] Encoding lossless intermediate via NVIDIA h264_nvenc (audio stream-copied)...');
      execFileSync(ffmpegBin, plan.nvencArgs, { stdio: 'inherit' });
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
