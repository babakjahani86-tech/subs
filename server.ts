import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  buildFfmpegAssRenderArgs,
  isValidJobId,
  probeLocalEnvironment,
  runLocalAsrSubprocess,
  runServerFfmpegRender,
  runServerRemotionRender,
} from './src/server/localBridge.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const JOBS_ROOT = path.join(__dirname, 'output', '.jobs');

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

async function createServer() {
  const app = express();
  fs.mkdirSync(JOBS_ROOT, { recursive: true });

  app.use(express.json({ limit: '80mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  /**
   * Real local hardware & toolchain preflight probe:
   * Inspects NVIDIA GPU, CUDA, FFmpeg (h264_nvenc + libass), asr-engine/.venv,
   * motion-studio Remotion, and .claude/skills on the host machine.
   */
  app.get('/api/system/preflight', (_req, res) => {
    try {
      const status = probeLocalEnvironment(__dirname);
      return res.json(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Preflight check failed';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * 100% Local Python ASR + WhisperX Forced Alignment + Hazm pipeline execution.
   * Invokes `asr-engine/pipeline.py` directly on the local RTX 4050 (or CPU fallback).
   */
  app.post('/api/local/transcribe', async (req, res) => {
    const jobId = `asr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = path.join(JOBS_ROOT, jobId);

    try {
      const preflight = probeLocalEnvironment(__dirname);
      if (!preflight.asrEngine.packagesReady) {
        return res.status(503).json({
          error: `موتور لوکال asr-engine هنوز روی این سیستم نصب نشده است (${preflight.asrEngine.detail}). روی لپ‌تاپ G614JU دستور scripts/setup-g614ju.ps1 را اجرا کنید.`,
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
        return res.status(400).json({ error: 'داده صوتی/ویدیویی معتبر برای پردازش لوکال ارسال نشده است.' });
      }

      fs.mkdirSync(jobDir, { recursive: true });
      const safeExt = /^[a-z0-9]{2,5}$/i.test(fileExtension) ? fileExtension : 'wav';
      const inputPath = path.join(jobDir, `source.${safeExt}`);
      const outputJsonPath = path.join(jobDir, 'captions.json');

      fs.writeFileSync(inputPath, Buffer.from(audioBase64, 'base64'));

      const tokens = await runLocalAsrSubprocess({
        repoRoot: __dirname,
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
   * Real Server-Side Video Render Endpoint:
   * - `ffmpeg-libass`: Burns Persian RTL karaoke ASS subtitles onto the source video (or dark studio canvas)
   *                    via server-side FFmpeg using NVIDIA `h264_nvenc` (when available) or `libx264`.
   * - `remotion-nvenc`: Spawns isolated `motion-studio/render-nvenc.mjs` with G614JU concurrency=2 + NVENC.
   */
  app.post('/api/local/render', async (req, res) => {
    const jobId = `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = path.join(JOBS_ROOT, jobId);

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

      const preflight = probeLocalEnvironment(__dirname);
      fs.mkdirSync(jobDir, { recursive: true });

      let inputVideoPath: string | null = null;
      if (videoBase64 && typeof videoBase64 === 'string') {
        const safeExt = /^[a-z0-9]{2,5}$/i.test(videoExt) ? videoExt : 'mp4';
        inputVideoPath = path.join(jobDir, `input.${safeExt}`);
        fs.writeFileSync(inputVideoPath, Buffer.from(videoBase64, 'base64'));
      }

      const outputMp4Path = path.join(jobDir, 'output.mp4');
      let encoderUsed = 'libx264';

      if (engine === 'remotion-nvenc') {
        if (!preflight.motionStudio.remotionInstalled) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res.status(503).json({
            error:
              'وابستگی‌های motion-studio (Remotion) نصب نشده‌اند. داخل پوشه motion-studio دستور pnpm install را اجرا کنید یا از موتور سرور-ساید FFmpeg libass استفاده نمایید.',
          });
        }
        if (!remotionCaptionsJson) {
          fs.rmSync(jobDir, { recursive: true, force: true });
          return res.status(400).json({ error: 'فایل JSON زیرنویس برای رندر Remotion ارسال نشده است.' });
        }

        const captionsPath = path.join(jobDir, 'captions.json');
        const stylePath = path.join(jobDir, 'style.json');
        fs.writeFileSync(captionsPath, remotionCaptionsJson, 'utf8');
        fs.writeFileSync(stylePath, JSON.stringify(styleConfig ?? {}, null, 2), 'utf8');

        const composition =
          aspectRatio === '1:1'
            ? 'PersianSquare'
            : aspectRatio === '16:9'
            ? 'PersianWide'
            : 'PersianReel';

        await runServerRemotionRender({
          repoRoot: __dirname,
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

        const assPath = path.join(jobDir, 'captions.ass');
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

        await runServerFfmpegRender(ffArgs);
        encoderUsed = useNvenc ? 'FFmpeg libass + h264_nvenc (GPU)' : 'FFmpeg libass + libx264 (CPU)';
      }

      const stat = fs.statSync(outputMp4Path);
      return res.json({
        jobId,
        engine,
        encoderUsed,
        downloadUrl: `/api/local/jobs/${jobId}/output.mp4`,
        outputFilePath: path.relative(__dirname, outputMp4Path),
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
    const targetFile = path.join(JOBS_ROOT, jobId, 'output.mp4');
    if (!fs.existsSync(targetFile)) {
      return res.status(404).json({ error: 'فایل خروجی پیدا نشد.' });
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="kinetic-${jobId}.mp4"`);
    return fs.createReadStream(targetFile).pipe(res);
  });

  /**
   * Optional Cloud Assist endpoints (used only if user explicitly selects cloud mode when local GPU venv isn't installed yet).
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
            confidence: typeof w.confidence === 'number' ? Math.min(1, Math.max(0, w.confidence)) : 0.94,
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
          error: 'کلید اختیاری Gemini API فعال نیست. از نرمال‌ساز آفلاین فارسی (قواعد هضم) استفاده کنید.',
        });
      }

      const { words } = req.body as { words?: WordPayload[] };
      if (!Array.isArray(words) || words.length === 0) {
        return res.status(400).json({ error: 'لیست کلمات برای تصحیح خالی است.' });
      }

      const compact = words.map((w) => ({ id: w.id, text: w.text, highlight: Boolean(w.highlight) }));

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
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kinetic Persian Studio server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
