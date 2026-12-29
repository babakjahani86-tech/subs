import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { LocalPreflightStatus } from '../types/subtitle';

const execFileAsync = promisify(execFile);

export function resolvePythonBinary(repoRoot: string): {
  pythonBin: string;
  venvPresent: boolean;
} {
  if (process.env.ASR_PYTHON_BIN && fs.existsSync(process.env.ASR_PYTHON_BIN)) {
    return { pythonBin: process.env.ASR_PYTHON_BIN, venvPresent: true };
  }
  const winVenv = path.join(repoRoot, 'asr-engine', '.venv', 'Scripts', 'python.exe');
  if (fs.existsSync(winVenv)) {
    return { pythonBin: winVenv, venvPresent: true };
  }
  const posixVenv = path.join(repoRoot, 'asr-engine', '.venv', 'bin', 'python');
  if (fs.existsSync(posixVenv)) {
    return { pythonBin: posixVenv, venvPresent: true };
  }
  return {
    pythonBin: process.platform === 'win32' ? 'python' : 'python3',
    venvPresent: false,
  };
}

export function resolveFfmpegBinary(): string {
  return process.env.FFMPEG_BIN?.trim() || 'ffmpeg';
}

export function escapeFfmpegFilterPath(filePath: string): string {
  // Escapes Windows drive colons and backslashes for FFmpeg libass filter syntax
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

export interface FfmpegRenderArgOptions {
  inputVideoPath: string | null;
  assSubtitlePath: string;
  outputMp4Path: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  useNvenc: boolean;
}

/**
 * Pure builder for server-side FFmpeg argument arrays (zero shell interpolation).
 * Uses NVIDIA h264_nvenc when available on RTX 4050, or libx264 fallback otherwise.
 */
export function buildFfmpegAssRenderArgs(opts: FfmpegRenderArgOptions): string[] {
  const escapedAss = escapeFfmpegFilterPath(opts.assSubtitlePath);
  const args: string[] = ['-y'];

  if (opts.inputVideoPath) {
    args.push('-i', opts.inputVideoPath);
    args.push(
      '-vf',
      `scale=${opts.width}:${opts.height}:force_original_aspect_ratio=increase,crop=${opts.width}:${opts.height},ass=${escapedAss}`
    );
  } else {
    // Studio solid dark backdrop when rendering demo project without an uploaded source video
    args.push(
      '-f',
      'lavfi',
      '-i',
      `color=c=0x0B0E14:s=${opts.width}x${opts.height}:d=${Math.max(1, opts.durationSec).toFixed(2)}:r=${opts.fps}`
    );
    args.push('-vf', `ass=${escapedAss}`);
  }

  if (opts.useNvenc) {
    args.push(
      '-c:v',
      'h264_nvenc',
      '-preset',
      'p5',
      '-rc',
      'vbr',
      '-cq',
      '19'
    );
  } else {
    args.push(
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p'
    );
  }

  if (opts.inputVideoPath) {
    args.push('-c:a', 'aac', '-b:a', '192k');
  } else {
    args.push('-an');
  }

  args.push('-movflags', '+faststart', opts.outputMp4Path);
  return args;
}

export function isValidJobId(jobId: string): boolean {
  return /^[a-zA-Z0-9_-]{4,48}$/.test(jobId);
}

/**
 * Probes real local hardware & toolchain capabilities (GPU, CUDA, FFmpeg NVENC/libass,
 * asr-engine Python venv, motion-studio Remotion, and .claude/skills).
 */
export function probeLocalEnvironment(repoRoot: string): LocalPreflightStatus {
  const systemRamGb = Number((os.totalmem() / (1024 ** 3)).toFixed(1));
  const ffmpegBin = resolveFfmpegBinary();

  // 1. GPU via nvidia-smi
  const smi = spawnSync(
    'nvidia-smi',
    ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'],
    { encoding: 'utf8', timeout: 2500 }
  );
  let gpu = { available: false, name: 'یافت نشد (محیط بدون GPU انویدیا)', vramMb: 0, driverVersion: '' };
  if (smi.status === 0 && smi.stdout.trim()) {
    const [name, vramStr, driver] = smi.stdout.trim().split('\n')[0].split(',').map((s) => s.trim());
    gpu = {
      available: true,
      name: name || 'NVIDIA GPU',
      vramMb: Number(vramStr) || 0,
      driverVersion: driver || '',
    };
  }

  // 2. CUDA via nvcc
  const nvcc = spawnSync('nvcc', ['--version'], { encoding: 'utf8', timeout: 2500 });
  let cuda = { available: false, version: '' };
  if (nvcc.status === 0) {
    const match = nvcc.stdout.match(/release\s+([\d.]+)/i);
    cuda = { available: true, version: match ? match[1] : 'installed' };
  }

  // 3. FFmpeg + h264_nvenc + libass
  const ffVer = spawnSync(ffmpegBin, ['-version'], { encoding: 'utf8', timeout: 2500 });
  let ffmpeg = { available: false, version: '', hasNvenc: false, hasLibass: false };
  if (ffVer.status === 0) {
    const firstLine = (ffVer.stdout || '').split('\n')[0] || '';
    const vMatch = firstLine.match(/ffmpeg version\s+([^\s]+)/i);
    const enc = spawnSync(ffmpegBin, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 2500 });
    const flt = spawnSync(ffmpegBin, ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 2500 });
    ffmpeg = {
      available: true,
      version: vMatch ? vMatch[1] : 'installed',
      hasNvenc: enc.status === 0 && /h264_nvenc/.test(enc.stdout || ''),
      hasLibass: flt.status === 0 && /\bass\b/.test(flt.stdout || ''),
    };
  }

  // 4. asr-engine Python venv & packages
  const pipelinePy = path.join(repoRoot, 'asr-engine', 'pipeline.py');
  const scriptPresent = fs.existsSync(pipelinePy);
  const { pythonBin, venvPresent } = resolvePythonBinary(repoRoot);
  let packagesReady = false;
  let cudaReady = false;
  let pyDetail = venvPresent
    ? 'محیط ایزوله asr-engine/.venv موجود است'
    : 'محیط asr-engine/.venv هنوز نصب نشده (اجرای scripts/setup-g614ju.ps1)';

  const pyProbe = spawnSync(
    pythonBin,
    [
      '-c',
      'import json, importlib.util; core=["torch","faster_whisper","whisperx"]; ok={p: importlib.util.find_spec(p) is not None for p in core}; hazm=importlib.util.find_spec("hazm") is not None; cuda=False\nif ok["torch"]:\n import torch; cuda=bool(torch.cuda.is_available())\nprint(json.dumps({"ok": ok, "hazm": hazm, "cuda": cuda}))',
    ],
    { encoding: 'utf8', timeout: 4000 }
  );
  if (pyProbe.status === 0 && pyProbe.stdout.trim()) {
    try {
      const parsed = JSON.parse(pyProbe.stdout.trim()) as {
        ok: Record<string, boolean>;
        hazm: boolean;
        cuda: boolean;
      };
      const missing = Object.entries(parsed.ok)
        .filter(([, present]) => !present)
        .map(([pkg]) => pkg);
      packagesReady = missing.length === 0;
      cudaReady = Boolean(parsed.cuda);
      const normNote = parsed.hazm ? 'Hazm فعال' : 'نرمال‌ساز داخلی فعال';
      pyDetail = packagesReady
        ? cudaReady
          ? `ASR و CUDA آماده اجرا هستند (${normNote})`
          : `پکیج‌های ASR نصب هستند اما PyTorch روی CPU است (${normNote})`
        : `پکیج‌های نصب‌نشده: ${missing.join(', ')}`;
    } catch {
      // keep default detail
    }
  }

  // 5. motion-studio Remotion
  const remotionConfigPresent = fs.existsSync(path.join(repoRoot, 'motion-studio', 'remotion.config.ts'));
  const remotionBinPosix = path.join(repoRoot, 'motion-studio', 'node_modules', '.bin', 'remotion');
  const remotionBinWin = path.join(repoRoot, 'motion-studio', 'node_modules', '.bin', 'remotion.cmd');
  const remotionInstalled = fs.existsSync(remotionBinPosix) || fs.existsSync(remotionBinWin);

  // 6. .claude/skills
  const skillsDir = path.join(repoRoot, '.claude', 'skills');
  let skillNames: string[] = [];
  if (fs.existsSync(skillsDir)) {
    skillNames = fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(skillsDir, d.name, 'SKILL.md')))
      .map((d) => d.name);
  }

  return {
    platform: `${os.platform()} (${os.arch()})`,
    systemRamGb,
    gpu,
    cuda,
    ffmpeg,
    asrEngine: {
      scriptPresent,
      pythonBin,
      venvPresent,
      packagesReady,
      cudaReady,
      detail: pyDetail,
    },
    motionStudio: {
      configPresent: remotionConfigPresent,
      remotionInstalled,
      recommendedConcurrency: systemRamGb <= 18 ? 2 : 4,
    },
    agentSkills: {
      count: skillNames.length,
      names: skillNames,
    },
    cloudFallbackConfigured: Boolean(process.env.GEMINI_API_KEY),
  };
}

export async function runLocalAsrSubprocess(params: {
  repoRoot: string;
  inputMediaPath: string;
  outputJsonPath: string;
  model?: string;
  computeType?: string;
  separateVocals?: boolean;
  realignTextPath?: string;
}): Promise<Array<{ text: string; startMs: number; endMs: number; confidence?: number; highlight?: boolean }>> {
  const { pythonBin } = resolvePythonBinary(params.repoRoot);
  const pipelineScript = path.join(params.repoRoot, 'asr-engine', 'pipeline.py');

  if (!fs.existsSync(pipelineScript)) {
    throw new Error('اسکریپت asr-engine/pipeline.py در ریشه مخزن یافت نشد.');
  }

  const args = [
    pipelineScript,
    '--input',
    params.inputMediaPath,
    '--output',
    params.outputJsonPath,
    '--model',
    params.model || process.env.ASR_WHISPER_MODEL || 'large-v3',
    '--ffmpeg',
    resolveFfmpegBinary(),
  ];

  if (params.computeType) {
    args.push('--compute-type', params.computeType);
  }
  if (params.separateVocals) {
    args.push('--separate-vocals');
  }
  if (params.realignTextPath) {
    args.push('--realign-text', params.realignTextPath);
  }

  await execFileAsync(pythonBin, args, {
    cwd: params.repoRoot,
    timeout: 10 * 60 * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });

  const raw = fs.readFileSync(params.outputJsonPath, 'utf8');
  return JSON.parse(raw);
}

export async function runServerFfmpegRender(
  args: string[]
): Promise<{ stderr: string }> {
  const ffmpegBin = resolveFfmpegBinary();
  const { stderr } = await execFileAsync(ffmpegBin, args, {
    timeout: 5 * 60 * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return { stderr };
}

export async function runServerRemotionRender(params: {
  repoRoot: string;
  videoPath: string | null;
  captionsJsonPath: string;
  styleJsonPath: string;
  outputMp4Path: string;
  composition: 'PersianReel' | 'PersianSquare' | 'PersianWide';
  concurrency: number;
}): Promise<void> {
  const scriptPath = path.join(params.repoRoot, 'motion-studio', 'render-nvenc.mjs');
  if (!fs.existsSync(scriptPath)) {
    throw new Error('فایل motion-studio/render-nvenc.mjs یافت نشد.');
  }

  const args = [
    scriptPath,
    '--captions',
    params.captionsJsonPath,
    '--style',
    params.styleJsonPath,
    '--output',
    params.outputMp4Path,
    '--composition',
    params.composition,
    '--concurrency',
    String(Math.max(1, Math.min(4, params.concurrency))),
  ];
  if (params.videoPath) {
    args.push('--video', params.videoPath);
  }

  await execFileAsync('node', args, {
    cwd: params.repoRoot,
    timeout: 10 * 60 * 1000,
    maxBuffer: 10 * 1024 * 1024,
  });
}
