import type { PipelineConfig, PipelineDiagnostics, PipelineStageMetric } from '../types/subtitle';

/**
 * Computes realistic sequential vs simultaneous VRAM and RAM budgets for
 * ASUS ROG Strix G16 (G614JU RTX 4050 6GB / G614JV RTX 4060 8GB).
 */
export function analyzePipelineBudget(config: PipelineConfig): PipelineDiagnostics {
  const vramLimitGb = config.gpuModel === 'rtx4050-6gb' ? 6.0 : 8.0;
  // Safe operational ceiling leaves ~0.6GB headroom for Windows DWM + CUDA context
  const safeVramCeiling = vramLimitGb - 0.6;

  const whisperVram =
    config.whisperModel === 'large-v3-fp16'
      ? 4.9
      : config.whisperModel === 'large-v3-int8'
      ? 2.5
      : 1.9;

  const whisperLabel =
    config.whisperModel === 'large-v3-fp16'
      ? 'large-v3 (float16)'
      : config.whisperModel === 'large-v3-int8'
      ? 'large-v3 (int8_float16)'
      : 'large-v3-turbo (int8_float16)';

  const renderRam =
    config.renderEngine === 'remotion-nvenc'
      ? 3.8 + config.remotionConcurrency * 2.2
      : 2.1;

  const stages: PipelineStageMetric[] = [
    {
      id: 'ffmpeg-vad',
      title: '۱. استخراج صدا و فیلتر سکوت',
      tool: config.useSileroVad ? 'FFmpeg 16kHz WAV + Silero VAD' : 'FFmpeg 16kHz WAV',
      vramGb: 0.1,
      ramGb: 1.2,
      enabled: true,
      note: 'حذف سکوت و جلوگیری از توهم متنی Whisper',
    },
    {
      id: 'vocal-sep',
      title: '۲. جداسازی وکال از موزیک',
      tool: 'python-audio-separator (chunk_duration=180s)',
      vramGb: 1.6,
      ramGb: 2.8,
      enabled: config.useVocalSeparation,
      note: 'تکه‌تکه پردازش می‌شود تا روی ۶ گیگابایت OOM نشود',
    },
    {
      id: 'faster-whisper',
      title: '۳. تبدیل گفتار به متن فارسی (ASR)',
      tool: `faster-whisper · ${whisperLabel}`,
      vramGb: whisperVram,
      ramGb: 3.4,
      enabled: true,
      note:
        config.whisperModel === 'large-v3-int8'
          ? 'بهترین تعادل دقت محاوره فارسی و مصرف VRAM زیر ۳ گیگابایت'
          : config.whisperModel === 'large-v3-fp16'
          ? 'مصرف VRAM سنگین؛ روی RTX 4050 بسیار نزدیک به مرز OOM است'
          : 'سرعت بالا اما دقت کمی پایین‌تر روی محاوره و اصطلاحات فارسی',
    },
    {
      id: 'whisperx-align',
      title: '۴. هم‌ترازی دقیق کلمه‌به‌کلمه',
      tool: 'WhisperX + m3hrdadfi/wav2vec2-large-xlsr-persian-v3',
      vramGb: 1.4,
      ramGb: 2.9,
      enabled: config.useWhisperXAlign,
      note: 'کاهش خطای تایمینگ از ۲۰۰ms به حدود ۴۰ms روی لب گوینده',
    },
    {
      id: 'local-llm',
      title: '۵. تصحیح هوشمند فارسی (اختیاری)',
      tool: 'Ollama (7B/8B Q4_K_M) + Hazm',
      vramGb: 4.6,
      ramGb: 5.5,
      enabled: config.useLocalLlmQa,
      note: 'فقط پس از تخلیه کامل VRAM از Whisper و Alignment اجرا شود',
    },
    {
      id: 'render',
      title: '۶. رندر موشن کینتیک و انکود نهایی',
      tool:
        config.renderEngine === 'remotion-nvenc'
          ? `Remotion Chromium (concurrency=${config.remotionConcurrency}) + h264_nvenc`
          : 'FFmpeg libass (HarfBuzz RTL) + h264_nvenc',
      vramGb: config.renderEngine === 'remotion-nvenc' ? 1.5 : 0.7,
      ramGb: Number(renderRam.toFixed(1)),
      enabled: true,
      note:
        config.renderEngine === 'remotion-nvenc'
          ? 'انکود سخت‌افزاری نسل ۸ انویدیا (NVENC) روی RTX 4050'
          : 'سریع‌ترین رندر ممکن با مصرف رم حداقلی و انیمیشن ساده‌تر',
    },
  ];

  const activeStages = stages.filter((s) => s.enabled);

  const peakVramGb = config.sequentialVramCleanup
    ? Number(Math.max(...activeStages.map((s) => s.vramGb)).toFixed(2))
    : Number(
        activeStages
          .filter((s) => s.id !== 'render')
          .reduce((sum, s) => sum + s.vramGb, 0)
          .toFixed(2)
      );

  // Add base OS overhead (~5.2GB on Windows 11)
  const osBaseRam = 5.2;
  const peakRamGb = Number((osBaseRam + Math.max(...activeStages.map((s) => s.ramGb))).toFixed(1));

  const vramSafe = peakVramGb <= safeVramCeiling;
  const ramSafe = peakRamGb <= config.systemRamGb - 1.2;

  const warnings: string[] = [];

  if (!config.sequentialVramCleanup) {
    warnings.push(
      'تخلیه ترتیبی VRAM خاموش است: نگه‌داشتن هم‌زمان Whisper، Alignment و LLM روی ۶ گیگابایت باعث خطای حتمی CUDA Out-of-Memory می‌شود.'
    );
  }
  if (!vramSafe) {
    warnings.push(
      `مصرف پیک VRAM (${peakVramGb} GB) از سقف امن کارت گرافیک (${safeVramCeiling.toFixed(1)} GB) عبور می‌کند. حالت int8_float16 و تخلیه ترتیبی را فعال کنید.`
    );
  }
  if (
    config.renderEngine === 'remotion-nvenc' &&
    config.systemRamGb === 16 &&
    config.remotionConcurrency > 3
  ) {
    warnings.push(
      `روی ۱۶ گیگابایت رم، تنظیم concurrency=${config.remotionConcurrency} باعث باز شدن هم‌زمان چندین تب Chromium و کندی شدید روی حافظه مجازی می‌شود. مقدار ۲ یا ۳ را انتخاب کنید.`
    );
  }
  if (!ramSafe && warnings.length === 0) {
    warnings.push(
      `مصرف پیک رم سیستم (${peakRamGb} GB) به ظرفیت ${config.systemRamGb} GB بسیار نزدیک است؛ هنگام رندر مرورگرهای اضافه را ببندید.`
    );
  }
  if (!config.useSileroVad) {
    warnings.push(
      'غیرفعال کردن Silero VAD ریسک توهم متنی (Hallucination) در بخش‌های سکوت و موزیک ویدیو را افزایش می‌دهد.'
    );
  }

  return {
    vramLimitGb,
    peakVramGb,
    peakRamGb,
    vramSafe,
    ramSafe,
    warnings,
    stages,
  };
}

/**
 * Generates tailored Python ASR + Alignment + Hazm pipeline code for asr-engine/pipeline.py
 */
export function generatePipelinePython(config: PipelineConfig): string {
  const computeType = config.whisperModel === 'large-v3-fp16' ? 'float16' : 'int8_float16';
  const modelName = config.whisperModel === 'large-v3-turbo-int8' ? 'large-v3-turbo' : 'large-v3';
  const batchSize = config.gpuModel === 'rtx4050-6gb' ? 8 : 12;

  return `"""
ASUS ROG Strix G16 (${config.gpuModel === 'rtx4050-6gb' ? 'G614JU · RTX 4050 6GB' : 'G614JV · RTX 4060 8GB'})
Sequential Persian ASR + Forced Alignment + Hazm Normalization Pipeline
Output schema matches @remotion/captions directly.
"""
import gc
import json
import subprocess
from pathlib import Path
import torch
from faster_whisper import WhisperModel
${config.useWhisperXAlign ? 'import whisperx' : '# WhisperX alignment disabled in current profile'}
from hazm import Normalizer


def flush_vram() -> None:
    """Mandatory VRAM eviction between stages for 6GB GPUs."""
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
        torch.cuda.ipc_collect()


def extract_wav_16k(video_path: Path, wav_path: Path) -> None:
    cmd = [
        "ffmpeg", "-y", "-i", str(video_path),
        "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1",
        str(wav_path),
    ]
    subprocess.run(cmd, check=True)


def run_pipeline(video_file: str, output_json: str) -> None:
    video_path = Path(video_file)
    wav_path = video_path.with_suffix(".16k.wav")
    extract_wav_16k(video_path, wav_path)
    audio_target = wav_path
${
  config.useVocalSeparation
    ? `
    # Stage 2: Chunked vocal separation (safe on 6GB VRAM)
    from audio_separator.separator import Separator
    sep = Separator(output_dir=str(video_path.parent), chunk_duration=180)
    sep.load_model("UVR-MDX-NET-Inst_HQ_3.onnx")
    stems = sep.separate(str(wav_path))
    audio_target = Path(stems[0])
    del sep
    flush_vram()
`
    : ''
}
    # Stage 3: faster-whisper (${modelName} · ${computeType})
    model = WhisperModel(
        "${modelName}",
        device="cuda",
        compute_type="${computeType}",
    )
    segments, _ = model.transcribe(
        str(audio_target),
        language="fa",
        beam_size=5,
        vad_filter=${config.useSileroVad ? 'True' : 'False'},
        word_timestamps=True,
    )
    raw_segments = [
        {"text": seg.text.strip(), "start": seg.start, "end": seg.end}
        for seg in segments
    ]
${
  config.sequentialVramCleanup
    ? `
    # CRITICAL: Free Whisper before loading alignment / LLM
    del model
    flush_vram()
`
    : '    # WARNING: Sequential VRAM cleanup disabled'
}
${
  config.useWhisperXAlign
    ? `    # Stage 4: Persian Forced Alignment (~40ms lip-sync precision)
    audio = whisperx.load_audio(str(audio_target))
    align_model, metadata = whisperx.load_align_model(
        language_code="fa",
        device="cuda",
        model_name="m3hrdadfi/wav2vec2-large-xlsr-persian-v3",
    )
    aligned = whisperx.align(
        raw_segments, align_model, metadata, audio,
        device="cuda", return_char_alignments=False,
    )
    del align_model
    flush_vram()

    raw_words = [
        w for seg in aligned["segments"] for w in seg.get("words", [])
        if "start" in w and "end" in w
    ]`
    : `    raw_words = [
        {"word": seg["text"], "start": seg["start"], "end": seg["end"], "score": 0.9}
        for seg in raw_segments
    ]`
}

    # Stage 5: Hazm Persian ZWNJ & character normalization
    normalizer = Normalizer()
    captions = []
    for idx, item in enumerate(raw_words):
        clean_word = normalizer.normalize(item["word"].strip())
        start_ms = int(round(item["start"] * 1000))
        end_ms = max(start_ms + 80, int(round(item["end"] * 1000)))
        captions.append({
            "text": clean_word if idx == 0 else f" {clean_word}",
            "startMs": start_ms,
            "endMs": end_ms,
            "timestampMs": (start_ms + end_ms) // 2,
            "confidence": round(float(item.get("score", 0.92)), 3),
        })

    Path(output_json).write_text(
        json.dumps(captions, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Exported {len(captions)} Persian tokens (batch_size=${batchSize}) -> {output_json}")


if __name__ == "__main__":
    run_pipeline("input/reel.mp4", "motion-studio/public/captions.json")
`;
}

/**
 * Generates tailored Remotion Persian RTL component + NVENC render command
 */
export function generateRemotionComponent(config: PipelineConfig): string {
  const concurrency = config.remotionConcurrency;
  return `// motion-studio/src/PersianCaption.tsx
// Render on G614JU:
// npx remotion render PersianReel out/final.mp4 \\
//   --concurrency=${concurrency} --codec=h264 --crf=18 --gl=angle \\
//   --ffmpeg-override="h264_nvenc"

import React, { useMemo } from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { createTikTokStyleCaptions, type Caption } from '@remotion/captions';

interface Props {
  captions: Caption[];
}

export const PersianCaptionOverlay: React.FC<Props> = ({ captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;

  const { pages } = useMemo(
    () =>
      createTikTokStyleCaptions({
        captions,
        combineTokensWithinMilliseconds: 950,
      }),
    [captions]
  );

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.startMs + p.durationMs
  );

  if (!activePage) return null;

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 260,
        direction: 'rtl',
        fontFamily: "'Vazirmatn', sans-serif",
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '12px',
          maxWidth: '86%',
          direction: 'rtl',
          unicodeBidi: 'plaintext',
        }}
      >
        {activePage.tokens.map((token, idx) => {
          const isActive =
            currentTimeMs >= token.fromMs && currentTimeMs <= token.toMs;
          const tokenStartFrame = Math.round((token.fromMs / 1000) * fps);
          const pop = spring({
            frame: Math.max(0, frame - tokenStartFrame),
            fps,
            config: { damping: 14, stiffness: 220, mass: 0.85 },
          });

          return (
            <span
              key={\`\${token.fromMs}-\${idx}\`}
              style={{
                fontSize: 64,
                fontWeight: 800,
                padding: '6px 14px',
                borderRadius: 14,
                color: isActive ? '#0B0E14' : '#F8FAFC',
                backgroundColor: isActive ? '#F59E0B' : 'transparent',
                transform: isActive ? \`scale(\${1 + 0.14 * pop})\` : 'scale(1)',
                textShadow: isActive ? 'none' : '0 4px 18px rgba(0,0,0,0.85)',
                unicodeBidi: 'isolate',
              }}
            >
              {token.text.trim()}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
`;
}

/**
 * Generates setup script for Windows PowerShell (G614JU CUDA 12.8 + uv + pnpm + Remotion skills)
 */
export function generateSetupScript(config: PipelineConfig): string {
  return `# PowerShell Setup for ASUS ROG Strix G16 (${config.gpuModel === 'rtx4050-6gb' ? 'G614JU RTX 4050 6GB' : 'G614JV RTX 4060 8GB'})
# Prerequisites: NVIDIA Driver (latest), CUDA Toolkit 12.8, FFmpeg (NVENC + libass), Node.js 22 LTS, uv

# 1. Create isolated Python 3.11 ASR environment with uv
cd asr-engine
uv venv --python 3.11
.\\.venv\\Scripts\\Activate.ps1

# 2. Install PyTorch CUDA 12.8 + ASR packages WITHOUT overwriting CUDA torch with CPU wheels
uv pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
uv pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
${config.useVocalSeparation ? 'uv pip install "audio-separator[gpu]" --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match' : '# Optional vocal separation skipped'}

# 3. Mandatory CUDA verification gate (must print True)
.\\.venv\\Scripts\\python.exe -c "import torch; print(torch.__version__, 'CUDA:', torch.cuda.is_available(), torch.cuda.get_device_name(0) if torch.cuda.is_available() else '')"
ffmpeg -hide_banner -encoders | Select-String "nvenc"

# 4. Install Remotion Motion Studio & Official Agent Skills at repo root
cd ..\\motion-studio
pnpm install
cd ..
npx skills add remotion-dev/skills
`;
}

/**
 * Generates the 3 custom .claude/skills markdown rules recommended in the roadmap
 */
export function generateAgentSkills(config: PipelineConfig): string {
  return `# .claude/skills/persian-rtl-captions.md
---
name: persian-rtl-captions
description: Enforce Persian RTL typography, BiDi isolation, and ZWNJ-safe kinetic chunking.
---
- Always set \`direction: rtl\` on caption containers and \`unicode-bidi: plaintext\` on mixed Persian/English lines.
- Wrap English tokens (RTX 4050, VRAM, AI) with \`unicode-bidi: isolate\` so punctuation never flips.
- Chunk captions into 2-4 words (max 20 chars) and NEVER split a ZWNJ (\\u200C) compound word across lines.
- Use variable Persian fonts (Vazirmatn or Peyda) at weight 700-800 for sharp spring scaling.

---

# .claude/skills/vram-6gb-orchestrator.md
---
name: vram-6gb-orchestrator
description: Strict sequential GPU execution for ${config.gpuModel === 'rtx4050-6gb' ? '6GB VRAM (RTX 4050 G614JU)' : '8GB VRAM (RTX 4060 G614JV)'}.
---
- Never keep faster-whisper, wav2vec2 alignment, and local LLM resident in VRAM simultaneously.
- After every stage, run: \`del model; gc.collect(); torch.cuda.empty_cache()\`.
- Keep faster-whisper on \`compute_type="${config.whisperModel === 'large-v3-fp16' ? 'float16' : 'int8_float16'}"\` and audio-separator on \`chunk_duration=180\`.

---

# .claude/skills/g614ju-render-profile.md
---
name: g614ju-render-profile
description: Memory-safe Remotion Chromium concurrency and NVENC hardware encoding profile.
---
- On ${config.systemRamGb}GB RAM, cap Remotion \`--concurrency=${config.remotionConcurrency}\` to prevent Chromium RAM thrashing.
- Always route final H.264/HEVC encoding through NVIDIA 8th-gen \`h264_nvenc\` to keep CPU thermals and fan noise low.
`;
}
