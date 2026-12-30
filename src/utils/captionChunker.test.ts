import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkWordsIntoPages,
  exportASS,
  exportRemotionJSON,
  exportSRT,
  formatTimecode,
  parseSRTToWords,
} from './captionChunker';
import { computeSpring, msToFrame, frameToMs } from './springPhysics';
import { DEFAULT_STYLE_CONFIG } from '../data/demoProject';
import type { WordToken } from '../types/subtitle';

const SAMPLE_WORDS: WordToken[] = [
  { id: '1', text: 'روی', startMs: 100, endMs: 300, confidence: 0.98 },
  { id: '2', text: 'لپ\u200Cتاپ', startMs: 320, endMs: 620, confidence: 0.96 },
  { id: '3', text: 'G614JU', startMs: 640, endMs: 1050, confidence: 0.95, highlight: true },
  { id: '4', text: 'رندر', startMs: 1650, endMs: 1950, confidence: 0.97 },
  { id: '5', text: 'سریع', startMs: 1980, endMs: 2300, confidence: 0.99 },
];

test('chunks words respecting pause threshold and maxWordsPerPage', () => {
  const pages = chunkWordsIntoPages(SAMPLE_WORDS, {
    maxWordsPerPage: 3,
    maxCharsPerPage: 22,
    pauseSplitMs: 400,
  });

  assert.equal(pages.length, 2);
  assert.equal(pages[0]?.words.length, 3);
  assert.equal(pages[0]?.startMs, 100);
  assert.equal(pages[0]?.endMs, 1050);
  assert.equal(pages[1]?.words.length, 2);
  assert.equal(pages[1]?.fullText, 'رندر سریع');
});

test('exports valid @remotion/captions JSON, SRT, and ASS karaoke files', () => {
  const pages = chunkWordsIntoPages(SAMPLE_WORDS, {
    maxWordsPerPage: 3,
    maxCharsPerPage: 22,
    pauseSplitMs: 400,
  });

  const remotion = JSON.parse(exportRemotionJSON(SAMPLE_WORDS)) as Array<{
    text: string;
    startMs: number;
    endMs: number;
  }>;
  assert.equal(remotion.length, 5);
  assert.equal(remotion[0]?.text, 'روی');
  assert.equal(remotion[1]?.text, ' لپ\u200Cتاپ');

  const srt = exportSRT(pages);
  assert.ok(srt.includes('00:00:00,100 --> 00:00:01,050'));
  assert.ok(srt.includes('رندر سریع'));

  const reparsed = parseSRTToWords(srt);
  assert.equal(reparsed.length, 5);
  assert.equal(reparsed[0]?.startMs, 100);

  const ass = exportASS(pages, DEFAULT_STYLE_CONFIG);
  assert.ok(ass.includes('Style: KineticFa,Vazirmatn'));
  assert.ok(ass.includes('{\\kf'));
});

test('formats timecodes and computes spring physics accurately', () => {
  assert.equal(formatTimecode(65432), '01:05.432');
  assert.equal(msToFrame(1000, 30), 30);
  assert.equal(frameToMs(15, 30), 500);
  assert.equal(computeSpring({ frame: 0, fps: 30 }), 0);
  const mid = computeSpring({ frame: 4, fps: 30 });
  const settled = computeSpring({ frame: 30, fps: 30 });
  assert.ok(mid > 0.2 && mid < 1.35);
  assert.ok(Math.abs(settled - 1) < 0.02);
});
