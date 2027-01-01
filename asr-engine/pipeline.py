#!/usr/bin/env python3
"""
100% Local Persian ASR + Forced Alignment Pipeline for ASUS ROG Strix G16 (G614JU).

Sequential stages (strictly under 4.5 GB peak VRAM on RTX 4050 6GB):
  1. FFmpeg -> 16kHz Mono PCM WAV
  2. Optional Vocal Separation -> python-audio-separator (chunk_duration=180s)
  3. ASR -> faster-whisper (large-v3, int8_float16) + Silero VAD
  4. Forced VRAM Flush (del model; gc.collect(); torch.cuda.empty_cache())
  5. Forced Alignment -> WhisperX + jonatasgrosman/wav2vec2-large-xlsr-53-persian (~40ms precision)
  6. Persian Typography -> Hazm ZWNJ & BiDi Normalization -> @remotion/captions JSON

Also supports `--realign corrected.txt` using `stable-ts` after 15-second human QA edits!
"""

from __future__ import annotations

import argparse
import json
import logging
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from persian_normalizer import PersianSubtitleNormalizer, to_remotion_captions_schema
from vram_guard import flush_vram, sequential_vram_stage

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("asr_engine.pipeline")

DEFAULT_ALIGN_MODEL = "jonatasgrosman/wav2vec2-large-xlsr-53-persian"


def extract_wav_16k_mono(input_media: Path, output_wav: Path, ffmpeg_bin: str = "ffmpeg") -> Path:
    """Extracts 16kHz mono 16-bit PCM WAV required by Silero VAD, Whisper, and wav2vec2."""
    if not shutil.which(ffmpeg_bin):
        raise RuntimeError(f"FFmpeg binary '{ffmpeg_bin}' not found on PATH.")

    cmd = [
        ffmpeg_bin,
        "-y",
        "-i",
        str(input_media),
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        str(output_wav),
    ]
    logger.info("Extracting 16kHz mono WAV: %s -> %s", input_media.name, output_wav.name)
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    return output_wav


def separate_vocals_chunked(wav_path: Path, work_dir: Path, chunk_duration: int = 180) -> Path:
    """Runs chunked vocal separation via python-audio-separator so 6GB VRAM never hits OOM."""
    from audio_separator.separator import Separator  # type: ignore

    with sequential_vram_stage("vocal-separation"):
        sep = Separator(
            output_dir=str(work_dir),
            output_format="WAV",
            chunk_duration=chunk_duration,
        )
        sep.load_model("UVR-MDX-NET-Inst_HQ_3.onnx")
        output_files = sep.separate(str(wav_path))
        vocals_file = next(
            (Path(work_dir) / f for f in output_files if "vocal" in f.lower()),
            Path(work_dir) / output_files[0],
        )
        del sep
    return vocals_file


def transcribe_faster_whisper(
    audio_path: Path,
    model_size: str = "large-v3",
    compute_type: str = "int8_float16",
    device: str = "cuda",
    use_vad: bool = True,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Runs CTranslate2 faster-whisper with Silero VAD and returns segments + fallback word list."""
    from faster_whisper import WhisperModel  # type: ignore

    segments_out: list[dict[str, Any]] = []
    words_out: list[dict[str, Any]] = []

    with sequential_vram_stage(f"faster-whisper-{model_size}-{compute_type}"):
        model = WhisperModel(model_size, device=device, compute_type=compute_type)
        seg_iter, info = model.transcribe(
            str(audio_path),
            language="fa",
            beam_size=5,
            vad_filter=use_vad,
            vad_parameters={"min_silence_duration_ms": 350} if use_vad else None,
            word_timestamps=True,
            condition_on_previous_text=True,
        )
        logger.info(
            "Detected language=%s (prob=%.2f), duration=%.2fs",
            info.language,
            info.language_probability,
            info.duration,
        )

        for seg in seg_iter:
            text = seg.text.strip()
            if not text:
                continue
            segments_out.append({"text": text, "start": float(seg.start), "end": float(seg.end)})
            if seg.words:
                for w in seg.words:
                    wt = (w.word or "").strip()
                    if wt:
                        words_out.append(
                            {
                                "text": wt,
                                "startMs": int(round(float(w.start) * 1000)),
                                "endMs": int(round(float(w.end) * 1000)),
                                "confidence": float(getattr(w, "probability", 0.9)),
                            }
                        )
        del model

    return segments_out, words_out


def align_with_whisperx_persian(
    audio_path: Path,
    segments: list[dict[str, Any]],
    device: str = "cuda",
    align_model_name: str = DEFAULT_ALIGN_MODEL,
) -> list[dict[str, Any]]:
    """Locks Persian word boundaries to ~40ms precision using wav2vec2 Persian forced alignment."""
    import whisperx  # type: ignore

    aligned_words: list[dict[str, Any]] = []

    with sequential_vram_stage("whisperx-persian-alignment"):
        audio = whisperx.load_audio(str(audio_path))
        align_model, metadata = whisperx.load_align_model(
            language_code="fa",
            device=device,
            model_name=align_model_name,
        )
        result = whisperx.align(
            segments,
            align_model,
            metadata,
            audio,
            device=device,
            return_char_alignments=False,
        )
        for seg in result.get("segments", []):
            for w in seg.get("words", []):
                word_str = str(w.get("word", "")).strip()
                if not word_str:
                    continue
                if "start" not in w or "end" not in w:
                    continue
                aligned_words.append(
                    {
                        "text": word_str,
                        "startMs": int(round(float(w["start"]) * 1000)),
                        "endMs": int(round(float(w["end"]) * 1000)),
                        "confidence": float(w.get("score", 0.92)),
                    }
                )
        del align_model
        del metadata

    return aligned_words


def realign_edited_text_stable_ts(
    audio_path: Path,
    corrected_text: str,
    model_size: str = "large-v3",
    device: str = "cuda",
) -> list[dict[str, Any]]:
    """
    Re-locks timestamps after human QA edits (adding/deleting/fixing Persian words)
    via stable-ts forced alignment without needing separate manual timing edits.
    """
    import stable_whisper  # type: ignore

    words_out: list[dict[str, Any]] = []
    with sequential_vram_stage("stable-ts-realign"):
        model = stable_whisper.load_faster_whisper(
            model_size,
            device=device,
            compute_type="int8_float16" if device == "cuda" else "int8",
        )
        result = model.align(str(audio_path), corrected_text, language="fa")
        for seg in result.segments:
            for w in seg.words:
                wt = str(w.word).strip()
                if wt:
                    words_out.append(
                        {
                            "text": wt,
                            "startMs": int(round(float(w.start) * 1000)),
                            "endMs": int(round(float(w.end) * 1000)),
                            "confidence": float(getattr(w, "probability", 0.94)),
                        }
                    )
        del model

    return words_out


def detect_device(requested: str) -> tuple[str, str]:
    """Resolves CUDA vs CPU gracefully and selects safe compute_type."""
    if requested == "cpu":
        return "cpu", "int8"
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            return "cuda", "int8_float16"
    except Exception:
        pass
    logger.warning("CUDA GPU not available in this environment; falling back to CPU int8.")
    return "cpu", "int8"


def run_pipeline(args: argparse.Namespace) -> list[dict[str, Any]]:
    input_path = Path(args.input).resolve()
    output_path = Path(args.output).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    work_dir = output_path.parent / ".asr_tmp"
    work_dir.mkdir(parents=True, exist_ok=True)

    wav_path = work_dir / f"{input_path.stem}.16k.wav"
    extract_wav_16k_mono(input_path, wav_path, ffmpeg_bin=args.ffmpeg)

    device, default_compute = detect_device(args.device)
    compute_type = args.compute_type or default_compute

    target_audio = wav_path
    if args.separate_vocals:
        target_audio = separate_vocals_chunked(wav_path, work_dir, chunk_duration=180)

    if args.realign_text:
        corrected_text = Path(args.realign_text).read_text(encoding="utf-8").strip()
        raw_words = realign_edited_text_stable_ts(
            target_audio,
            corrected_text,
            model_size=args.model,
            device=device,
        )
    else:
        segments, fallback_words = transcribe_faster_whisper(
            target_audio,
            model_size=args.model,
            compute_type=compute_type,
            device=device,
            use_vad=not args.no_vad,
        )
        flush_vram("post-faster-whisper")

        if not args.no_align and segments:
            try:
                raw_words = align_with_whisperx_persian(
                    target_audio,
                    segments,
                    device=device,
                    align_model_name=args.align_model,
                )
            except Exception as exc:
                logger.warning(
                    "WhisperX alignment failed (%s); falling back to faster-whisper word timestamps.",
                    exc,
                )
                raw_words = fallback_words
        else:
            raw_words = fallback_words

    normalizer = PersianSubtitleNormalizer()
    normalized = normalizer.normalize_word_list(raw_words)
    captions = to_remotion_captions_schema(normalized)

    output_path.write_text(
        json.dumps(captions, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    logger.info("Saved %d Persian word tokens -> %s", len(captions), output_path)
    return captions


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Local Persian ASR + WhisperX Alignment + Hazm Pipeline (ASUS ROG Strix G16 G614JU)"
    )
    parser.add_argument("--input", required=True, help="Path to input video/audio file")
    parser.add_argument("--output", required=True, help="Path to output @remotion/captions JSON")
    parser.add_argument("--model", default="large-v3", help="Whisper model (large-v3 or large-v3-turbo)")
    parser.add_argument("--compute-type", default="", help="Override CTranslate2 compute_type (default: int8_float16 on CUDA)")
    parser.add_argument("--device", default="cuda", choices=["cuda", "cpu"], help="Execution device")
    parser.add_argument("--align-model", default=DEFAULT_ALIGN_MODEL, help="HuggingFace wav2vec2 Persian model")
    parser.add_argument("--separate-vocals", action="store_true", help="Run chunked vocal separation before ASR")
    parser.add_argument("--no-vad", action="store_true", help="Disable Silero VAD filter")
    parser.add_argument("--no-align", action="store_true", help="Skip WhisperX forced alignment")
    parser.add_argument("--realign-text", default="", help="Path to human-edited Persian text file for stable-ts re-alignment")
    parser.add_argument("--ffmpeg", default="ffmpeg", help="FFmpeg binary path")
    return parser.parse_args()


if __name__ == "__main__":
    try:
        run_pipeline(parse_args())
    except Exception as error:
        logger.error("Pipeline failed: %s", error)
        sys.exit(1)
