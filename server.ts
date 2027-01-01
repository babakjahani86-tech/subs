import 'dotenv/config';
import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import {
  buildFfmpegAssRenderArgs,
  escapeFfmpegFilterPath,
  inspectRuntimeStatus,
  probeLocalEnvironment,
  resolveFfprobeBinary,
  resolveNodeBinary,
  runLocalAsrSubprocess,
  runSelfTestSuite,
  runServerFfmpegRender,
  runServerRemotionRender,
} from './src/server/localBridge.ts';

export { escapeFfmpegFilterPath };

const execFileAsync = promisify(execFile);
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
import {
  FontRegistryError,
  deleteCustomFont,
  getCustomFontFile,
  listCustomFonts,
  registerCustomFontFromStream,
  resolveUserFontsDir,
} from './src/server/fontRegistry.ts';
import {
  fontIdParamSchema,
  jobIdParamSchema,
  localRealignBodySchema,
  localRenderBodySchema,
  localSaveTextFileBodySchema,
  localTranscribeBodySchema,
  normalizePersianBodySchema,
  provisionPlanBodySchema,
  transcribeBodySchema,
} from './src/server/schemas.ts';
import {
  buildSafeContentDisposition,
  listSavedOutputSubfolders,
  resolveDefaultOutputRoot,
  resolveSafeOutputDirectory,
  resolveUniqueOutputFile,
} from './src/server/exportDestination.ts';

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
const USER_DATA_ROOT = process.env.KINETIC_USER_DATA
  ? path.resolve(process.env.KINETIC_USER_DATA)
  : APP_ROOT;
const JOBS_ROOT = path.join(USER_DATA_ROOT, 'output', '.jobs');
const UPLOADS_ROOT = path.join(USER_DATA_ROOT, 'output', '.uploads');
const REPORTS_ROOT = path.join(USER_DATA_ROOT, 'reports');
const USER_FONTS_DIR = resolveUserFontsDir(USER_DATA_ROOT);
const MAX_STREAM_MEDIA_BYTES = 4 * 1024 * 1024 * 1024; // 4 GB streaming ceiling (zero full-RAM buffer)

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

function findStreamedUploadPath(uploadId: string): string | null {
  if (!/^upl_[a-f0-9]{16}$/.test(uploadId) || !fs.existsSync(UPLOADS_ROOT)) {
    return null;
  }
  const match = fs.readdirSync(UPLOADS_ROOT).find((name) => name.startsWith(`${uploadId}.`));
  if (!match) return null;
  return resolveConfinedPath(UPLOADS_ROOT, match);
}

/**
 * Moves a rendered file cleanly into its destination folder, falling back to
 * copy + unlink when crossing drives (e.g. C:\AppData -> D:\Videos on Windows 11).
 */
function moveFileCrossDevice(srcPath: string, destPath: string): void {
  try {
    fs.renameSync(srcPath, destPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV' || code === 'EPERM' || code === 'EACCES') {
      fs.copyFileSync(srcPath, destPath);
      fs.rmSync(srcPath, { force: true });
      return;
    }
    throw err;
  }
}

export async function startKineticServer(): Promise<{
  server: http.Server;
  port: number;
  origin: string;
}> {
  const app = express();
  app.disable('x-powered-by');
  fs.mkdirSync(JOBS_ROOT, { recursive: true });
  fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
  fs.mkdirSync(REPORTS_ROOT, { recursive: true });
  fs.mkdirSync(USER_FONTS_DIR, { recursive: true });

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
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, X-Kinetic-Token, X-Font-Filename, X-Media-Ext'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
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

  // 3. Zero-RAM-Buffer Streaming Endpoints (mounted BEFORE express.json so raw streams pipe directly to disk)

  /**
   * Custom Font Upload (Streaming + Magic Bytes + SFNT `name` Table Parser + 15MB hard cap)
   */
  app.post('/api/fonts', async (req, res) => {
    try {
      const rawHeader = req.headers['x-font-filename'];
      let originalName = 'custom-font.ttf';
      if (typeof rawHeader === 'string' && rawHeader.trim().length > 0) {
        try {
          originalName = decodeURIComponent(rawHeader.trim());
        } catch {
          originalName = rawHeader.trim();
        }
      }
      const font = await registerCustomFontFromStream(USER_FONTS_DIR, req, originalName);
      return res.status(201).json({ font });
    } catch (err) {
      if (err instanceof FontRegistryError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      const message = err instanceof Error ? err.message : 'خطا در ذخیره فونت دلخواه';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * Streaming Large Media Upload (pipes req directly to disk with backpressure, zero full-RAM buffer)
   */
  app.post('/api/local/upload-stream', async (req, res) => {
    const rawExt = String(req.headers['x-media-ext'] || 'mp4')
      .replace(/^\./, '')
      .toLowerCase();
    if (!isAllowedMediaExtension(rawExt, 'media')) {
      return res.status(400).json({ error: 'پسوند فایل رسانه مجاز نیست.' });
    }

    const uploadId = `upl_${crypto.randomBytes(8).toString('hex')}`;
    const targetPath = resolveConfinedPath(UPLOADS_ROOT, `${uploadId}.${rawExt}`);
    let totalBytes = 0;

    try {
      await new Promise<void>((resolvePromise, rejectPromise) => {
        const ws = fs.createWriteStream(targetPath, { flags: 'wx' });

        req.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_STREAM_MEDIA_BYTES) {
            req.destroy();
            ws.destroy();
            rejectPromise(new Error('LIMIT_EXCEEDED'));
            return;
          }
          if (!ws.write(chunk)) {
            req.pause();
            ws.once('drain', () => req.resume());
          }
        });

        req.on('end', () => ws.end());
        req.on('error', (err) => {
          ws.destroy();
          rejectPromise(err);
        });
        ws.on('error', (err) => rejectPromise(err));
        ws.on('finish', () => resolvePromise());
      });

      if (totalBytes === 0) {
        fs.rmSync(targetPath, { force: true });
        return res.status(400).json({ error: 'فایل ارسال‌شده خالی است.' });
      }

      const probe = await verifyMediaWithFfprobe(targetPath, resolveFfprobeBinary(APP_ROOT));
      if (!probe.valid) {
        fs.rmSync(targetPath, { force: true });
        return res.status(400).json({ error: probe.error || 'ساختار فایل رسانه معتبر نیست.' });
      }

      return res.status(201).json({
        uploadId,
        ext: rawExt,
        sizeBytes: totalBytes,
        hasVideo: probe.hasVideo,
        hasAudio: probe.hasAudio,
      });
    } catch (err) {
      fs.rmSync(targetPath, { force: true });
      if (err instanceof Error && err.message === 'LIMIT_EXCEEDED') {
        return res.status(413).json({ error: 'حجم فایل از سقف مجاز استریم (۴ گیگابایت) بیشتر است.' });
      }
      const message = err instanceof Error ? err.message : 'خطا در دریافت استریم فایل';
      return res.status(500).json({ error: message });
    }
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
   * Custom Font Registry Endpoints (List, Stream Binary File, Delete)
   */
  app.get('/api/fonts', (_req, res) => {
    try {
      const fonts = listCustomFonts(USER_FONTS_DIR);
      return res.json({ fonts });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در خواندن لیست فونت‌ها';
      return res.status(500).json({ error: message });
    }
  });

  app.get('/api/fonts/:id/file', (req, res) => {
    const parsedParams = fontIdParamSchema.safeParse(req.params);
    if (!parsedParams.success) {
      return res.status(400).json({ error: 'شناسه فونت نامعتبر است.' });
    }
    const found = getCustomFontFile(USER_FONTS_DIR, parsedParams.data.id);
    if (!found) {
      return res.status(404).json({ error: 'فایل فونت پیدا نشد.' });
    }
    res.setHeader('Content-Type', found.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return fs.createReadStream(found.filePath).pipe(res);
  });

  app.delete('/api/fonts/:id', (req, res) => {
    const parsedParams = fontIdParamSchema.safeParse(req.params);
    if (!parsedParams.success) {
      return res.status(400).json({ error: 'شناسه فونت نامعتبر است.' });
    }
    try {
      const deleted = deleteCustomFont(USER_FONTS_DIR, parsedParams.data.id);
      if (!deleted) {
        return res.status(404).json({ error: 'فونت مورد نظر یافت نشد.' });
      }
      return res.json({ ok: true, id: parsedParams.data.id });
    } catch (err) {
      if (err instanceof FontRegistryError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return res.status(500).json({ error: 'خطا در حذف فونت دلخواه' });
    }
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
   * 12-Stage Self-Audit & Diagnostic Suite endpoints (Read saved report / Run live suite).
   */
  let activeDiagnosticRun: Promise<{ report: unknown; markdown: string }> | null = null;

  const readSavedDiagnosticArtifacts = () => {
    const jsonPath = resolveConfinedPath(REPORTS_ROOT, 'diagnostic-report.json');
    const mdPath = resolveConfinedPath(REPORTS_ROOT, 'diagnostic-report.md');
    if (!fs.existsSync(jsonPath)) {
      return { exists: false, report: null, markdown: '' };
    }
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const markdown = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : '';
    return { exists: true, report, markdown };
  };

  app.get('/api/diagnostics/report', (_req, res) => {
    try {
      return res.json(readSavedDiagnosticArtifacts());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در خواندن گزارش سلامت';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/diagnostics/run', async (_req, res) => {
    try {
      if (!activeDiagnosticRun) {
        const auditScript = resolveConfinedPath(APP_ROOT, path.join('scripts', 'self-audit.mjs'));
        if (!fs.existsSync(auditScript)) {
          return res.status(404).json({ error: 'اسکریپت self-audit.mjs در مسیر برنامه یافت نشد.' });
        }

        activeDiagnosticRun = (async () => {
          try {
            await execFileAsync(resolveNodeBinary(APP_ROOT), [auditScript], {
              cwd: APP_ROOT,
              timeout: 120_000,
              maxBuffer: 8 * 1024 * 1024,
              shell: false,
              env: {
                ...process.env,
                KINETIC_APP_ROOT: APP_ROOT,
                KINETIC_USER_DATA: USER_DATA_ROOT,
                KINETIC_SERVER_ORIGIN: activeServerOrigin,
                KINETIC_TOKEN: SESSION_TOKEN,
                KINETIC_AUDIT_SKIP_BUILD: '1',
              },
            });
          } catch {
            // self-audit.mjs exits with code 1 when any check is FAIL, but still writes the report files
          }
          const artifacts = readSavedDiagnosticArtifacts();
          if (!artifacts.exists || !artifacts.report) {
            throw new Error('خروجی گزارش diagnostic-report.json پس از اجرای تست ساخته نشد.');
          }
          return { report: artifacts.report, markdown: artifacts.markdown };
        })().finally(() => {
          activeDiagnosticRun = null;
        });
      }

      const result = await activeDiagnosticRun;
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در اجرای تست ۱۲ مرحله‌ای سیستم';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * Validates proxy / Hugging Face mirror configuration via Zod and returns an isolated
   * runtime provisioning plan.
   */
  app.post('/api/system/provision-plan', (req, res) => {
    const parsedBody = provisionPlanBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      return res.status(400).json({ error: 'پارامترهای پیکربندی نصب نامعتبر هستند.' });
    }

    const { profile, httpsProxy, hfEndpoint, runAuditAfter, selectedSteps } = parsedBody.data;
    const isFull = profile === 'full';
    const effectiveSteps =
      selectedSteps && selectedSteps.length > 0
        ? selectedSteps
        : isFull
        ? ['uv', 'node', 'python', 'ffmpeg', 'remotion', 'models']
        : ['uv', 'python', 'ffmpeg', 'models', 'remotion'];
    const whisperModel = isFull ? 'large-v3' : 'large-v3-turbo';
    const modelRepos = isFull
      ? ['Systran/faster-whisper-large-v3', 'jonatasgrosman/wav2vec2-large-xlsr-53-persian']
      : ['mobiuslabsgmbh/faster-whisper-large-v3-turbo', 'jonatasgrosman/wav2vec2-large-xlsr-53-persian'];
    const estimatedSizeGb = isFull ? 7.5 : 4.9;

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

    const runtimeDir = path.join(USER_DATA_ROOT, 'runtime');
    let diskFreeGb = 0;
    try {
      const statfs = fs.statfsSync(USER_DATA_ROOT);
      diskFreeGb = Number(((statfs.bavail * statfs.bsize) / 1024 ** 3).toFixed(1));
    } catch {
      diskFreeGb = 0;
    }

    const commandArgs = [
      'desktop/provisioner.mjs',
      '--profile',
      profile,
      '--steps',
      effectiveSteps.join(','),
      '--concurrency',
      '3',
      '--hf-endpoint',
      trimmedHf,
    ];
    if (trimmedProxy) {
      commandArgs.push('--proxy', trimmedProxy);
    }
    if (runAuditAfter) {
      commandArgs.push('--audit');
    }

    return res.json({
      ok: true,
      profile,
      whisperModel,
      modelRepos,
      estimatedSizeGb,
      parallelDownloads: 3,
      smartSkipEnabled: true,
      runtimeDir,
      diskEnough: diskFreeGb >= (isFull ? 12 : 8),
      diskFreeGb,
      hfEndpoint: trimmedHf,
      httpsProxy: trimmedProxy,
      steps: effectiveSteps,
      resumeSupported: true,
      sha256Enforced: true,
      cliPreview: `node ${commandArgs.join(' ')}`,
    });
  });

  /**
   * 100% Local Python ASR + WhisperX Forced Alignment + Hazm pipeline execution.
   */
  app.post('/api/local/transcribe', async (req, res) => {
    const parsedBody = localTranscribeBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      return res
        .status(400)
        .json({ error: 'داده صوتی/ویدیویی معتبر برای پردازش لوکال ارسال نشده است.' });
    }

    const jobId = `asr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = resolveConfinedPath(JOBS_ROOT, jobId);
    let consumedStreamedUpload: string | null = null;

    try {
      const preflight = probeLocalEnvironment(APP_ROOT);
      if (!preflight.asrEngine.packagesReady) {
        return res.status(503).json({
          error: `موتور لوکال asr-engine هنوز روی این سیستم نصب نشده است (${preflight.asrEngine.detail}). جادوگر نصب خودکار را اجرا کنید.`,
          preflight,
        });
      }

      const { audioBase64, uploadId, fileExtension, model, computeType, separateVocals } =
        parsedBody.data;

      fs.mkdirSync(jobDir, { recursive: true });
      const outputJsonPath = resolveConfinedPath(jobDir, 'captions.json');
      let inputPath: string;

      if (uploadId) {
        const streamed = findStreamedUploadPath(uploadId);
        if (!streamed) {
          return res.status(404).json({ error: 'فایل استریم‌شده پیدا نشد.' });
        }
        consumedStreamedUpload = streamed;
        inputPath = streamed;
      } else {
        if (!isAllowedMediaExtension(fileExtension, 'media')) {
          return res.status(400).json({ error: 'پسوند فایل ورودی مجاز نیست.' });
        }
        const cleanExt = fileExtension.replace(/^\./, '').toLowerCase();
        inputPath = resolveConfinedPath(jobDir, `source.${cleanExt}`);
        fs.writeFileSync(inputPath, Buffer.from(audioBase64 ?? '', 'base64'));
      }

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
        separateVocals,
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
      if (consumedStreamedUpload && fs.existsSync(consumedStreamedUpload)) {
        fs.rmSync(consumedStreamedUpload, { force: true });
      }
    }
  });

  /**
   * 100% Local Forced Re-Alignment (`stable-ts` via `asr-engine/pipeline.py --realign-text`).
   * Re-locks word-level timestamps directly against the real audio track after human QA edits.
   */
  app.post('/api/local/realign', async (req, res) => {
    const parsedBody = localRealignBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      return res
        .status(400)
        .json({ error: 'متن اصلاح‌شده یا فایل رسانه‌ای معتبر برای هم‌ترازی مجدد ارسال نشده است.' });
    }

    const jobId = `realign_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = resolveConfinedPath(JOBS_ROOT, jobId);
    let consumedStreamedUpload: string | null = null;

    try {
      const preflight = probeLocalEnvironment(APP_ROOT);
      if (!preflight.asrEngine.packagesReady) {
        return res.status(503).json({
          error: `موتور لوکال asr-engine هنوز روی این سیستم نصب نشده است (${preflight.asrEngine.detail}).`,
          preflight,
        });
      }

      const {
        audioBase64,
        uploadId,
        fileExtension,
        correctedText,
        model,
        computeType,
        separateVocals,
      } = parsedBody.data;

      fs.mkdirSync(jobDir, { recursive: true });
      const outputJsonPath = resolveConfinedPath(jobDir, 'realigned-captions.json');
      const realignTextPath = resolveConfinedPath(jobDir, 'realign.txt');
      fs.writeFileSync(realignTextPath, correctedText, 'utf8');

      let inputPath: string;
      if (uploadId) {
        const streamed = findStreamedUploadPath(uploadId);
        if (!streamed) {
          return res.status(404).json({ error: 'فایل استریم‌شده پیدا نشد.' });
        }
        consumedStreamedUpload = streamed;
        inputPath = streamed;
      } else {
        if (!isAllowedMediaExtension(fileExtension, 'media')) {
          return res.status(400).json({ error: 'پسوند فایل ورودی مجاز نیست.' });
        }
        const cleanExt = fileExtension.replace(/^\./, '').toLowerCase();
        inputPath = resolveConfinedPath(jobDir, `source.${cleanExt}`);
        fs.writeFileSync(inputPath, Buffer.from(audioBase64 ?? '', 'base64'));
      }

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
        separateVocals,
        realignTextPath,
      });

      const words = tokens.map((t, idx) => ({
        id: `realign-${idx + 1}-${Date.now()}`,
        text: t.text.trim(),
        startMs: Math.max(0, Math.round(t.startMs)),
        endMs: Math.max(Math.round(t.startMs) + 60, Math.round(t.endMs)),
        confidence: typeof t.confidence === 'number' ? t.confidence : 0.95,
        highlight: Boolean(t.highlight),
      }));

      return res.json({
        engine: 'local-stable-ts-realign',
        language: 'fa',
        words,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در اجرای هم‌ترازی مجدد stable-ts';
      console.error('[POST /api/local/realign]', err);
      return res.status(500).json({ error: `خطا در هم‌ترازی مجدد لوکال: ${message}` });
    } finally {
      fs.rmSync(jobDir, { recursive: true, force: true });
      if (consumedStreamedUpload && fs.existsSync(consumedStreamedUpload)) {
        fs.rmSync(consumedStreamedUpload, { force: true });
      }
    }
  });

  const outputRootCtx = {
    userDataRoot: USER_DATA_ROOT,
    appRoot: APP_ROOT,
    isDesktop,
  };
  const savedJobExports = new Map<string, { filePath: string; fileName: string }>();

  const rememberSavedExport = (jobId: string, filePath: string, fileName: string) => {
    savedJobExports.set(jobId, { filePath, fileName });
    if (savedJobExports.size > 100) {
      const oldestKey = savedJobExports.keys().next().value;
      if (oldestKey) savedJobExports.delete(oldestKey);
    }
  };

  /**
   * Returns the principled default save folder and existing organized subfolders.
   */
  app.get('/api/local/export-destination', (_req, res) => {
    try {
      const defaultOutputRoot = resolveDefaultOutputRoot(outputRootCtx);
      fs.mkdirSync(defaultOutputRoot, { recursive: true });
      return res.json({
        defaultOutputRoot,
        existingSubfolders: listSavedOutputSubfolders(defaultOutputRoot),
        isDesktop,
        platform: process.platform,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در خواندن مسیر خروجی';
      return res.status(500).json({ error: message });
    }
  });

  /**
   * Saves a subtitle sidecar file (SRT / ASS / captions.json) directly into the chosen folder.
   */
  app.post('/api/local/save-file', (req, res) => {
    const parsedBody = localSaveTextFileBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      return res.status(400).json({ error: 'اطلاعات ذخیره فایل زیرنویس نامعتبر است.' });
    }
    try {
      const { filename, format, content, outputDir, outputSubfolder, conflictPolicy } =
        parsedBody.data;
      const dest = resolveSafeOutputDirectory({
        ctx: outputRootCtx,
        requestedDir: outputDir,
        subfolder: outputSubfolder,
      });
      fs.mkdirSync(dest.targetDir, { recursive: true });
      const unique = resolveUniqueOutputFile(dest.targetDir, filename, format, conflictPolicy);
      fs.writeFileSync(unique.filePath, content, 'utf8');
      return res.status(201).json({
        ok: true,
        fileName: unique.fileName,
        filePath: unique.filePath,
        savedFolder: dest.targetDir,
        renamedFromCollision: unique.renamedFromCollision,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در ذخیره فایل زیرنویس';
      return res.status(400).json({ error: message });
    }
  });

  /**
   * Real Server-Side Video Render Endpoint (FFmpeg libass + fontsdir OR Remotion NVENC + custom fonts).
   * Saves the final video directly to the user's chosen destination folder & sanitized filename.
   */
  app.post('/api/local/render', async (req, res) => {
    const parsedBody = localRenderBodySchema.safeParse(req.body ?? {});
    if (!parsedBody.success) {
      return res.status(400).json({ error: 'درخواست رندر ویدیو نامعتبر است.' });
    }

    const jobId = `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const jobDir = resolveConfinedPath(JOBS_ROOT, jobId);
    let consumedStreamedUpload: string | null = null;

    try {
      const {
        engine,
        assContent,
        srtContent,
        remotionCaptionsJson,
        styleConfig,
        aspectRatio,
        durationMs,
        fps,
        videoBase64,
        uploadId,
        videoExt,
        concurrency,
        outputFilename,
        outputDir,
        outputSubfolder,
        conflictPolicy,
        includeSubtitles,
      } = parsedBody.data;

      // Fast-fail validation of save directory BEFORE invoking FFmpeg/Remotion
      let safeDestination;
      try {
        safeDestination = resolveSafeOutputDirectory({
          ctx: outputRootCtx,
          requestedDir: outputDir,
          subfolder: outputSubfolder,
        });
      } catch (dirErr) {
        return res.status(400).json({
          error: dirErr instanceof Error ? dirErr.message : 'مسیر پوشه ذخیره معتبر نیست.',
        });
      }

      const preflight = probeLocalEnvironment(APP_ROOT);
      fs.mkdirSync(jobDir, { recursive: true });

      let inputVideoPath: string | null = null;
      if (uploadId) {
        const streamed = findStreamedUploadPath(uploadId);
        if (!streamed) {
          return res.status(404).json({ error: 'فایل ویدیوی استریم‌شده پیدا نشد.' });
        }
        consumedStreamedUpload = streamed;
        inputVideoPath = streamed;
        const probe = await verifyMediaWithFfprobe(inputVideoPath, resolveFfprobeBinary(APP_ROOT));
        if (!probe.valid || !probe.hasVideo) {
          return res
            .status(400)
            .json({ error: probe.error || 'فایل ویدیویی استریم‌شده معتبر نیست.' });
        }
      } else if (videoBase64) {
        if (!isAllowedMediaExtension(videoExt, 'video')) {
          return res.status(400).json({ error: 'پسوند ویدیو ورودی مجاز نیست.' });
        }
        const cleanExt = videoExt.replace(/^\./, '').toLowerCase();
        inputVideoPath = resolveConfinedPath(jobDir, `input.${cleanExt}`);
        fs.writeFileSync(inputVideoPath, Buffer.from(videoBase64, 'base64'));

        // Mandatory ffprobe validation before FFmpeg/Remotion processing
        const probe = await verifyMediaWithFfprobe(inputVideoPath, resolveFfprobeBinary(APP_ROOT));
        if (!probe.valid || !probe.hasVideo) {
          return res
            .status(400)
            .json({ error: probe.error || 'فایل ویدیویی ارسال‌شده معتبر نیست.' });
        }
      }

      const tempMp4Path = resolveConfinedPath(jobDir, 'render-tmp.mp4');
      let encoderUsed = 'libx264';

      if (engine === 'remotion-nvenc') {
        if (!preflight.motionStudio.remotionInstalled) {
          return res.status(503).json({
            error:
              'وابستگی‌های motion-studio (Remotion) نصب نشده‌اند. داخل پوشه motion-studio دستور pnpm install را اجرا کنید یا از موتور سریع FFmpeg استفاده نمایید.',
          });
        }
        if (!remotionCaptionsJson) {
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
          outputMp4Path: tempMp4Path,
          composition,
          concurrency,
          fontsDir: USER_FONTS_DIR,
        });
        encoderUsed = preflight.ffmpeg.hasNvenc ? 'Remotion + h264_nvenc' : 'Remotion + h264';
      } else {
        if (!preflight.ffmpeg.available || !preflight.ffmpeg.hasLibass) {
          return res.status(503).json({
            error: 'FFmpeg با پشتیبانی libass روی این سرور نصب نیست.',
          });
        }
        if (!assContent) {
          return res.status(400).json({ error: 'محتوای زیرنویس ASS ارسال نشده است.' });
        }

        const assPath = resolveConfinedPath(jobDir, 'captions.ass');
        fs.writeFileSync(assPath, assContent, 'utf8');

        const dims =
          aspectRatio === '1:1'
            ? { width: 1080, height: 1080 }
            : aspectRatio === '16:9'
            ? { width: 1920, height: 1080 }
            : { width: 1080, height: 1920 };

        const useNvenc = preflight.ffmpeg.hasNvenc && preflight.gpu.available;
        const ffArgs = buildFfmpegAssRenderArgs({
          inputVideoPath,
          assSubtitlePath: assPath,
          outputMp4Path: tempMp4Path,
          width: dims.width,
          height: dims.height,
          fps,
          durationSec: Math.min(180, Math.max(2, durationMs / 1000)),
          useNvenc,
          fontsDir: USER_FONTS_DIR,
        });

        await runServerFfmpegRender(ffArgs, APP_ROOT);
        encoderUsed = useNvenc
          ? 'FFmpeg libass + h264_nvenc (GPU)'
          : 'FFmpeg libass + libx264 (CPU)';
      }

      // Move completed video cleanly into the chosen destination folder with collision-safe naming
      fs.mkdirSync(safeDestination.targetDir, { recursive: true });
      const finalOut = resolveUniqueOutputFile(
        safeDestination.targetDir,
        outputFilename || 'kinetic-video',
        'mp4',
        conflictPolicy
      );
      moveFileCrossDevice(tempMp4Path, finalOut.filePath);
      rememberSavedExport(jobId, finalOut.filePath, finalOut.fileName);

      // Optional sidecar subtitle files saved alongside the rendered video with matching base name
      const savedSubtitles: string[] = [];
      if (includeSubtitles) {
        const matchedBase = finalOut.fileName.replace(/\.mp4$/i, '');
        if (srtContent && srtContent.trim()) {
          const srtTarget = resolveConfinedPath(safeDestination.targetDir, `${matchedBase}.srt`);
          fs.writeFileSync(srtTarget, srtContent, 'utf8');
          savedSubtitles.push(`${matchedBase}.srt`);
        }
        if (assContent && assContent.trim()) {
          const assTarget = resolveConfinedPath(safeDestination.targetDir, `${matchedBase}.ass`);
          fs.writeFileSync(assTarget, assContent, 'utf8');
          savedSubtitles.push(`${matchedBase}.ass`);
        }
        if (remotionCaptionsJson && remotionCaptionsJson.trim()) {
          const jsonTarget = resolveConfinedPath(
            safeDestination.targetDir,
            `${matchedBase}.captions.json`
          );
          fs.writeFileSync(jsonTarget, remotionCaptionsJson, 'utf8');
          savedSubtitles.push(`${matchedBase}.captions.json`);
        }
      }

      const stat = fs.statSync(finalOut.filePath);
      return res.json({
        jobId,
        engine,
        encoderUsed,
        downloadUrl: `/api/local/jobs/${jobId}/output.mp4`,
        outputFilePath: finalOut.filePath,
        savedFileName: finalOut.fileName,
        savedFolder: safeDestination.targetDir,
        renamedFromCollision: finalOut.renamedFromCollision,
        savedSubtitles,
        sizeBytes: stat.size,
        durationMs,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در رندر سرور-ساید';
      console.error('[POST /api/local/render]', err);
      return res.status(500).json({ error: `خطا در رندر ویدیو روی سرور: ${message}` });
    } finally {
      fs.rmSync(jobDir, { recursive: true, force: true });
      if (consumedStreamedUpload && fs.existsSync(consumedStreamedUpload)) {
        fs.rmSync(consumedStreamedUpload, { force: true });
      }
    }
  });

  app.get('/api/local/jobs/:jobId/output.mp4', (req, res) => {
    const parsedParams = jobIdParamSchema.safeParse(req.params);
    if (!parsedParams.success) {
      return res.status(400).json({ error: 'شناسه فایل نامعتبر است.' });
    }
    const { jobId } = parsedParams.data;
    try {
      const tracked = savedJobExports.get(jobId);
      const targetFile = tracked
        ? tracked.filePath
        : resolveConfinedPath(JOBS_ROOT, path.join(jobId, 'output.mp4'));
      const downloadFileName = tracked ? tracked.fileName : `kinetic-${jobId}.mp4`;

      if (!fs.existsSync(targetFile)) {
        return res.status(404).json({ error: 'فایل خروجی پیدا نشد.' });
      }
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', buildSafeContentDisposition(downloadFileName));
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

      const parsedBody = transcribeBodySchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        return res.status(400).json({ error: 'فایل صوتی معتبر ارسال نشده است.' });
      }

      const { audioBase64, mimeType, durationMs } = parsedBody.data;
      const allowedMime = /^audio\/(wav|mp3|mpeg|webm|ogg|mp4|m4a|flac)$/.test(mimeType)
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

      const parsedBody = normalizePersianBodySchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        return res.status(400).json({ error: 'لیست کلمات برای تصحیح نامعتبر یا خالی است.' });
      }

      const { words } = parsedBody.data;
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
