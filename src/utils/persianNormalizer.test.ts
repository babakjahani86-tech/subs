import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePersianText,
  normalizeWordTokens,
  auditCaptionsQuality,
} from './persianNormalizer';
import { chunkWordsIntoPages } from './captionChunker';
import type { WordToken } from '../types/subtitle';

test('unifies Arabic yeh/kaf and inserts ZWNJ half-spaces cleanly', () => {
  const res = normalizePersianText('فارسي و كليپ');
  assert.equal(res.text, 'فارسی و کلیپ');
  assert.equal(res.arabicFixed, 3);

  const zwnjRes = normalizePersianText('میتونید');
  assert.equal(zwnjRes.text, 'می\u200Cتونید');
  assert.equal(zwnjRes.zwnjFixed, 1);

  const compound = normalizePersianText('لپ تاپ');
  assert.equal(compound.text, 'لپ\u200Cتاپ');
});

test('merges split Persian prefix tokens while keeping exact startMs and endMs locked', () => {
  const raw: WordToken[] = [
    { id: '1', text: 'می', startMs: 100, endMs: 250, confidence: 0.9 },
    { id: '2', text: 'خواهم', startMs: 290, endMs: 560, confidence: 0.95 },
    { id: '3', text: 'RTX', startMs: 600, endMs: 900, confidence: 0.98, highlight: true },
  ];

  const { words, report } = normalizeWordTokens(raw);
  assert.equal(words.length, 2);
  assert.equal(words[0]?.text, 'می\u200Cخواهم');
  assert.equal(words[0]?.startMs, 100);
  assert.equal(words[0]?.endMs, 560);
  assert.equal(words[1]?.text, 'RTX');
  assert.equal(report.wordsChanged, 1);
  assert.ok(report.zwnjFixed >= 1);
});

test('audits Arabic chars, missing ZWNJ, and overlapping word timestamps', () => {
  const raw: WordToken[] = [
    { id: 'w1', text: 'فارسي', startMs: 100, endMs: 500, confidence: 0.9 },
    { id: 'w2', text: 'لپتاپ', startMs: 420, endMs: 800, confidence: 0.8 },
  ];
  const pages = chunkWordsIntoPages(raw, {
    maxWordsPerPage: 3,
    maxCharsPerPage: 22,
    pauseSplitMs: 400,
  });
  const issues = auditCaptionsQuality(raw, pages, 22);
  assert.ok(issues.some((i) => i.id === 'arabic-w1'));
  assert.ok(issues.some((i) => i.id === 'zwnj-w2'));
  assert.ok(issues.some((i) => i.id === 'overlap-w2'));
  assert.ok(issues.some((i) => i.id === 'conf-w2'));
});
