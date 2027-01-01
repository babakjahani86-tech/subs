import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultExportFilename,
  buildExportPreviewPath,
  sanitizeExportFilename,
  sanitizeSubfolderPath,
} from './exportPath';

test('sanitizeExportFilename preserves Persian & English names while stripping dangerous characters and extensions', () => {
  assert.equal(sanitizeExportFilename('ویدیو اینستاگرام ۰۱.mp4'), 'ویدیو اینستاگرام ۰۱');
  assert.equal(sanitizeExportFilename('my:clip*<test>/\\|?.mp4'), 'my-clip-test');
  assert.equal(sanitizeExportFilename('../../etc/passwd'), 'etc-passwd');
  assert.equal(sanitizeExportFilename('   ...   ', 'fallback-clip'), 'fallback-clip');
  assert.equal(sanitizeExportFilename('CON'), 'CON-video');
  assert.equal(sanitizeExportFilename('lpt1.mp4'), 'lpt1-video');
  assert.equal(sanitizeExportFilename('زیرنویس.captions.json'), 'زیرنویس');
});

test('sanitizeSubfolderPath blocks traversal, hidden folders, and reserved Windows names', () => {
  assert.equal(sanitizeSubfolderPath('Reels/2026'), 'Reels/2026');
  assert.equal(sanitizeSubfolderPath('پروژه-اول\\خروجی'), 'پروژه-اول/خروجی');
  assert.equal(sanitizeSubfolderPath('../../Windows/.hidden/Reels'), 'Windows/Reels');
  assert.equal(sanitizeSubfolderPath('C:\\Reels\\CON\\Final'), 'Reels/Final');
  assert.equal(sanitizeSubfolderPath(''), '');
});

test('buildExportPreviewPath formats Windows and POSIX destination paths cleanly', () => {
  assert.equal(
    buildExportPreviewPath({
      baseDir: 'C:\\Users\\Babak\\Videos\\KineticStudio',
      subfolder: 'Reels/Episode-1',
      filename: 'ویدیو-اول.mp4',
      extension: 'mp4',
    }),
    'C:\\Users\\Babak\\Videos\\KineticStudio\\Reels\\Episode-1\\ویدیو-اول.mp4'
  );

  assert.equal(
    buildExportPreviewPath({
      baseDir: '/app/output/',
      subfolder: 'Shorts',
      filename: 'demo',
      extension: 'srt',
    }),
    '/app/output/Shorts/demo.srt'
  );
});

test('buildDefaultExportFilename prefers uploaded video basename when available', () => {
  assert.equal(buildDefaultExportFilename('پروژه جدید', 'clip_09.mov'), 'clip_09-subtitled');
  assert.equal(buildDefaultExportFilename('کمپین بهار ۱۴۰۵', null), 'کمپین بهار ۱۴۰۵');
});
