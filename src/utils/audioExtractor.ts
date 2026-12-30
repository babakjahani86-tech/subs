/**
 * Extracts mono 16kHz 16-bit PCM WAV (matching FFmpeg step 1 in the local pipeline)
 * and computes normalized waveform peaks directly in the browser via Web Audio API.
 */
export interface ExtractedAudioResult {
  wavBase64: string;
  durationMs: number;
  waveform: number[];
}

function encodeWav16kMono(samples: Float32Array, sampleRate: number): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function computeWaveformPeaks(samples: Float32Array, barCount = 96): number[] {
  if (samples.length === 0) return Array(barCount).fill(0.15);
  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  const peaks: number[] = [];
  let maxPeak = 0.01;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    for (let j = start; j < end; j++) {
      const sample = samples[j] ?? 0;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    peaks.push(rms);
    if (rms > maxPeak) maxPeak = rms;
  }

  return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

export async function extractAudio16kWavFromFile(file: File): Promise<ExtractedAudioResult> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const durationMs = Math.round(decoded.duration * 1000);
    // Cap to 180 seconds for browser API payload safety
    const cappedSeconds = Math.min(decoded.duration, 180);
    const targetRate = 16000;
    const frameCount = Math.max(1, Math.floor(cappedSeconds * targetRate));

    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    const channelData = rendered.getChannelData(0);
    const wavBytes = encodeWav16kMono(channelData, targetRate);
    const waveform = computeWaveformPeaks(channelData, 96);

    return {
      wavBase64: uint8ToBase64(wavBytes),
      durationMs,
      waveform,
    };
  } finally {
    await ctx.close();
  }
}

/**
 * Generates deterministic speech-like waveform bars from word timings for the demo project.
 */
export function synthesizeDemoWaveform(
  words: Array<{ startMs: number; endMs: number }>,
  durationMs: number,
  barCount = 96
): number[] {
  const bars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const t = ((i + 0.5) / barCount) * durationMs;
    const active = words.find((w) => t >= w.startMs && t <= w.endMs);
    if (!active) {
      bars.push(0.1 + ((i * 17) % 10) * 0.008);
    } else {
      const progress = (t - active.startMs) / Math.max(1, active.endMs - active.startMs);
      const envelope = Math.sin(progress * Math.PI);
      const jitter = 0.55 + ((i * 37) % 45) / 100;
      bars.push(Math.max(0.2, Math.min(1, 0.25 + envelope * jitter)));
    }
  }
  return bars;
}
