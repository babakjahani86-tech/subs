import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildStrictCspHeader,
  generateSessionToken,
  isAllowedHostHeader,
  isAllowedMediaExtension,
  isAllowedOriginHeader,
  resolveConfinedPath,
  validateHttpsDownloadUrl,
  verifyApiToken,
  verifySha256Buffer,
} from './security';
import { escapeFfmpegFilterPath } from './localBridge';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('generates 256-bit random tokens and enforces constant-time verification', () => {
  const token = generateSessionToken();
  assert.equal(token.length, 64);
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(verifyApiToken(token, token), true);
  assert.equal(verifyApiToken('wrong', token), false);
  assert.equal(verifyApiToken(undefined, token), false);
  assert.equal(verifyApiToken(token.slice(0, 63) + (token.endsWith('0') ? '1' : '0'), token), false);
});

test('blocks DNS rebinding Host headers and foreign Origins', () => {
  assert.equal(isAllowedHostHeader('127.0.0.1:3000', { desktopOnly: true }), true);
  assert.equal(isAllowedHostHeader('localhost:54321', { desktopOnly: true }), true);
  assert.equal(isAllowedHostHeader('evil.attacker.com', { desktopOnly: true }), false);
  assert.equal(isAllowedHostHeader('192.168.1.50:3000', { desktopOnly: true }), false);

  assert.equal(isAllowedOriginHeader('http://127.0.0.1:3000', { desktopOnly: true }), true);
  assert.equal(isAllowedOriginHeader('https://evil.example', { desktopOnly: true }), false);
  assert.equal(isAllowedOriginHeader('javascript:alert(1)', { desktopOnly: true }), false);
});

test('confines filesystem paths strictly inside baseDir and blocks traversal', () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-confine-'));
  try {
    const okPath = resolveConfinedPath(tmpBase, 'job_123/output.mp4');
    assert.ok(okPath.startsWith(path.resolve(tmpBase) + path.sep));

    assert.throws(() => resolveConfinedPath(tmpBase, '../etc/passwd'));
    assert.throws(() => resolveConfinedPath(tmpBase, '../../Windows/System32/cmd.exe'));
    assert.throws(() => resolveConfinedPath(tmpBase, 'job\0.mp4'));
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test('allowlists media extensions and escapes FFmpeg filter injection characters', () => {
  assert.equal(isAllowedMediaExtension('mp4', 'video'), true);
  assert.equal(isAllowedMediaExtension('.MOV', 'video'), true);
  assert.equal(isAllowedMediaExtension('wav', 'audio'), true);
  assert.equal(isAllowedMediaExtension('exe', 'media'), false);
  assert.equal(isAllowedMediaExtension('bat', 'media'), false);
  assert.equal(isAllowedMediaExtension('svg', 'video'), false);

  const escaped = escapeFfmpegFilterPath("C:\\tmp\\sub;evil,[0].ass\n");
  assert.equal(escaped.includes('\n'), false);
  assert.ok(escaped.includes('C\\:/tmp/sub\\;evil\\,\\[0\\].ass'));
});

test('enforces HTTPS-only official download URLs and SHA-256 verification', () => {
  const payload = Buffer.from('kinetic-studio-verified-binary');
  const digest = crypto.createHash('sha256').update(payload).digest('hex');

  assert.equal(verifySha256Buffer(payload, digest), true);
  assert.equal(verifySha256Buffer(payload, '0'.repeat(64)), false);

  assert.equal(
    validateHttpsDownloadUrl('https://github.com/astral-sh/uv/releases', ['github.com']).ok,
    true
  );
  assert.equal(
    validateHttpsDownloadUrl('http://github.com/astral-sh/uv/releases', ['github.com']).ok,
    false
  );
  assert.equal(validateHttpsDownloadUrl('https://127.0.0.1/secret').ok, false);
  assert.equal(validateHttpsDownloadUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateHttpsDownloadUrl('https://192.168.1.1/file.zip').ok, false);
});

test('hardened Electron desktop shell, NSIS installer, and offline fonts satisfy all security invariants', () => {
  const mainJs = fs.readFileSync(path.join(REPO_ROOT, 'desktop', 'main.mjs'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(REPO_ROOT, 'desktop', 'preload.cjs'), 'utf8');
  const nsiScript = fs.readFileSync(path.join(REPO_ROOT, 'installer', 'kinetic-studio.nsi'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
  const remotionComp = fs.readFileSync(
    path.join(REPO_ROOT, 'motion-studio', 'src', 'PersianCaptionComposition.tsx'),
    'utf8'
  );
  const serverTs = fs.readFileSync(path.join(REPO_ROOT, 'server.ts'), 'utf8');

  // Electron sandbox + isolation + CSP + process tree kill
  assert.ok(mainJs.includes('contextIsolation: true'));
  assert.ok(mainJs.includes('nodeIntegration: false'));
  assert.ok(mainJs.includes('sandbox: true'));
  assert.ok(mainJs.includes('Content-Security-Policy'));
  assert.ok(mainJs.includes('taskkill'));
  assert.ok(preloadJs.includes('contextBridge.exposeInMainWorld'));

  // Server binds strictly to 127.0.0.1 (never 0.0.0.0)
  assert.ok(serverTs.includes("const BIND_HOST = '127.0.0.1'"));
  assert.equal(serverTs.includes("'0.0.0.0'"), false);

  // Zero shell: true or exec( / execSync( across backend & desktop code
  for (const rel of [
    'server.ts',
    'src/server/localBridge.ts',
    'src/server/security.ts',
    'motion-studio/render-nvenc.mjs',
    'desktop/main.mjs',
    'desktop/provisioner.mjs',
    'scripts/build-exe.mjs',
  ]) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
    assert.equal(/shell:\s*true/.test(src), false, `Found forbidden shell: true in ${rel}`);
    assert.equal(/\bexecSync\s*\(/.test(src), false, `Found forbidden execSync() in ${rel}`);
    assert.equal(/(?<![.\w])exec\s*\(/.test(src), false, `Found forbidden exec() in ${rel}`);
  }

  // Zero Google Fonts CDN links (100% offline fonts)
  assert.equal(indexHtml.includes('fonts.googleapis.com'), false);
  assert.equal(remotionComp.includes('fonts.googleapis.com'), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'public', 'fonts', 'Vazirmatn-Regular.woff2')), true);
  assert.equal(
    fs.existsSync(path.join(REPO_ROOT, 'motion-studio', 'public', 'fonts', 'Vazirmatn-Bold.woff2')),
    true
  );

  // NSIS per-user install + uninstall.exe + optional ~6GB model purge
  assert.ok(nsiScript.includes('$LOCALAPPDATA\\KineticStudio'));
  assert.ok(nsiScript.includes('uninstall.exe'));
  assert.ok(nsiScript.includes('taskkill'));
  assert.ok(nsiScript.includes('asr-engine\\.venv'));
  assert.ok(buildStrictCspHeader({ isProd: true, desktopMode: true }).includes("object-src 'none'"));
});

test('Windows 11 pre-build checks: SHA-256 manifest alignment, zip flattening, and NSIS payload hygiene', () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'desktop', 'runtime-manifest.json'), 'utf8')
  );
  const builderCfg = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'desktop', 'electron-builder.json'), 'utf8')
  );

  // 1. Pinned uv & node releases have exact 64-hex pinnedSha256; latest FFmpeg reads live checksums.sha256 (never stale)
  assert.match(manifest.components.uv.pinnedSha256, /^[a-f0-9]{64}$/);
  assert.match(manifest.components.node.pinnedSha256, /^[a-f0-9]{64}$/);
  assert.equal(manifest.components.ffmpeg.pinnedSha256, undefined);
  assert.ok(manifest.components.ffmpeg.sha256Url.endsWith('/checksums.sha256'));

  // 2. Nested zip roots for Node & FFmpeg are flattened via stripComponents: 1
  assert.equal(manifest.components.node.stripComponents, 1);
  assert.equal(manifest.components.ffmpeg.stripComponents, 1);

  // 3. NSIS extraResources never bundle .venv, runtime/, input/, output/, user-fonts/, or motion-studio/node_modules
  const extra = builderCfg.extraResources as Array<{ from: string; filter?: string[] }>;
  const sources = extra.map((e) => e.from);
  assert.equal(
    sources.some((s) => s.includes('runtime') || s.includes('input') || s.includes('output') || s.includes('user-fonts')),
    false
  );
  const asrRes = extra.find((e) => e.from.includes('asr-engine'));
  assert.ok(asrRes?.filter?.includes('!.venv/**'));
  const motionRes = extra.find((e) => e.from.includes('motion-studio'));
  assert.ok(motionRes?.filter?.includes('!node_modules/**'));

  // 4. 2026 Hardening: Electron Fuses, Node 22+ LTS, TypeScript Strict, Zod validation, uv.lock + Ruff
  assert.equal(builderCfg.asar, true);
  assert.equal(builderCfg.afterPack, './after-pack-fuses.mjs');
  const fusesJs = fs.readFileSync(path.join(REPO_ROOT, 'desktop', 'after-pack-fuses.mjs'), 'utf8');
  assert.ok(fusesJs.includes('[FuseV1Options.RunAsNode]: false'));
  assert.ok(fusesJs.includes('[FuseV1Options.OnlyLoadAppFromAsar]: true'));
  assert.ok(fusesJs.includes('[FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false'));
  assert.ok(fusesJs.includes('[FuseV1Options.EnableNodeCliInspectArguments]: false'));
  assert.ok(fusesJs.includes('[FuseV1Options.EnableCookieEncryption]: true'));

  const pkgJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkgJson.engines.node, '>=22.0.0');
  assert.equal(pkgJson.engines.pnpm, '>=10.0.0');

  const tsconfig = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'tsconfig.json'), 'utf8'));
  assert.equal(tsconfig.compilerOptions.strict, true);
  assert.equal(tsconfig.compilerOptions.noUncheckedIndexedAccess, true);

  const pyproject = fs.readFileSync(path.join(REPO_ROOT, 'asr-engine', 'pyproject.toml'), 'utf8');
  assert.ok(pyproject.includes('[tool.ruff]'));
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'asr-engine', 'uv.lock')), true);
});

