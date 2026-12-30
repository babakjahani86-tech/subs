import type { WordToken } from '../types/subtitle';

/**
 * Generates deterministic speech-synced waveform bar heights [0.14..1.0]
 * from word timing envelopes when no decoded audio buffer is loaded yet.
 */
export function computeWaveformPeaksFromWords(
  words: WordToken[],
  durationMs: number,
  barCount = 64
): number[] {
  const safeDuration = Math.max(1000, durationMs);
  const count = Math.max(12, Math.min(128, Math.floor(barCount)));
  const peaks: number[] = [];

  for (let i = 0; i < count; i++) {
    const tStart = (i / count) * safeDuration;
    const tEnd = ((i + 1) / count) * safeDuration;
    const tMid = (tStart + tEnd) / 2;

    const overlapping = words.find((w) => w.startMs <= tEnd && w.endMs >= tStart);
    if (!overlapping) {
      // Quiet studio room floor between phrases
      const floor = 0.14 + (Math.sin(i * 1.7) * 0.5 + 0.5) * 0.08;
      peaks.push(Number(floor.toFixed(3)));
      continue;
    }

    const span = Math.max(1, overlapping.endMs - overlapping.startMs);
    const localPos = Math.max(0, Math.min(1, (tMid - overlapping.startMs) / span));
    // Natural speech attack/release envelope + subtle harmonic variation
    const envelope = Math.sin(localPos * Math.PI);
    const harmonic = 0.65 + 0.35 * Math.abs(Math.sin(i * 2.31 + overlapping.text.length));
    const emphasisBoost = overlapping.highlight ? 0.18 : 0;
    const height = Math.min(1, Math.max(0.24, 0.28 + envelope * 0.56 * harmonic + emphasisBoost));
    peaks.push(Number(height.toFixed(3)));
  }

  return peaks;
}

/**
 * Extracts real RMS waveform bar peaks [0.14..1.0] from an AudioBuffer or uploaded media file.
 */
export async function extractWaveformPeaksFromFile(
  file: File,
  barCount = 64
): Promise<number[] | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    const count = Math.max(12, Math.min(128, Math.floor(barCount)));
    const blockSize = Math.max(1, Math.floor(channelData.length / count));

    const raw: number[] = [];
    let maxRms = 0.001;
    for (let i = 0; i < count; i++) {
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      const stride = Math.max(1, Math.floor((end - start) / 160));
      let sumSq = 0;
      let samples = 0;
      for (let j = start; j < end; j += stride) {
        const s = channelData[j] ?? 0;
        sumSq += s * s;
        samples++;
      }
      const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
      raw.push(rms);
      if (rms > maxRms) maxRms = rms;
    }

    return raw.map((val) => {
      const norm = Math.pow(val / maxRms, 0.72);
      return Number(Math.min(1, Math.max(0.14, 0.14 + norm * 0.86)).toFixed(3));
    });
  } catch {
    return null;
  } finally {
    if (ctx) {
      await ctx.close().catch(() => undefined);
    }
  }
}
