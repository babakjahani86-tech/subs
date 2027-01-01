import { z } from 'zod';
import { CUSTOM_FONT_ID_REGEX } from './fontRegistry';

const wordTokenSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().min(1).max(200),
  startMs: z.number().finite().min(0),
  endMs: z.number().finite().min(0),
  confidence: z.number().finite().min(0).max(1).optional().default(0.95),
  highlight: z.boolean().optional(),
});

const styleConfigSchema = z
  .object({
    preset: z
      .enum(['kinetic-box', 'word-pop', 'editorial-clean', 'fluorescent-sweep', 'hook-impact'])
      .optional(),
    fontFamily: z.string().min(1).max(80).optional(),
    customFontId: z.string().regex(CUSTOM_FONT_ID_REGEX).optional(),
    fontSize: z.number().finite().min(16).max(200).optional(),
    horizontalPosition: z.number().finite().min(5).max(95).optional(),
    verticalPosition: z.number().finite().min(5).max(95).optional(),
    boxMaxWidthPct: z.number().finite().min(30).max(100).optional(),
    textColor: z.string().max(40).optional(),
    activeColor: z.string().max(40).optional(),
    emphasisColor: z.string().max(40).optional(),
    boxColor: z.string().max(40).optional(),
    strokeWidth: z.number().finite().min(0).max(20).optional(),
    strokeColor: z.string().max(40).optional(),
    shadowPreset: z.enum(['none', 'soft', 'hard', 'glow', 'backdrop']).optional(),
    shadowColor: z.string().max(40).optional(),
    shadowBlur: z.number().finite().min(0).max(60).optional(),
    shadowOffsetY: z.number().finite().min(0).max(40).optional(),
    boxRadius: z.number().finite().min(0).max(48).optional(),
    boxOpacity: z.number().finite().min(0).max(100).optional(),
    letterSpacing: z.number().finite().min(-5).max(20).optional(),
    lineHeight: z.number().finite().min(1).max(2.5).optional(),
    activeScale: z.number().finite().min(0.8).max(2.5).optional(),
    fps: z.union([z.literal(30), z.literal(60)]).optional(),
  })
  .passthrough();

export const transcribeBodySchema = z.object({
  audioBase64: z.string().min(16),
  mimeType: z.string().min(3).max(80).optional().default('audio/wav'),
  durationMs: z.number().finite().positive().max(3_600_000).optional(),
});

export const localTranscribeBodySchema = z
  .object({
    audioBase64: z.string().min(16).optional(),
    uploadId: z.string().regex(/^upl_[a-f0-9]{16}$/).optional(),
    fileExtension: z.string().min(1).max(10).optional().default('wav'),
    model: z.enum(['large-v3', 'large-v3-turbo', 'medium', 'small']).optional().default('large-v3'),
    computeType: z.enum(['int8_float16', 'float16', 'int8', 'float32']).optional().default('int8_float16'),
    separateVocals: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.audioBase64 || data.uploadId), {
    message: 'Either audioBase64 or uploadId is required.',
  });

export const localRealignBodySchema = z
  .object({
    audioBase64: z.string().min(16).optional(),
    uploadId: z.string().regex(/^upl_[a-f0-9]{16}$/).optional(),
    fileExtension: z.string().min(1).max(10).optional().default('wav'),
    correctedText: z.string().trim().min(1).max(200_000),
    model: z.enum(['large-v3', 'large-v3-turbo', 'medium', 'small']).optional().default('large-v3'),
    computeType: z.enum(['int8_float16', 'float16', 'int8', 'float32']).optional().default('int8_float16'),
    separateVocals: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.audioBase64 || data.uploadId), {
    message: 'Either audioBase64 or uploadId is required.',
  });

export const normalizePersianBodySchema = z.object({
  words: z.array(wordTokenSchema).min(1).max(10_000),
});

export const localRenderBodySchema = z.object({
  engine: z.enum(['ffmpeg-libass', 'remotion-nvenc']).optional().default('ffmpeg-libass'),
  assContent: z.string().max(2_000_000).optional(),
  srtContent: z.string().max(2_000_000).optional(),
  remotionCaptionsJson: z.string().max(4_000_000).optional(),
  styleConfig: styleConfigSchema.optional(),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).optional().default('9:16'),
  durationMs: z.number().finite().min(500).max(3_600_000).optional().default(14800),
  fps: z.union([z.literal(30), z.literal(60)]).optional().default(30),
  videoBase64: z.string().optional(),
  uploadId: z.string().regex(/^upl_[a-f0-9]{16}$/).optional(),
  videoExt: z.string().min(1).max(10).optional().default('mp4'),
  concurrency: z.number().int().min(1).max(4).optional().default(2),
  outputFilename: z.string().max(120).optional(),
  outputDir: z.string().max(320).optional(),
  outputSubfolder: z.string().max(160).optional(),
  conflictPolicy: z.enum(['rename', 'overwrite']).optional().default('rename'),
  includeSubtitles: z.boolean().optional().default(false),
});

export const localSaveTextFileBodySchema = z.object({
  filename: z.string().min(1).max(120),
  format: z.enum(['srt', 'ass', 'captions.json']),
  content: z.string().min(1).max(4_000_000),
  outputDir: z.string().max(320).optional(),
  outputSubfolder: z.string().max(160).optional(),
  conflictPolicy: z.enum(['rename', 'overwrite']).optional().default('rename'),
});

export const provisionPlanBodySchema = z.object({
  profile: z.enum(['express', 'full']).optional().default('express'),
  httpsProxy: z.string().max(300).optional().default(''),
  hfEndpoint: z.string().max(300).optional().default('https://huggingface.co'),
  runAuditAfter: z.boolean().optional().default(true),
  selectedSteps: z
    .array(z.enum(['uv', 'python', 'node', 'ffmpeg', 'remotion', 'models']))
    .min(1)
    .max(6)
    .optional(),
});

export const fontIdParamSchema = z.object({
  id: z.string().regex(CUSTOM_FONT_ID_REGEX, 'Invalid font identifier'),
});

export const jobIdParamSchema = z.object({
  jobId: z.string().regex(/^[a-zA-Z0-9_-]{4,64}$/, 'Invalid render job ID'),
});
