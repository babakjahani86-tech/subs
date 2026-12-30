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

