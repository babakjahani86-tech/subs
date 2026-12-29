#!/usr/bin/env node
/**
 * Hardware-accelerated Remotion + NVIDIA NVENC render pipeline for ASUS ROG Strix G16 (G614JU).
 *
 * Step 1: Renders Remotion composition with safe 16GB RAM concurrency (--concurrency=2).
 * Step 2: Re-encodes final delivery stream via NVIDIA 8th-gen `h264_nvenc` (when available)
 *         for fast hardware delivery and low CPU fan thermal load.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getArg(flag, fallback = '') {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

function hasNvenc(ffmpegBin) {
  const res = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return res.status === 0 && /h264_nvenc/.test(res.stdout || '');
}

const videoArg = getArg('--video');
const captionsArg = getArg('--captions');
const styleArg = getArg('--style');
const outputArg = getArg('--output', path.resolve(__dirname, '../output/kinetic-reel.mp4'));
const composition = getArg('--composition', 'PersianReel');
const concurrency = getArg('--concurrency', process.env.REMOTION_CONCURRENCY || '2');
const ffmpegBin = process.env.FFMPEG_BIN || 'ffmpeg';

if (!captionsArg || !fs.existsSync(captionsArg)) {
  console.error('Missing --captions <path/to/captions.json>');
  process.exit(1);
}

const captions = JSON.parse(fs.readFileSync(captionsArg, 'utf8'));
const style = styleArg && fs.existsSync(styleArg) ? JSON.parse(fs.readFileSync(styleArg, 'utf8')) : {};

const publicDir = path.join(__dirname, 'public');
fs.mkdirSync(publicDir, { recursive: true });

let videoPublicName = '';
if (videoArg && fs.existsSync(videoArg)) {
  videoPublicName = `src-${Date.now()}${path.extname(videoArg)}`;
  fs.copyFileSync(videoArg, path.join(publicDir, videoPublicName));
}

const maxEndMs = captions.reduce((m, c) => Math.max(m, Number(c.endMs) || 0), 3000);
const fps = Number(style.fps) || 30;
const durationInFrames = Math.max(fps * 2, Math.ceil(((maxEndMs + 500) / 1000) * fps));

const propsFile = path.join(publicDir, `props-${Date.now()}.json`);
const propsPayload = {
  videoSrc: videoPublicName,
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
};
fs.writeFileSync(propsFile, JSON.stringify(propsPayload, null, 2), 'utf8');

const finalOutput = path.resolve(outputArg);
fs.mkdirSync(path.dirname(finalOutput), { recursive: true });
const useNvenc = hasNvenc(ffmpegBin);
const intermediateOutput = useNvenc ? `${finalOutput}.raw.mp4` : finalOutput;

try {
  console.log(
    `[motion-studio] Rendering ${composition} (${durationInFrames} frames @ ${fps}fps, concurrency=${concurrency})...`
  );
  execFileSync(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    [
      'remotion',
      'render',
      'src/index.ts',
      composition,
      intermediateOutput,
      `--props=${propsFile}`,
      `--concurrency=${concurrency}`,
      '--codec=h264',
      '--crf=18',
      '--gl=angle',
    ],
    { cwd: __dirname, stdio: 'inherit' }
  );

  if (useNvenc) {
    console.log('[motion-studio] Applying NVIDIA 8th-gen h264_nvenc final delivery pass...');
    execFileSync(
      ffmpegBin,
      [
        '-y',
        '-i',
        intermediateOutput,
        '-c:v',
        'h264_nvenc',
        '-preset',
        'p5',
        '-rc',
        'vbr',
        '-cq',
        '19',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        finalOutput,
      ],
      { stdio: 'inherit' }
    );
    fs.rmSync(intermediateOutput, { force: true });
  }

  console.log(`[motion-studio] Output ready -> ${finalOutput}`);
} finally {
  fs.rmSync(propsFile, { force: true });
  if (videoPublicName) {
    fs.rmSync(path.join(publicDir, videoPublicName), { force: true });
  }
}
