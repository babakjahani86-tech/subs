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
  });

  assert.ok(args.includes('h264_nvenc'));
  assert.ok(args.includes('-i'));
  assert.ok(args.some((a) => a.includes('ass=/tmp/sub.ass')));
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
  assert.equal(status.agentSkills.count, 3);
  assert.ok(status.agentSkills.names.includes('persian-rtl-captions'));
  assert.ok(status.agentSkills.names.includes('vram-6gb-orchestrator'));
  assert.ok(status.agentSkills.names.includes('g614ju-render-profile'));
  assert.ok(status.systemRamGb > 0);
});
