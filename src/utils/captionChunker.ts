import type { CaptionPage, MotionStyleConfig, WordToken } from '../types/subtitle';

export interface ChunkOptions {
  maxWordsPerPage: number;
  maxCharsPerPage: number;
  pauseSplitMs: number;
}

/**
 * Groups word tokens into mobile-readable kinetic caption pages (2-4 words, <=22 chars)
 * respecting speech pauses and never breaking inside a single ZWNJ compound word.
 */
export function chunkWordsIntoPages(
  words: WordToken[],
  options: ChunkOptions
): CaptionPage[] {
  if (words.length === 0) return [];

  const maxWords = Math.max(1, Math.min(6, options.maxWordsPerPage));
  const maxChars = Math.max(10, Math.min(40, options.maxCharsPerPage));
  const pauseSplit = Math.max(120, options.pauseSplitMs);

  const pages: CaptionPage[] = [];
  let bucket: WordToken[] = [];
  let bucketChars = 0;

  const flush = () => {
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    if (!first || !last) return;
    const fullText = bucket.map((w) => w.text).join(' ');
    pages.push({
      id: `page-${pages.length + 1}`,
      words: [...bucket],
      startMs: first.startMs,
      endMs: last.endMs,
      fullText,
      charCount: fullText.length,
      hasOverflowWarning: fullText.length > maxChars + 4,
    });
    bucket = [];
    bucketChars = 0;
  };

  for (let i = 0; i < words.length; i++) {
    const token = words[i];
    if (!token) continue;
    const prev = bucket[bucket.length - 1];
    const gapMs = prev ? token.startMs - prev.endMs : 0;
    const nextChars = bucket.length === 0 ? token.text.length : bucketChars + 1 + token.text.length;
    const prevEndsSentence = prev ? /[.!؟؛]$/.test(prev.text) : false;

    const shouldSplit =
      bucket.length > 0 &&
      (bucket.length >= maxWords ||
        nextChars > maxChars ||
        gapMs >= pauseSplit ||
        prevEndsSentence);

    if (shouldSplit) {
      flush();
    }

    bucket.push(token);
    bucketChars = bucket.length === 1 ? token.text.length : bucketChars + 1 + token.text.length;
  }

  flush();
  return pages;
}

/**
 * Formats milliseconds into crisp monospace timecode MM:SS.mmm
 */
export function formatTimecode(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const millis = safe % 1000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/**
 * Formats milliseconds into SRT timestamp HH:MM:SS,mmm
 */
export function formatSrtTime(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3600000);
  const minutes = Math.floor((safe % 3600000) / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const millis = safe % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

/**
 * Formats milliseconds into ASS (SubStation Alpha) timestamp H:MM:SS.cc (centiseconds)
 */
export function formatAssTime(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3600000);
  const minutes = Math.floor((safe % 3600000) / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

/**
 * Converts hex color #RRGGBB to ASS &H00BBGGRR format
 */
export function hexToAssColor(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return '&H00FFFFFF';
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H00${b}${g}${r}`;
}

/**
 * Exports captions in exact @remotion/captions schema (`text`, `startMs`, `endMs`, `timestampMs`, `confidence`)
 * ready for createTikTokStyleCaptions() in motion-studio.
 */
export function exportRemotionJSON(words: WordToken[]): string {
  const payload = words.map((w, idx) => ({
    text: idx === 0 ? w.text : ` ${w.text}`,
    startMs: Math.round(w.startMs),
    endMs: Math.round(w.endMs),
    timestampMs: Math.round((w.startMs + w.endMs) / 2),
    confidence: Number(w.confidence.toFixed(3)),
    highlight: Boolean(w.highlight),
  }));
  return JSON.stringify(payload, null, 2);
}

/**
 * Exports grouped pages as standard SubRip (.srt) file.
 */
export function exportSRT(pages: CaptionPage[]): string {
  return pages
    .map((page, index) => {
      return `${index + 1}\n${formatSrtTime(page.startMs)} --> ${formatSrtTime(page.endMs)}\n${page.fullText}`;
    })
    .join('\n\n');
}

/**
 * Exports kinetic karaoke-tagged Advanced SubStation Alpha (.ass) file
 * optimized for FFmpeg libass + HarfBuzz RTL Persian shaping.
 */
export function exportASS(
  pages: CaptionPage[],
  style: MotionStyleConfig,
  resolution: { width: number; height: number } = { width: 1080, height: 1920 }
): string {
  const primary = hexToAssColor(style.activeColor);
  const secondary = hexToAssColor(style.textColor);
  const outlineCol = hexToAssColor(style.strokeColor || '#070A10');
  const shadowColRaw = hexToAssColor(style.shadowColor || '#000000');
  const backCol = shadowColRaw.replace('&H00', style.shadowPreset === 'backdrop' ? '&H40' : '&H80');
  const borderStyle = style.shadowPreset === 'backdrop' || style.preset === 'editorial-clean' ? 3 : 1;
  const shadowDepth =
    style.shadowPreset === 'none'
      ? 0
      : Math.max(1, Math.round((style.shadowOffsetY ?? 4) * 0.6));
  const spacing = Number((style.letterSpacing ?? 0).toFixed(1));
  const horizPct = style.horizontalPosition ?? 50;
  const vertPct = style.verticalPosition ?? 74;
  const posX = Math.round((horizPct / 100) * resolution.width);
  const posY = Math.round((vertPct / 100) * resolution.height);
  const marginV = Math.round(((100 - vertPct) / 100) * resolution.height);
  const sideMargin = Math.max(
    24,
    Math.round(((100 - (style.boxMaxWidthPct ?? 84)) / 200) * resolution.width)
  );
  const safeFontFamily =
    style.fontFamily
      .replace(/[\r\n\u0000,;{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Vazirmatn';

  const header = `[Script Info]
Title: Kinetic Persian Subtitles
ScriptType: v4.00+
PlayResX: ${resolution.width}
PlayResY: ${resolution.height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: KineticFa,${safeFontFamily},${style.fontSize},${primary},${secondary},${outlineCol},${backCol},-1,0,0,0,100,100,${spacing},0,${borderStyle},${style.strokeWidth},${shadowDepth},5,${sideMargin},${sideMargin},${marginV},178

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const posTag = `{\\an5\\pos(${posX},${posY})}`;

  const lines = pages.map((page) => {
    const start = formatAssTime(page.startMs);
    const end = formatAssTime(page.endMs);
    // RLE (\u202B) + PDF (\u202C) keeps RTL sentence flow clean in libass with mixed English terms
    const karaokeBody = page.words
      .map((w) => {
        const durCs = Math.max(5, Math.round((w.endMs - w.startMs) / 10));
        return `{\\kf${durCs}}${w.text}`;
      })
      .join(' ');
    return `Dialogue: 0,${start},${end},KineticFa,,0,0,0,,${posTag}\u202B${karaokeBody}\u202C`;
  });

  return `${header}\n${lines.join('\n')}\n`;
}

/**
 * Parses an uploaded SRT string into word-level tokens by distributing block durations
 * proportionally by character length (useful when importing existing SRT subtitles).
 */
export function parseSRTToWords(srtContent: string): WordToken[] {
  const blocks = srtContent.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/);
  const words: WordToken[] = [];
  let counter = 1;

  const parseTimestamp = (raw: string): number => {
    const match = raw.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!match) return 0;
    const [, h = '0', m = '0', s = '0', ms = '0'] = match;
    return (
      Number(h) * 3600000 +
      Number(m) * 60000 +
      Number(s) * 1000 +
      Number(ms.padEnd(3, '0').slice(0, 3))
    );
  };

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    const timeLineIndex = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIndex === -1) continue;

    const timeLine = lines[timeLineIndex];
    if (!timeLine) continue;
    const [startRaw = '', endRaw = ''] = timeLine.split('-->');
    const startMs = parseTimestamp(startRaw);
    const endMs = Math.max(startMs + 100, parseTimestamp(endRaw));
    const text = lines
      .slice(timeLineIndex + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();

    const tokens = text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    const totalChars = tokens.reduce((sum, t) => sum + Math.max(1, t.length), 0);
    let cursor = startMs;
    const span = endMs - startMs;

    tokens.forEach((tok, idx) => {
      const weight = Math.max(1, tok.length) / totalChars;
      const tokEnd = idx === tokens.length - 1 ? endMs : Math.round(cursor + span * weight);
      words.push({
        id: `srt-${counter++}`,
        text: tok,
        startMs: Math.round(cursor),
        endMs: Math.max(Math.round(cursor) + 60, tokEnd),
        confidence: 0.95,
        highlight: false,
      });
      cursor = tokEnd;
    });
  }

  return words;
}
