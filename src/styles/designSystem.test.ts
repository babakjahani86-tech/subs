import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cycleThemePreference, resolveTheme } from '../utils/theme';
import { computeWaveformPeaksFromWords } from '../utils/waveform';
import { DEMO_PROJECT } from '../data/demoProject';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

test('Astryx Zero-Hardcode Rule: zero raw Hex or rgba color literals inside any src/**/*.tsx file', () => {
  const tsxFiles = collectTsxFiles(path.join(REPO_ROOT, 'src'));
  assert.ok(tsxFiles.length >= 9, `Expected >= 9 TSX files, found ${tsxFiles.length}`);

  const hexPattern = /#[0-9a-fA-F]{3,8}\b/g;
  const rgbaPattern = /\brgba?\s*\(/gi;

  for (const file of tsxFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    const hexMatches = content.match(hexPattern) || [];
    const rgbaMatches = content.match(rgbaPattern) || [];
    assert.deepEqual(hexMatches, [], `Found forbidden hardcoded hex literal(s) in ${rel}: ${hexMatches.join(', ')}`);
    assert.deepEqual(rgbaMatches, [], `Found forbidden hardcoded rgba() literal(s) in ${rel}: ${rgbaMatches.join(', ')}`);
    assert.equal(content.includes('liquid-glass'), false, `Legacy heavy liquid-glass class still referenced in ${rel}`);
  }
});

test('Sonic Studio tokens.css defines complete Daylight (light) and Midnight (dark) semantic tokens', () => {
  const tokensCss = fs.readFileSync(path.join(REPO_ROOT, 'src', 'styles', 'tokens.css'), 'utf8');
  const indexCss = fs.readFileSync(path.join(REPO_ROOT, 'src', 'index.css'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');

  const requiredTokens = [
    '--bg-canvas',
    '--bg-surface',
    '--bg-subtle',
    '--bg-hover',
    '--bg-stage',
    '--border-subtle',
    '--border-strong',
    '--text-primary',
    '--text-secondary',
    '--text-muted',
    '--accent-primary',
    '--accent-soft',
    '--sonic-peak',
    '--sonic-mid',
    '--status-ok',
    '--status-warn',
    '--status-err',
    '--motion-instant',
    '--motion-fast',
    '--motion-normal',
    '--ease-snappy',
    '--radius-panel',
    '--radius-card',
    '--radius-control',
    '--radius-pill',
  ];

  assert.ok(tokensCss.includes("[data-theme='light']"));
  assert.ok(tokensCss.includes("[data-theme='dark']"));
  assert.ok(tokensCss.includes('#F7F7F5'));
  assert.ok(tokensCss.includes('#0B0D11'));
  assert.ok(tokensCss.includes('#2B5BFF'));
  assert.ok(tokensCss.includes('#FF4D2E'));
  assert.ok(tokensCss.includes('#00A896'));
  assert.ok(tokensCss.includes('#5B82FF'));
  assert.ok(tokensCss.includes('#FF6347'));
  assert.ok(tokensCss.includes('#14D3BC'));

  for (const token of requiredTokens) {
    assert.ok(tokensCss.includes(token), `Missing semantic token ${token} in src/styles/tokens.css`);
  }

  // Zero heavy panel blurs (>12px) and supports prefers-reduced-motion
  assert.equal(/blur\((1[3-9]|[2-9]\d|\d{3,})px\)/.test(indexCss), false, 'Found forbidden backdrop blur > 12px');
  assert.ok(indexCss.includes('prefers-reduced-motion: reduce'));
  assert.ok(indexCss.includes('@custom-variant dark'));

  // Zero-flash CSP-compliant theme initializer + Agent-Ready skill contract
  assert.ok(indexHtml.includes('/theme-init.js'));
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'public', 'theme-init.js')), true);
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, '.claude', 'skills', 'sonic-design-system', 'SKILL.md')),
    true
  );
});

test('pure theme resolution & cycling work deterministically', () => {
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');

  assert.equal(cycleThemePreference('light'), 'dark');
  assert.equal(cycleThemePreference('dark'), 'system');
  assert.equal(cycleThemePreference('system'), 'light');
});

test('waveform peak generator produces normalized [0.14..1.0] speech-synced acoustic bars', () => {
  const peaks = computeWaveformPeaksFromWords(DEMO_PROJECT.words, DEMO_PROJECT.durationMs, 56);
  assert.equal(peaks.length, 56);
  for (const p of peaks) {
    assert.ok(p >= 0.14 && p <= 1.0, `Peak amplitude out of bounds: ${p}`);
  }
  // Speech frames should have higher energy than silent gaps
  const maxPeak = Math.max(...peaks);
  const minPeak = Math.min(...peaks);
  assert.ok(maxPeak - minPeak > 0.35, 'Waveform should visibly differentiate speech peaks from room floor');
});
