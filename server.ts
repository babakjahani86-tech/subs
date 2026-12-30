import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  buildFfmpegAssRenderArgs,
  inspectRuntimeStatus,
  isValidJobId,
  probeLocalEnvironment,
  resolveFfprobeBinary,
  runLocalAsrSubprocess,
  runSelfTestSuite,
  runServerFfmpegRender,
  runServerRemotionRender,
} from './src/server/localBridge.ts';
import {
  buildStrictCspHeader,
  generateSessionToken,
  isAllowedHostHeader,
  isAllowedMediaExtension,
  isAllowedOriginHeader,
  resolveConfinedPath,
  validateHttpsDownloadUrl,
  verifyApiToken,
  verifyMediaWithFfprobe,
} from './src/server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env.NODE_ENV === 'production';
const isDesktop = process.env.KINETIC_DESKTOP === '1';
const BIND_HOST = '127.0.0.1';
const REQUESTED_PORT =
  process.env.PORT !== undefined && process.env.PORT !== ''
    ? Number(process.env.PORT)
    : 3000;

const APP_ROOT = process.env.KINETIC_APP_ROOT
  ? path.resolve(process.env.KINETIC_APP_ROOT)
  : __dirname;
const JOBS_ROOT = path.join(APP_ROOT, 'output', '.jobs');

// Per-run 256-bit cryptographic token (provided by Electron launcher or generated in-memory)
const SESSION_TOKEN =
  process.env.KINETIC_TOKEN && process.env.KINETIC_TOKEN.trim().length >= 32
    ? process.env.KINETIC_TOKEN.trim()
    : generateSessionToken();

// Optional cloud fallback client (never required for 100% local RTX 4050 workflow)
const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

interface WordPayload {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  confidence?: number;
  highlight?: boolean;
}

const TRANSCRIPTION_SCHEMA = {
  type: 'object',
  properties: {
    language: { type: 'string' },
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          startMs: { type: 'integer' },
          endMs: { type: 'integer' },
          confidence: { type: 'number' },
          highlight: { type: 'boolean' },
        },
        required: ['text', 'startMs', 'endMs'],
      },
    },
  },
  required: ['words'],
};

const NORMALIZE_SCHEMA = {
  type: 'object',
  properties: {
    words: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          text: { type: 'string' },
          highlight: { type: 'boolean' },
        },
        required: ['id', 'text'],
      },
    },
    notes: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: ['words'],
};

function injectTokenIntoHtml(html: string): string {
  return html.replace('__KINETIC_API_TOKEN__', SESSION_TOKEN);
}

export async function startKineticServer(): Promise<{
  server: http.Server;
  port: number;
  origin: string;
}> {
  const app = express();
  app.disable('x-powered-by');
  fs.mkdirSync(JOBS_ROOT, { recursive: true });

  const hostValidationOpts = {
    desktopOnly: isDesktop,
    appUrl: process.env.APP_URL,
  };

  // 1. Strict Host & Origin validation (DNS Rebinding + CSRF/CORS defense)
  app.use((req, res, next) => {
    if (!isAllowedHostHeader(req.headers.host, hostValidationOpts)) {
      return res.status(403).json({ error: 'Host header rejected.' });
    }

    const origin = req.headers.origin;
    if (origin) {
      if (!isAllowedOriginHeader(origin, hostValidationOpts)) {
        return res.status(403).json({ error: 'Cross-origin request rejected.' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Kinetic-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }

    // Security response headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (isProd || isDesktop) {
      res.setHeader(
        'Content-Security-Policy',
        buildStrictCspHeader({ isProd, desktopMode: isDesktop })
      );
    }

    return next();
  });

  // 2. Enforce 256-bit X-Kinetic-Token on ALL /api/* endpoints
  app.use('/api', (req, res, next) => {
    const provided = req.headers['x-kinetic-token'];
    if (!verifyApiToken(provided, SESSION_TOKEN)) {
      return res.status(403).json({
        error: 'دسترسی غیرمجاز: هدر امنیتی X-Kinetic-Token نامعتبر است.',
      });
    }
    return next();
  });

  app.use(express.json({ limit: '80mb' }));

  let activeServerOrigin = `http://127.0.0.1:${REQUESTED_PORT}`;

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      desktop: isDesktop,
      bindHost: BIND_HOST,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  /**
   * Real local hardware & toolchain preflight probe.
   */
  app.get('/api/system/preflight', (_req, res) => {
    try {
      const status = probeLocalEnvironment(APP_ROOT);
      return res.json(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Preflight check failed';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * Isolated runtime & offline asset inspection for the Auto-Setup Wizard.
   */
  app.get('/api/system/runtime-status', (_req, res) => {
    try {
      const status = inspectRuntimeStatus(APP_ROOT);
      return res.json(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Runtime inspection failed';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * Executes the 5 mandatory end-of-install Self-Test Gates on this machine.
   */
  app.post('/api/system/selftest', async (_req, res) => {
    try {
      const report = await runSelfTestSuite({
        repoRoot: APP_ROOT,
        serverOrigin: activeServerOrigin,
        apiToken: SESSION_TOKEN,
      });
      return res.json(report);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Self-test suite failed';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * Validates proxy / Hugging Face mirror configuration and returns an isolated
   * runtime provisioning plan (or triggers safe provisioning when requested on desktop).
   */
  app.post('/api/system/provision-plan', (req, res) => {
    const {
      httpsProxy = '',
      hfEndpoint = 'https://huggingface.co',
      selectedSteps = ['uv', 'python', 'ffmpeg', 'remotion', 'models'],
    } = (req.body || {}) as {
      httpsProxy?: string;
      hfEndpoint?: string;
      selectedSteps?: string[];
    };

    const trimmedHf = String(hfEndpoint || 'https://huggingface.co').trim();
    const hfCheck = validateHttpsDownloadUrl(trimmedHf);
    if (!hfCheck.ok) {
      return res.status(400).json({ error: `آدرس آینه Hugging Face نامعتبر است: ${hfCheck.error}` });
    }

    const trimmedProxy = String(httpsProxy || '').trim();
    if (trimmedProxy) {
      try {
        const proxyParsed = new URL(trimmedProxy);
        if (
          proxyParsed.protocol !== 'http:' &&
          proxyParsed.protocol !== 'https:' &&
          proxyParsed.protocol !== 'socks5:'
        ) {
          return res.status(400).json({ error: 'پروتکل پروکسی باید http، https یا socks5 باشد.' });
        }
      } catch {
        return res.status(400).json({ error: 'فرمت آدرس پروکسی نامعتبر است (مثال: http://127.0.0.1:10809).' });
      }
    }

    const allowedStepIds = new Set(['uv', 'python', 'node', 'ffmpeg', 'remotion', 'models']);
    const safeSteps = Array.isArray(selectedSteps)
      ? selectedSteps.filter((s): s is string => typeof s === 'string' && allowedStepIds.has(s))
      : ['uv', 'python', 'ffmpeg', 'remotion', 'models'];

    const runtimeDir = path.join(APP_ROOT, 'runtime');
    let diskFreeGb = 0;
    try {
      const statfs = fs.statfsSync(APP_ROOT);
      diskFreeGb = Number(((statfs.bavail * statfs.bsize) / 1024 ** 3).toFixed(1));
    } catch {
      diskFreeGb = 0;
    }

    const commandArgs = [
      'desktop/provisioner.mjs',
      '--steps',
      safeSteps.join(','),
      '--hf-endpoint',
      trimmedHf,
    ];
    if (trimmedProxy) {
      commandArgs.push('--proxy', trimmedProxy);
    }

    return res.json({
      ok: true,
      runtimeDir,
      diskEnough: diskFreeGb >= 12,
      diskFreeGb,
      hfEndpoint: trimmedHf,
      httpsProxy: trimmedProxy,
      steps: safeSteps,
      resumeSupported: true,
      sha256Enforced: true,
      cliPreview: `node ${commandArgs.join(' ')}`,
    });
  });

  /**
   * 100% Local Python ASR + WhisperX Forced Alignment + Hazm pipeline execution.
   */
  app.post('/api/local/transcribe', async (req, res) => {
    const jobId = `asr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = resolveConfinedPath(JOBS_ROOT, jobId);

    try {
      const preflight = probeLocalEnvironment(APP_ROOT);
      if (!preflight.asrEngine.packagesReady) {
        return res.status(503).json({
          error: `موتور لوکال asr-engine هنوز روی این سیستم نصب نشده است (${preflight.asrEngine.detail}). جادوگر نصب خودکار را اجرا کنید.`,
          preflight,
        });
      }

      const {
        audioBase64,
        fileExtension = 'wav',
        model = 'large-v3',
        computeType = 'int8_float16',
        separateVocals = false,
      } = req.body as {
        audioBase64?: string;
        fileExtension?: string;
        model?: string;
        computeType?: string;
        separateVocals?: boolean;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res
          .status(400)
          .json({ error: 'داده صوتی/ویدیویی معتبر برای پردازش لوکال ارسال نشده است.' });
      }

      if (!isAllowedMediaExtension(fileExtension, 'media')) {
        return res.status(400).json({ error: 'پسوند فایل ورودی مجاز نیست.' });
      }

      const cleanExt = fileExtension.replace(/^\./, '').toLowerCase();
      fs.mkdirSync(jobDir, { recursive: true });
      const inputPath = resolveConfinedPath(jobDir, `source.${cleanExt}`);
      const outputJsonPath = resolveConfinedPath(jobDir, 'captions.json');

      fs.writeFileSync(inputPath, Buffer.from(audioBase64, 'base64'));

      // Verify media container with ffprobe before invoking ASR subprocess
      const probe = await verifyMediaWithFfprobe(inputPath, resolveFfprobeBinary(APP_ROOT));
      if (!probe.valid) {
        return res.status(400).json({ error: probe.error || 'فایل صوتی/ویدیویی معتبر نیست.' });
      }

      const tokens = await runLocalAsrSubprocess({
        repoRoot: APP_ROOT,
        inputMediaPath: inputPath,
        outputJsonPath,
        model,
        computeType,
        separateVocals: Boolean(separateVocals),
      });

      const words = tokens.map((t, idx) => ({
        id: `local-${idx + 1}-${Date.now()}`,
        text: t.text.trim(),
        startMs: Math.max(0, Math.round(t.startMs)),
        endMs: Math.max(Math.round(t.startMs) + 60, Math.round(t.endMs)),
        confidence: typeof t.confidence === 'number' ? t.confidence : 0.94,
        highlight: Boolean(t.highlight),
      }));

      return res.json({
        engine: 'local-faster-whisper-whisperx',
        language: 'fa',
        words,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در اجرای asr-engine/pipeline.py';
      console.error('[POST /api/local/transcribe]', err);
      return res.status(500).json({ error: `خطا در موتور لوکال ASR: ${message}` });
    } finally {
      fs.rmSync(jobDir, { recursive: true, force: true });
    }
  });

  /**
   * Real Server-Side Video Render Endpoint (FFmpeg libass or Remotion NVENC).
   */
  app.post('/api/local/render', async (req, res) => {
    const jobId = `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = resolveConfinedPath(JOBS_ROOT, jobId);

    try {
      const {
        engine = 'ffmpeg-libass',
        assContent,
        remotionCaptionsJson,
        styleConfig,
        aspectRatio = '9:16',
        durationMs = 15000,
        fps = 30,
        videoBase64,
        videoExt = 'mp4',
        concurrency = 2,
      } = req.body as {
        engine?: 'ffmpeg-libass' | 'remotion-nvenc';
        assContent?: string;
        remotionCaptionsJson?: string;
        styleConfig?: Record<string, unknown>;
        aspectRatio?: '9:16' | '1:1' | '16:9';
        durationMs?: number;
        fps?: number;
        videoBase64?: string;
        videoExt?: string;
        concurrency?: number;
      };

      const preflight = probeLocalEnvironment(APP_ROOT);
      fs.mkdirSync(jobDir, { recursive: true });

      let inputVideoPath: string | null = null;
      if (videoBase64 && typeof videoBase64 === 'string') {
        if (!isAllowedMediaExtension(videoExt, 'video')) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res.status(400).json({ error: 'پسوند ویدیو ورودی مجاز نیست.' });
        }
        const cleanExt = videoExt.replace(/^\./, '').toLowerCase();
        inputVideoPath = resolveConfinedPath(jobDir, `input.${cleanExt}`);
        fs.writeFileSync(inputVideoPath, Buffer.from(videoBase64, 'base64'));

        // Mandatory ffprobe validation before FFmpeg/Remotion processing
        const probe = await verifyMediaWithFfprobe(inputVideoPath, resolveFfprobeBinary(APP_ROOT));
        if (!probe.valid || !probe.hasVideo) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res
            .status(400)
            .json({ error: probe.error || 'فایل ویدیویی ارسال‌شده معتبر نیست.' });
        }
      }

      const outputMp4Path = resolveConfinedPath(jobDir, 'output.mp4');
      let encoderUsed = 'libx264';

      if (engine === 'remotion-nvenc') {
        if (!preflight.motionStudio.remotionInstalled) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res.status(503).json({
            error:
              'وابستگی‌های motion-studio (Remotion) نصب نشده‌اند. داخل پوشه motion-studio دستور pnpm install را اجرا کنید یا از موتور سریع FFmpeg استفاده نمایید.',
          });
        }
        if (!remotionCaptionsJson) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res
            .status(400)
            .json({ error: 'فایل JSON زیرنویس برای رندر Remotion ارسال نشده است.' });
        }

        const captionsPath = resolveConfinedPath(jobDir, 'captions.json');
        const stylePath = resolveConfinedPath(jobDir, 'style.json');
        fs.writeFileSync(captionsPath, remotionCaptionsJson, 'utf8');
        fs.writeFileSync(stylePath, JSON.stringify(styleConfig ?? {}, null, 2), 'utf8');

        const composition =
          aspectRatio === '1:1'
            ? 'PersianSquare'
            : aspectRatio === '16:9'
            ? 'PersianWide'
            : 'PersianReel';

        await runServerRemotionRender({
          repoRoot: APP_ROOT,
          videoPath: inputVideoPath,
          captionsJsonPath: captionsPath,
          styleJsonPath: stylePath,
          outputMp4Path,
          composition,
          concurrency: Number(concurrency) || 2,
        });
        encoderUsed = preflight.ffmpeg.hasNvenc ? 'Remotion + h264_nvenc' : 'Remotion + h264';
      } else {
        if (!preflight.ffmpeg.available || !preflight.ffmpeg.hasLibass) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res.status(503).json({
            error: 'FFmpeg با پشتیبانی libass روی این سرور نصب نیست.',
          });
        }
        if (!assContent) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res.status(400).json({ error: 'محتوای زیرنویس ASS ارسال نشده است.' });
        }

        const assPath = resolveConfinedPath(jobDir, 'captions.ass');
        fs.writeFileSync(assPath, assContent, 'utf8');

        const dims =
          aspectRatio === '1:1'
            ? { width: 720, height: 720 }
            : aspectRatio === '16:9'
            ? { width: 1280, height: 720 }
            : { width: 720, height: 1280 };

        const useNvenc = preflight.ffmpeg.hasNvenc && preflight.gpu.available;
        const ffArgs = buildFfmpegAssRenderArgs({
          inputVideoPath,
          assSubtitlePath: assPath,
          outputMp4Path,
          width: dims.width,
          height: dims.height,
          fps: Number(fps) || 30,
          durationSec: Math.min(180, Math.max(2, Number(durationMs) / 1000)),
          useNvenc,
        });

        await runServerFfmpegRender(ffArgs, APP_ROOT);
        encoderUsed = useNvenc
          ? 'FFmpeg libass + h264_nvenc (GPU)'
          : 'FFmpeg libass + libx264 (CPU)';
      }

      const stat = fs.statSync(outputMp4Path);
      return res.json({
        jobId,
        engine,
        encoderUsed,
        downloadUrl: `/api/local/jobs/${jobId}/output.mp4`,
        outputFilePath: path.relative(APP_ROOT, outputMp4Path),
        sizeBytes: stat.size,
        durationMs,
      });
    } catch (err) {
      fs.rmSync(jobDir, { recursive: true, force: true });
      const message = err instanceof Error ? err.message : 'خطا در رندر سرور-ساید';
      console.error('[POST /api/local/render]', err);
      return res.status(500).json({ error: `خطا در رندر ویدیو روی سرور: ${message}` });
    }
  });

  app.get('/api/local/jobs/:jobId/output.mp4', (req, res) => {
    const { jobId } = req.params;
    if (!isValidJobId(jobId)) {
      return res.status(400).json({ error: 'شناسه فایل نامعتبر است.' });
    }
    try {
      const targetFile = resolveConfinedPath(JOBS_ROOT, path.join(jobId, 'output.mp4'));
      if (!fs.existsSync(targetFile)) {
        return res.status(404).json({ error: 'فایل خروجی پیدا نشد.' });
      }
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="kinetic-${jobId}.mp4"`);
      return fs.createReadStream(targetFile).pipe(res);
    } catch {
      return res.status(403).json({ error: 'مسیر فایل نامعتبر است.' });
    }
  });

  /**
   * Optional Cloud Assist endpoints (never called unless user configures GEMINI_API_KEY).
   */
  app.post('/api/transcribe', async (req, res) => {
    try {
      if (!ai) {
        return res.status(503).json({
          error:
            'کلید اختیاری Gemini API تنظیم نشده است. برای اجرای ۱۰۰٪ آفلاین روی RTX 4050 از موتور لوکال asr-engine استفاده کنید.',
        });
      }

      const { audioBase64, mimeType, durationMs } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        durationMs?: number;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'فایل صوتی معتبر ارسال نشده است.' });
      }

      const allowedMime =
        mimeType && /^audio\/(wav|mp3|mpeg|webm|ogg|mp4|m4a|flac)$/.test(mimeType)
          ? mimeType
          : 'audio/wav';

      const durationHint =
        typeof durationMs === 'number' && durationMs > 0
          ? `Total audio duration is ${Math.round(durationMs)} milliseconds. Keep all startMs and endMs strictly within [0, ${Math.round(durationMs)}] in monotonic order.`
          : 'Provide accurate monotonic startMs and endMs in milliseconds for every spoken word.';

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an expert Persian (Farsi) ASR & forced-alignment specialist. Transcribe spoken Persian accurately including colloquial speech and mixed English technical terms. Use proper Persian characters (ی, ک) and ZWNJ half-spaces. Return strictly word-level JSON tokens with millisecond timestamps.',
        input: [
          { type: 'audio', mime_type: allowedMime, data: audioBase64 },
          {
            type: 'text',
            text: `Transcribe every spoken word in this audio clip into word-level caption tokens. ${durationHint} Mark 15-20% of key technical or hook words with highlight: true.`,
          },
        ],
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TRANSCRIPTION_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'پاسخی از سرویس تبدیل گفتار به متن دریافت نشد.' });
      }

      const parsed = JSON.parse(raw) as {
        language?: string;
        words?: Array<{
          text: string;
          startMs: number;
          endMs: number;
          confidence?: number;
          highlight?: boolean;
        }>;
      };

      const words = (parsed.words ?? [])
        .filter((w) => typeof w.text === 'string' && w.text.trim().length > 0)
        .map((w, idx) => {
          const start = Math.max(0, Math.round(Number(w.startMs) || 0));
          const end = Math.max(start + 80, Math.round(Number(w.endMs) || start + 250));
          return {
            id: `w-${idx + 1}-${Date.now()}`,
            text: w.text.trim(),
            startMs: start,
            endMs: end,
            confidence:
              typeof w.confidence === 'number' ? Math.min(1, Math.max(0, w.confidence)) : 0.94,
            highlight: Boolean(w.highlight),
          };
        });

      return res.json({ language: parsed.language ?? 'fa', words });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در پردازش صوت';
      console.error('[POST /api/transcribe]', err);
      return res.status(500).json({ error: `خطا در استخراج زیرنویس: ${message}` });
    }
  });

  app.post('/api/normalize-persian', async (req, res) => {
    try {
      if (!ai) {
        return res.status(503).json({
          error:
            'کلید اختیاری Gemini API فعال نیست. از نرمال‌ساز آفلاین فارسی (قواعد هضم) استفاده کنید.',
        });
      }

      const { words } = req.body as { words?: WordPayload[] };
      if (!Array.isArray(words) || words.length === 0) {
        return res.status(400).json({ error: 'لیست کلمات برای تصحیح خالی است.' });
      }

      const compact = words.map((w) => ({
        id: w.id,
        text: w.text,
        highlight: Boolean(w.highlight),
      }));

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a Persian subtitle copy-editor. Fix Persian spelling errors, missing ZWNJ half-spaces, Arabic ی/ک variants, and misspelled English tech names. Keep the EXACT same array length and EXACT same id for every word.',
        input: JSON.stringify({ words: compact }),
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: NORMALIZE_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'پاسخی از سرویس تصحیح متن دریافت نشد.' });
      }

      const parsed = JSON.parse(raw) as {
        words?: Array<{ id: string; text: string; highlight?: boolean }>;
        notes?: string[];
      };

      const lookup = new Map((parsed.words ?? []).map((w) => [w.id, w]));
      const merged = words.map((orig) => {
        const updated = lookup.get(orig.id);
        if (!updated || !updated.text.trim()) return orig;
        return {
          ...orig,
          text: updated.text.trim(),
          highlight: typeof updated.highlight === 'boolean' ? updated.highlight : orig.highlight,
        };
      });

      return res.json({ words: merged, notes: parsed.notes ?? [] });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در تصحیح متن';
      console.error('[POST /api/normalize-persian]', err);
      return res.status(500).json({ error: `خطا در تصحیح هوشمند فارسی: ${message}` });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const templatePath = path.resolve(APP_ROOT, 'index.html');
        let html = fs.readFileSync(templatePath, 'utf8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        html = injectTokenIntoHtml(html);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(APP_ROOT, 'dist');
    const indexHtmlRaw = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    const tokenizedHtml = injectTokenIntoHtml(indexHtmlRaw);

    app.use(
      express.static(distPath, {
        index: false,
      })
    );
    app.get('*', (_req, res) => {
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(tokenizedHtml);
    });
  }

  return new Promise((resolvePromise, rejectPromise) => {
    const server = app.listen(REQUESTED_PORT, BIND_HOST, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : REQUESTED_PORT;
      activeServerOrigin = `http://${BIND_HOST}:${port}`;
      console.log(`Kinetic Persian Studio server listening on ${activeServerOrigin}`);
      resolvePromise({ server, port, origin: activeServerOrigin });
    });
    server.on('error', rejectPromise);
  });
}

// Direct CLI entrypoint
const isDirectMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectMain) {
  startKineticServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
