import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  buildFfmpegAssRenderArgs,
  escapeFfmpegFilterPath,
  isValidJobId,
  probeLocalEnvironment,
} from './localBridge';

test('builds NVENC FFmpeg args when GPU hardware encoding is enabled', () => {
  const args = buildFfmpegAssRenderArgs({
    inputVideoPath: '/tmp/in.mp4',
    assSubtitlePath: '/tmp/sub.ass',
    outputMp4Path: '/tmp/out.mp4',
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 12,
    useNvenc: true,
    fontsDir: 'C:\\Users\\Demo\\user-fonts',
  });

  assert.ok(args.includes('h264_nvenc'));
  assert.ok(args.includes('-i'));
  assert.ok(args.some((a) => a.includes('ass=/tmp/sub.ass:fontsdir=C\\:/Users/Demo/user-fonts')));
  assert.equal(args[args.length - 1], '/tmp/out.mp4');
});

test('builds software libx264 lavfi demo args when no source video is attached', () => {
  const args = buildFfmpegAssRenderArgs({
    inputVideoPath: null,
    assSubtitlePath: 'C:\\jobs\\sub.ass',
    outputMp4Path: 'C:\\jobs\\out.mp4',
    width: 540,
    height: 960,
    fps: 30,
    durationSec: 10,
    useNvenc: false,
  });

  assert.ok(args.includes('lavfi'));
  assert.ok(args.includes('libx264'));
  assert.ok(args.some((a) => a.includes('ass=C\\:/jobs/sub.ass')));
});

test('escapes Windows filter paths and validates job IDs against path traversal', () => {
  assert.equal(escapeFfmpegFilterPath('D:\\work\\sub.ass'), 'D\\:/work/sub.ass');
  assert.equal(isValidJobId('job_1234-abcd'), true);
  assert.equal(isValidJobId('../etc/passwd'), false);
  assert.equal(isValidJobId('a'), false);
});

test('probes real repo structure (asr-engine, motion-studio, .claude/skills, ffmpeg)', () => {
  const repoRoot = path.resolve(process.cwd());
  const status = probeLocalEnvironment(repoRoot);
  assert.equal(status.asrEngine.scriptPresent, true);
  assert.equal(status.motionStudio.configPresent, true);
  assert.equal(status.agentSkills.count, 4);
  assert.ok(status.agentSkills.names.includes('persian-rtl-captions'));
  assert.ok(status.agentSkills.names.includes('vram-6gb-orchestrator'));
  assert.ok(status.agentSkills.names.includes('g614ju-render-profile'));
  assert.ok(status.agentSkills.names.includes('pink-astryx-design'));
  assert.ok(status.systemRamGb > 0);
});

test('render-nvenc.mjs eliminates double encoding (lossless CRF0 -> NVENC or single-pass)', async () => {
  const { buildRemotionAndNvencPlan } = await import('../../motion-studio/render-nvenc.mjs');

  const nvencPlan = buildRemotionAndNvencPlan({
    composition: 'PersianReel',
    propsFile: '/tmp/props.json',
    finalOutput: '/tmp/final.mp4',
    concurrency: '2',
    useNvenc: true,
    singlePass: false,
  });
  assert.equal(nvencPlan.nvencLosslessPipe, true);
  assert.ok(nvencPlan.remotionArgs.includes('--crf=0'));
  assert.ok(nvencPlan.remotionArgs.includes('--x264-preset=ultrafast'));
  assert.ok(nvencPlan.nvencArgs?.includes('h264_nvenc'));
  assert.ok(nvencPlan.nvencArgs?.includes('copy'));

  const singlePlan = buildRemotionAndNvencPlan({
    composition: 'PersianReel',
    propsFile: '/tmp/props.json',
    finalOutput: '/tmp/final.mp4',
    concurrency: '2',
    useNvenc: true,
    singlePass: true,
  });
  assert.equal(singlePlan.nvencLosslessPipe, false);
  assert.ok(singlePlan.remotionArgs.includes('--crf=18'));
  assert.equal(singlePlan.remotionTarget, '/tmp/final.mp4');
  assert.equal(singlePlan.nvencArgs, null);
});

test('render-nvenc.mjs serves local videos via ephemeral 127.0.0.1 HTTP 206 Range server', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { startLocalVideoServer } = await import('../../motion-studio/render-nvenc.mjs');

  const tmpFile = path.join(os.tmpdir(), `range-test-${Date.now()}.mp4`);
  fs.writeFileSync(tmpFile, '0123456789ABCDEF');

  const srv = await startLocalVideoServer(tmpFile);
  try {
    assert.ok(srv.url.startsWith('http://127.0.0.1:'));
    const fullRes = await fetch(srv.url);
    assert.equal(fullRes.status, 200);
    assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
    assert.equal(await fullRes.text(), '0123456789ABCDEF');

    const rangeRes = await fetch(srv.url, { headers: { Range: 'bytes=2-7' } });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-range'), 'bytes 2-7/16');
    assert.equal(await rangeRes.text(), '234567');
  } finally {
    await srv.close();
    fs.rmSync(tmpFile, { force: true });
  }
});

test('escapeFfmpegFilterPath handles Windows %LOCALAPPDATA% paths with spaces and filter metacharacters', () => {
  assert.equal(
    escapeFfmpegFilterPath('C:\\Users\\Babak Jahani\\AppData\\Local\\KineticStudio\\user-fonts'),
    'C\\:/Users/Babak\\ Jahani/AppData/Local/KineticStudio/user-fonts'
  );
  assert.equal(
    escapeFfmpegFilterPath("D:\\clip[1];a=b,c'd\\sub.ass"),
    "D\\:/clip\\[1\\]\\;a\\=b\\,c\\'d/sub.ass"
  );
});

test('desktop/paths.mjs resolves all executable & writable directories strictly outside app.asar', async () => {
  const { resolveDesktopPaths, getAppPath } = await import('../../desktop/paths.mjs');
  const packaged = resolveDesktopPaths({
    isPackaged: true,
    resourcesPath: 'C:\\Users\\Demo\\AppData\\Local\\KineticStudio\\resources',
    localAppData: 'C:\\Users\\Demo\\AppData\\Local',
    platform: 'win32',
  });

  for (const [k, v] of Object.entries(packaged)) {
    assert.equal(
      String(v).toLowerCase().includes('app.asar'),
      false,
      `Expected ${k} to stay outside app.asar, got: ${v}`
    );
  }
  assert.ok(packaged.userFontsDir.includes('KineticStudio'));
  assert.ok(packaged.runtimeDir.includes('KineticStudio'));
  assert.ok(packaged.provisionerScript.endsWith(path.join('desktop', 'provisioner.mjs')));
  assert.ok(
    getAppPath('user-fonts', { isPackaged: false, repoRoot: '/tmp/repo' }).endsWith(
      path.join('repo', 'user-fonts')
    )
  );
});

test('scripts/self-audit.mjs generates valid SFNT TTF buffers and structured Markdown reports', async () => {
  const { createMinimalValidTtfBuffer, buildDiagnosticMarkdown } = await import(
    '../../scripts/self-audit.mjs'
  );
  const { detectFontFormatByMagicBytes, extractSfntFontFamily } = await import('./fontRegistry');

  const ttf = createMinimalValidTtfBuffer('UnitTestFont');
  assert.equal(detectFontFormatByMagicBytes(ttf), 'ttf');
  assert.equal(extractSfntFontFamily(ttf), 'UnitTestFont');

  const md = buildDiagnosticMarkdown({
    version: '1.0.0',
    ranAt: '2026-12-30T12:00:00.000Z',
    totalDurationMs: 1234,
    host: { platform: 'linux', arch: 'x64', nodeVersion: 'v22.0.0', appRoot: '/app', userDataRoot: '/app' },
    counts: { total: 2, pass: 1, warn: 0, fail: 1 },
    overallStatus: 'FAIL',
    checks: [
      {
        index: 1,
        id: 'ok-check',
        title: 'تست سالم',
        category: 'build',
        status: 'PASS',
        durationMs: 100,
        summary: 'همه‌چیز سالم است',
      },
      {
        index: 2,
        id: 'bad-check',
        title: 'تست خطادار',
        category: 'security',
        status: 'FAIL',
        durationMs: 50,
        summary: 'خطای نمونه',
        file: 'server.ts',
        error: 'Sample failure',
        remediation: 'Fix server.ts',
      },
    ],
    reportPaths: { json: 'reports/diagnostic-report.json', markdown: 'reports/diagnostic-report.md' },
  });

  assert.ok(md.includes('تست سالم'));
  assert.ok(md.includes('لیست باگ‌های یافت‌شده (FAIL)'));
  assert.ok(md.includes('`server.ts`'));
  assert.ok(md.includes('Fix server.ts'));
});

test('desktop/provisioner.mjs resolves Express vs Full profiles, bounds parallel concurrency <= 3, and supports Smart Skip', async () => {
  const { getProvisionProfileConfig, runWithConcurrencyLimit, isToolHealthy } = await import(
    '../../desktop/provisioner.mjs'
  );

  const expressCfg = getProvisionProfileConfig('express');
  assert.equal(expressCfg.profile, 'express');
  assert.equal(expressCfg.whisperModel, 'large-v3-turbo');
  assert.equal(expressCfg.parallelDownloads, 3);
  assert.ok(expressCfg.modelRepos.some((r: string) => r.includes('large-v3-turbo')));

  const fullCfg = getProvisionProfileConfig('full');
  assert.equal(fullCfg.profile, 'full');
  assert.equal(fullCfg.whisperModel, 'large-v3');
  assert.ok(fullCfg.estimatedSizeGb > expressCfg.estimatedSizeGb);
  assert.ok(fullCfg.modelRepos.some((r: string) => r.endsWith('faster-whisper-large-v3')));

  // Verify bounded concurrency never exceeds 3 even when requested higher
  let active = 0;
  let peak = 0;
  const tasks = Array.from({ length: 7 }, (_, i) => async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
    return i * 2;
  });
  const results = await runWithConcurrencyLimit(tasks, 10);
  assert.deepEqual(results, [0, 2, 4, 6, 8, 10, 12]);
  assert.ok(peak <= 3 && peak >= 2, `Expected bounded peak concurrency in [2,3], got ${peak}`);

  // Smart Skip should recognize the active Node 22+ binary (or return a clean structured object)
  const nodeCheck = isToolHealthy('node');
  assert.equal(typeof nodeCheck.skip, 'boolean');
  assert.equal(typeof nodeCheck.reason, 'string');
});

test('offline Persian align model matches runtime-manifest.json across express & full profiles', async () => {
  const fs = await import('node:fs');
  const repoRoot = path.resolve(process.cwd());
  const pipelinePy = fs.readFileSync(path.join(repoRoot, 'asr-engine', 'pipeline.py'), 'utf8');
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'desktop', 'runtime-manifest.json'), 'utf8')
  ) as {
    profiles: {
      express: { modelRepos: string[] };
      full: { modelRepos: string[] };
    };
  };

  const match = /DEFAULT_ALIGN_MODEL\s*=\s*"([^"]+)"/.exec(pipelinePy);
  assert.ok(match, 'DEFAULT_ALIGN_MODEL must be defined in asr-engine/pipeline.py');
  const alignModel = match[1];
  assert.equal(alignModel, 'jonatasgrosman/wav2vec2-large-xlsr-53-persian');
  assert.ok(manifest.profiles.express.modelRepos.includes(alignModel));
  assert.ok(manifest.profiles.full.modelRepos.includes(alignModel));
});

test('localBridge respects KINETIC_USER_DATA for runtime/models and runtime/venv', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const { inspectRuntimeStatus, resolvePythonBinary } = await import('./localBridge');

  const tmpUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetic-userdata-'));
  const prevUserData = process.env.KINETIC_USER_DATA;
  const prevAsrBin = process.env.ASR_PYTHON_BIN;
  try {
    delete process.env.ASR_PYTHON_BIN;
    process.env.KINETIC_USER_DATA = tmpUserData;

    const fakePy =
      process.platform === 'win32'
        ? path.join(tmpUserData, 'runtime', 'venv', 'Scripts', 'python.exe')
        : path.join(tmpUserData, 'runtime', 'venv', 'bin', 'python');
    fs.mkdirSync(path.dirname(fakePy), { recursive: true });
    fs.writeFileSync(fakePy, '#!/bin/sh\nexit 0\n');

    const fakeModelMarker = path.join(tmpUserData, 'runtime', 'models', 'models--persian');
    fs.mkdirSync(fakeModelMarker, { recursive: true });

    const py = resolvePythonBinary(path.resolve(process.cwd()));
    assert.equal(py.venvPresent, true);
    assert.equal(py.pythonBin, fakePy);

    const status = inspectRuntimeStatus(path.resolve(process.cwd()));
    assert.equal(status.runtimeDir, path.join(tmpUserData, 'runtime'));
    const modelsTool = status.tools.find((t) => t.id === 'models');
    assert.ok(modelsTool);
    assert.equal(modelsTool.installed, true);
    assert.equal(modelsTool.path, path.join(tmpUserData, 'runtime', 'models'));
  } finally {
    if (prevUserData === undefined) delete process.env.KINETIC_USER_DATA;
    else process.env.KINETIC_USER_DATA = prevUserData;
    if (prevAsrBin === undefined) delete process.env.ASR_PYTHON_BIN;
    else process.env.ASR_PYTHON_BIN = prevAsrBin;
    fs.rmSync(tmpUserData, { recursive: true, force: true });
  }
});

test('localRealignBodySchema validates realign requests and rejects invalid inputs', async () => {
  const { localRealignBodySchema } = await import('./schemas');

  const ok = localRealignBodySchema.safeParse({
    uploadId: 'upl_0123456789abcdef',
    correctedText: 'سلام به همه کاربران کینتیک استودیو',
    model: 'large-v3-turbo',
  });
  assert.equal(ok.success, true);

  const missingMedia = localRealignBodySchema.safeParse({
    correctedText: 'متن بدون فایل صوتی',
  });
  assert.equal(missingMedia.success, false);

  const emptyText = localRealignBodySchema.safeParse({
    uploadId: 'upl_0123456789abcdef',
    correctedText: '   ',
  });
  assert.equal(emptyText.success, false);
});

test('NSIS installer avoids duplicate Uninstall keys and stray asset markdown is deleted', async () => {
  const fs = await import('node:fs');
  const repoRoot = path.resolve(process.cwd());
  const nsi = fs.readFileSync(path.join(repoRoot, 'installer', 'kinetic-studio.nsi'), 'utf8');

  assert.equal(
    nsi.includes('WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\KineticStudio"'),
    false,
    'NSIS must not write a duplicate HKCU Uninstall\\KineticStudio entry'
  );
  assert.ok(nsi.includes('WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString"'));
  assert.equal(
    fs.existsSync(
      path.join(repoRoot, 'public', 'assets', 'aistudio', 'Gemini-__________________-20261229-1908_439f1527.md')
    ),
    false
  );
});


