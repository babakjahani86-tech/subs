import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePipelineBudget,
  generateAgentSkills,
  generatePipelinePython,
  generateRemotionComponent,
  generateSetupScript,
} from './vramBudget';
import { DEFAULT_PIPELINE_CONFIG } from '../data/demoProject';

test('G614JU default sequential profile stays safely under 6GB VRAM and 16GB RAM', () => {
  const diag = analyzePipelineBudget(DEFAULT_PIPELINE_CONFIG);
  assert.equal(diag.vramLimitGb, 6);
  assert.equal(diag.vramSafe, true);
  assert.equal(diag.ramSafe, true);
  assert.ok(diag.peakVramGb <= 3.0);
  assert.equal(diag.warnings.length, 0);
});

test('flags OOM risk when sequential VRAM cleanup is disabled or fp16 + LLM are stacked on 6GB', () => {
  const diag = analyzePipelineBudget({
    ...DEFAULT_PIPELINE_CONFIG,
    whisperModel: 'large-v3-fp16',
    useLocalLlmQa: true,
    sequentialVramCleanup: false,
  });
  assert.equal(diag.vramSafe, false);
  assert.ok(diag.peakVramGb > 6.0);
  assert.ok(diag.warnings.length >= 2);
});

test('flags Chromium RAM pressure when remotionConcurrency > 3 on 16GB RAM', () => {
  const diag = analyzePipelineBudget({
    ...DEFAULT_PIPELINE_CONFIG,
    systemRamGb: 16,
    remotionConcurrency: 6,
  });
  assert.equal(diag.ramSafe, false);
  assert.ok(diag.warnings.some((w) => w.includes('concurrency=6')));
});

test('generates tailored Python, Remotion, Setup, and Agent Skill artifacts', () => {
  const py = generatePipelinePython(DEFAULT_PIPELINE_CONFIG);
  assert.ok(py.includes('int8_float16'));
  assert.ok(py.includes('torch.cuda.empty_cache()'));
  assert.ok(py.includes('m3hrdadfi/wav2vec2-large-xlsr-persian-v3'));

  const tsx = generateRemotionComponent(DEFAULT_PIPELINE_CONFIG);
  assert.ok(tsx.includes('createTikTokStyleCaptions'));
  assert.ok(tsx.includes('--concurrency=2'));
  assert.ok(tsx.includes('h264_nvenc'));

  const ps1 = generateSetupScript(DEFAULT_PIPELINE_CONFIG);
  assert.ok(ps1.includes('cu128'));
  assert.ok(ps1.includes('npx skills add remotion-dev/skills'));

  const skills = generateAgentSkills(DEFAULT_PIPELINE_CONFIG);
  assert.ok(skills.includes('persian-rtl-captions'));
  assert.ok(skills.includes('vram-6gb-orchestrator'));
  assert.ok(skills.includes('g614ju-render-profile'));
});
