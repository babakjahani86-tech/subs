export type MotionPresetId =
  | 'kinetic-box'
  | 'word-pop'
  | 'editorial-clean'
  | 'fluorescent-sweep'
  | 'hook-impact';

export type AspectRatioId = '9:16' | '1:1' | '16:9';

export type FontChoiceId = 'Vazirmatn' | 'Lalezar';

export type AppViewId = 'studio' | 'pipeline' | 'roadmap';

export interface WordToken {
  id: string;
  text: string;
  startMs: number;
  endMs: number;
  confidence: number;
  highlight?: boolean;
}

export interface CaptionPage {
  id: string;
  words: WordToken[];
  startMs: number;
  endMs: number;
  fullText: string;
  charCount: number;
  hasOverflowWarning: boolean;
}

export interface MotionStyleConfig {
  preset: MotionPresetId;
  fontFamily: FontChoiceId;
  fontSize: number; // px relative to 1080p baseline
  verticalPosition: number; // percentage from top (15..88)
  textColor: string;
  activeColor: string;
  emphasisColor: string;
  boxColor: string;
  strokeWidth: number;
  activeScale: number; // 1.0 .. 1.35
  maxWordsPerPage: number; // 2 .. 5
  maxCharsPerPage: number; // 16 .. 28
  pauseSplitMs: number; // 250 .. 800
  showSafeZones: boolean;
  fps: 30 | 60;
}

export interface ProjectState {
  title: string;
  aspectRatio: AspectRatioId;
  durationMs: number;
  words: WordToken[];
  style: MotionStyleConfig;
  lastNormalizedAt: string | null;
}

export interface NormalizationReport {
  wordsChanged: number;
  arabicCharsFixed: number;
  zwnjFixed: number;
  bidiIssuesFound: number;
}

export interface QualityIssue {
  id: string;
  wordId?: string;
  pageId?: string;
  severity: 'warning' | 'error';
  message: string;
}

export interface PipelineConfig {
  gpuModel: 'rtx4050-6gb' | 'rtx4060-8gb';
  systemRamGb: 16 | 32;
  whisperModel: 'large-v3-int8' | 'large-v3-fp16' | 'large-v3-turbo-int8';
  useVocalSeparation: boolean;
  useSileroVad: boolean;
  useWhisperXAlign: boolean;
  useLocalLlmQa: boolean;
  sequentialVramCleanup: boolean;
  renderEngine: 'remotion-nvenc' | 'ffmpeg-libass';
  remotionConcurrency: 1 | 2 | 3 | 4 | 6;
}

export interface PipelineStageMetric {
  id: string;
  title: string;
  tool: string;
  vramGb: number;
  ramGb: number;
  enabled: boolean;
  note: string;
}

export interface PipelineDiagnostics {
  vramLimitGb: number;
  peakVramGb: number;
  peakRamGb: number;
  vramSafe: boolean;
  ramSafe: boolean;
  warnings: string[];
  stages: PipelineStageMetric[];
}

export interface RepoEntry {
  id: string;
  layer: string;
  repo: string;
  url: string;
  verdict: 'primary' | 'complement' | 'alternative' | 'rejected';
  verdictLabel: string;
  vramFootprint: string;
  g614juNotes: string;
}

export interface RoadmapStep {
  stepNumber: number;
  title: string;
  subtitle: string;
  description: string;
  deliverables: string[];
}

export interface LocalPreflightStatus {
  platform: string;
  systemRamGb: number;
  gpu: {
    available: boolean;
    name: string;
    vramMb: number;
    driverVersion: string;
  };
  cuda: {
    available: boolean;
    version: string;
  };
  ffmpeg: {
    available: boolean;
    version: string;
    hasNvenc: boolean;
    hasLibass: boolean;
  };
  asrEngine: {
    scriptPresent: boolean;
    pythonBin: string;
    venvPresent: boolean;
    packagesReady: boolean;
    cudaReady: boolean;
    detail: string;
  };
  motionStudio: {
    configPresent: boolean;
    remotionInstalled: boolean;
    recommendedConcurrency: number;
  };
  agentSkills: {
    count: number;
    names: string[];
  };
  cloudFallbackConfigured: boolean;
}

export interface ServerRenderResult {
  jobId: string;
  engine: 'ffmpeg-libass' | 'remotion-nvenc';
  encoderUsed: string;
  downloadUrl: string;
  outputFilePath: string;
  sizeBytes: number;
  durationMs: number;
}

export type SelfTestStatus = 'pass' | 'warn' | 'fail';

export interface SelfTestGateResult {
  id:
    | 'torch-cuda-cudnn'
    | 'ffmpeg-nvenc-libass'
    | 'vram-guard'
    | 'local-api-health'
    | 'remotion-frame-render';
  title: string;
  status: SelfTestStatus;
  durationMs: number;
  detail: string;
}

export interface SelfTestReport {
  ranAt: string;
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  gates: SelfTestGateResult[];
}

export interface RuntimeToolItem {
  id: string;
  name: string;
  installed: boolean;
  isolated: boolean;
  version: string;
  path: string;
  sizeHint: string;
  sha256Verified: boolean;
  downloadUrl: string;
}

export interface RuntimeProvisionStatus {
  runtimeDir: string;
  diskFreeGb: number;
  diskEnough: boolean;
  offlineFontsReady: boolean;
  proxyConfigured: string;
  hfEndpoint: string;
  tools: RuntimeToolItem[];
}


