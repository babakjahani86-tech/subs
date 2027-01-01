import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildSafeContentDisposition,
  isForbiddenSystemDirectory,
  listSavedOutputSubfolders,
  resolveSafeOutputDirectory,
  resolveUniqueOutputFile,
} from './exportDestination';

test('resolveSafeOutputDirectory confines web mode strictly inside default output root and blocks traversal', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-exp-web-'));
  try {
    const ctx = {
      userDataRoot: tmpRoot,
      appRoot: tmpRoot,
      isDesktop: false,
      platform: 'linux' as NodeJS.Platform,
    };

    const sub = resolveSafeOutputDirectory({ ctx, subfolder: 'Reels/2026' });
    assert.equal(sub.targetDir, path.join(tmpRoot, 'output', 'Reels', '2026'));
    assert.equal(sub.subfolder, 'Reels/2026');

    assert.throws(
      () => resolveSafeOutputDirectory({ ctx, requestedDir: '/etc' }),
      /خارج از پوشه مجاز|سیستمی/
    );
    assert.throws(
      () => resolveSafeOutputDirectory({ ctx, requestedDir: '../../outside' }),
      /بازگشتی/
    );
    assert.throws(
      () => resolveSafeOutputDirectory({ ctx, requestedDir: '\\\\fileserver\\share' }),
      /UNC/
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('resolveSafeOutputDirectory allows user-chosen local folder in desktop mode while blocking OS & app code dirs', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-exp-desk-'));
  const userChosenDir = path.join(tmpRoot, 'MyExports');
  fs.mkdirSync(userChosenDir, { recursive: true });
  try {
    const ctx = {
      userDataRoot: path.join(tmpRoot, 'appdata'),
      appRoot: path.join(tmpRoot, 'app-install'),
      isDesktop: true,
      platform: 'linux' as NodeJS.Platform,
      homeDir: tmpRoot,
    };

    const resolved = resolveSafeOutputDirectory({
      ctx,
      requestedDir: userChosenDir,
      subfolder: 'کمپین-اول',
    });
    assert.equal(resolved.targetDir, path.join(userChosenDir, 'کمپین-اول'));
    assert.equal(resolved.usedCustomDir, true);

    assert.equal(isForbiddenSystemDirectory('C:\\Windows\\System32', ctx.appRoot, 'win32'), true);
    assert.equal(isForbiddenSystemDirectory('C:\\Program Files\\App', ctx.appRoot, 'win32'), true);
    assert.equal(isForbiddenSystemDirectory('/etc/cron.d', ctx.appRoot, 'linux'), true);
    assert.equal(
      isForbiddenSystemDirectory(path.join(ctx.appRoot, 'desktop'), ctx.appRoot, 'linux'),
      true
    );

    assert.throws(
      () => resolveSafeOutputDirectory({ ctx, requestedDir: '/etc' }),
      /سیستمی/
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('resolveUniqueOutputFile auto-numbers colliding files in rename mode and allows explicit overwrite', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-exp-uniq-'));
  try {
    const first = resolveUniqueOutputFile(tmpDir, 'ویدیو-تست', 'mp4', 'rename');
    assert.equal(first.fileName, 'ویدیو-تست.mp4');
    assert.equal(first.renamedFromCollision, false);
    fs.writeFileSync(first.filePath, 'v1');

    const second = resolveUniqueOutputFile(tmpDir, 'ویدیو-تست', 'mp4', 'rename');
    assert.equal(second.fileName, 'ویدیو-تست (1).mp4');
    assert.equal(second.renamedFromCollision, true);
    fs.writeFileSync(second.filePath, 'v2');

    const third = resolveUniqueOutputFile(tmpDir, 'ویدیو-تست', 'mp4', 'rename');
    assert.equal(third.fileName, 'ویدیو-تست (2).mp4');
    assert.equal(third.renamedFromCollision, true);

    const overwritten = resolveUniqueOutputFile(tmpDir, 'ویدیو-تست', 'mp4', 'overwrite');
    assert.equal(overwritten.fileName, 'ویدیو-تست.mp4');
    assert.equal(overwritten.renamedFromCollision, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('listSavedOutputSubfolders hides internal .jobs/.uploads and buildSafeContentDisposition supports Persian UTF-8 names', () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-exp-list-'));
  try {
    fs.mkdirSync(path.join(tmpOut, '.jobs'));
    fs.mkdirSync(path.join(tmpOut, '.uploads'));
    fs.mkdirSync(path.join(tmpOut, 'Reels'));
    fs.mkdirSync(path.join(tmpOut, 'Shorts'));

    const folders = listSavedOutputSubfolders(tmpOut);
    assert.deepEqual(folders, ['Reels', 'Shorts']);

    const header = buildSafeContentDisposition('ویدیو-نهایی.mp4');
    assert.ok(header.includes("filename*=UTF-8''"));
    assert.ok(header.includes(encodeURIComponent('ویدیو-نهایی.mp4')));
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
