import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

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
          text: { type: 'string', description: 'Single spoken Persian or English word with proper ZWNJ.' },
          startMs: { type: 'integer', description: 'Word start time in milliseconds.' },
          endMs: { type: 'integer', description: 'Word end time in milliseconds.' },
          confidence: { type: 'number', description: 'Confidence score between 0 and 1.' },
          highlight: { type: 'boolean', description: 'True only for key hook words or technical terms.' },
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

  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/transcribe', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: 'کلید Gemini API در تنظیمات سرور تعریف نشده است. می‌توانید فایل JSON/SRT را ایمپورت کنید یا از ابزار تصحیح لوکال استفاده نمایید.',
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

      const allowedMime = mimeType && /^audio\/(wav|mp3|mpeg|webm|ogg|mp4|m4a|flac)$/.test(mimeType)
        ? mimeType
        : 'audio/wav';

      const durationHint =
        typeof durationMs === 'number' && durationMs > 0
          ? `Total audio duration is ${Math.round(durationMs)} milliseconds. Keep all startMs and endMs strictly within [0, ${Math.round(durationMs)}] in monotonic order.`
          : 'Provide accurate monotonic startMs and endMs in milliseconds for every spoken word.';

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an expert Persian (Farsi) ASR & forced-alignment specialist. Transcribe spoken Persian accurately including colloquial speech and mixed English technical terms (like RTX 4050, VRAM, Remotion, WhisperX, AI). Use proper Persian characters (ی, ک) and ZWNJ half-spaces (e.g., می‌خواهم, برنامه‌ها, کلمه‌به‌کلمه). Return strictly word-level JSON tokens with millisecond timestamps.',
        input: [
          {
            type: 'audio',
            mime_type: allowedMime,
            data: audioBase64,
          },
          {
            type: 'text',
            text: `Transcribe every spoken word in this audio clip into word-level caption tokens. ${durationHint} Mark 15-20% of the most impactful technical or hook words with highlight: true.`,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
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

      return res.json({
        language: parsed.language ?? 'fa',
        words,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطا در پردازش صوت';
      console.error('[POST /api/transcribe]', err);
      return res.status(500).json({ error: `خطا در استخراج زیرنویس: ${message}` });
    }
  });

  app.post('/api/normalize-persian', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: 'کلید Gemini API فعال نیست. از نرمال‌ساز آفلاین فارسی (قواعد هضم) استفاده کنید.',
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
          'You are a Persian subtitle copy-editor (Hazm + tech copy standards). Fix Persian spelling errors, missing ZWNJ half-spaces (می‌شود, نمی‌تواند, کلمه‌به‌کلمه, لپ‌تاپ, نرم‌افزار), Arabic ی/ک variants, and misspelled English tech brand/product names (e.g., RTX 4050, WhisperX, Remotion, VRAM, NVENC). CRITICAL: Keep the EXACT same array length and EXACT same id for every word so audio timestamps remain locked. Return JSON only.',
        input: JSON.stringify({ words: compact }),
        generation_config: {
          thinking_level: 'low',
        },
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

      return res.json({
        words: merged,
        notes: parsed.notes ?? [],
      });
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
