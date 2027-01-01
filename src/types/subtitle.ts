export type MotionPresetId =
  | 'kinetic-box'
  | 'word-pop'
  | 'editorial-clean'
  | 'fluorescent-sweep'
  | 'hook-impact';

export type AspectRatioId = '9:16' | '1:1' | '16:9';

export type CustomFontFormat = 'ttf' | 'otf' | 'woff2';

export interface CustomFontEntry {
  id: string;
  fontFamily: string;
  displayName: string;
  originalFilename: string;
  storedFilename: string;
  format: CustomFontFormat;
  sizeBytes: number;
  uploadedAt: string;
  ffmpegSupported: boolean;
}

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

export type ShadowPresetId = 'none' | 'soft' | 'hard' | 'glow' | 'backdrop';

export interface CustomCaptionPalette {
  id: string;
  name: string;
  textColor: string;
  activeColor: string;
  emphasisColor: string;
  strokeColor: string;
  shadowColor: string;
}

export interface CustomUiPalette {
  id: string;
  name: string;
  accentHex: string;
}

export interface MotionStyleConfig {
  preset: MotionPresetId;
  fontFamily: string;
  customFontId?: string;
  fontSize: number;
  horizontalPosition: number; // 12-88 percentage from left (50 = centered)
  verticalPosition: number; // 10-90 percentage from top
  boxMaxWidthPct: number; // 40-96 percentage of stage width
  textColor: string;
  activeColor: string;
  emphasisColor: string;
  boxColor: string;
  strokeWidth: number;
  strokeColor: string;
  shadowPreset: ShadowPresetId;
  shadowColor: string;
  shadowBlur: number; // 0-36 px
  shadowOffsetY: number; // 0-20 px
  boxRadius: number; // 0-28 px
  boxOpacity: number; // 0-100 %
  letterSpacing: number; // -2 to 10 px
  lineHeight: number; // 1.1 to 2.0
  activeScale: number;
  maxWordsPerPage: number;
  maxCharsPerPage: number;
  pauseSplitMs: number;
  showSafeZones: boolean;
  fps: 30 | 60;
}

export interface PipelineConfig {
  gpuModel: 'rtx4050-6gb' | 'rtx4060-8gb' | 'cpu-only';
  systemRamGb: 16 | 32;
  whisperModel: 'large-v3-int8' | 'large-v3-turbo-int8' | 'large-v3-fp16';
  useVocalSeparation: boolean;
  useSileroVad: boolean;
  useWhisperXAlign: boolean;
  useLocalLlmQa: boolean;
  sequentialVramCleanup: boolean;
  renderEngine: 'remotion-nvenc' | 'ffmpeg-libass';
  remotionConcurrency: 1 | 2 | 3 | 4 | 6;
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

export interface ProjectState {
  title: string;
  aspectRatio: AspectRatioId;
  durationMs: number;
  words: WordToken[];
  style: MotionStyleConfig;
  lastNormalizedAt: string | null;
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
  savedFileName: string;
  savedFolder: string;
  renamedFromCollision?: boolean;
  savedSubtitles?: string[];
  sizeBytes: number;
  durationMs: number;
}

export interface ExportDestinationInfo {
  defaultOutputRoot: string;
  existingSubfolders: string[];
  isDesktop: boolean;
  platform: string;
}

export interface RuntimeToolItem {
  id: 'uv' | 'python' | 'node' | 'ffmpeg' | 'remotion' | 'models';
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

export interface SelfTestGateResult {
  id:
    | 'torch-cuda-cudnn'
    | 'ffmpeg-nvenc-libass'
    | 'vram-guard'
    | 'local-api-health'
    | 'remotion-frame-render';
  title: string;
  status: 'pass' | 'warn' | 'fail';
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

export type DiagnosticStatus = 'PASS' | 'WARN' | 'FAIL';

export interface DiagnosticCheckResult {
  index: number;
  id: string;
  title: string;
  category: 'build' | 'gpu-asr' | 'render' | 'design' | 'security' | 'desktop';
  status: DiagnosticStatus;
  durationMs: number;
  summary: string;
  file?: string;
  error?: string;
  remediation?: string;
}

export interface DiagnosticReport {
  version: string;
  ranAt: string;
  totalDurationMs: number;
  host: {
    platform: string;
    arch: string;
    nodeVersion: string;
    appRoot: string;
    userDataRoot: string;
  };
  counts: {
    total: number;
    pass: number;
    warn: number;
    fail: number;
  };
  overallStatus: DiagnosticStatus;
  checks: DiagnosticCheckResult[];
  reportPaths: {
    json: string;
    markdown: string;
  };
}
