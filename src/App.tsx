import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  LocalPreflightStatus,
  MotionStyleConfig,
  NormalizationReport,
  PipelineConfig,
  ProjectState,
  WordToken,
} from './types/subtitle';
import {
  DEFAULT_PIPELINE_CONFIG,
  DEMO_PROJECT,
} from './data/demoProject';
import {
  auditCaptionsQuality,
  normalizeWordTokens,
} from './utils/persianNormalizer';
import {
  chunkWordsIntoPages,
  parseSRTToWords,
} from './utils/captionChunker';
import { extractAudio16kWavFromFile } from './utils/audioExtractor';
import { TopNav, type StudioStepId } from './components/TopNav';
import { VideoStage } from './components/VideoStage';
import { StyleInspector } from './components/StyleInspector';
import { WordQAEditor } from './components/WordQAEditor';
import { ExportModal } from './components/ExportModal';
import { SettingsSheet } from './components/SettingsSheet';
import { SetupWizardModal } from './components/SetupWizardModal';
import { apiFetch } from './utils/apiClient';

const STORAGE_PROJECT_KEY = 'kinetic_persian_studio_project_v1';
const STORAGE_PIPELINE_KEY = 'kinetic_persian_studio_pipeline_v1';

function loadInitialProject(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECT_KEY);
    if (!raw) return DEMO_PROJECT;
    const parsed = JSON.parse(raw) as ProjectState;
    if (Array.isArray(parsed.words) && parsed.style && parsed.aspectRatio) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return DEMO_PROJECT;
}

function loadInitialPipeline(): PipelineConfig {
  try {
    const raw = localStorage.getItem(STORAGE_PIPELINE_KEY);
    if (!raw) return DEFAULT_PIPELINE_CONFIG;
    return { ...DEFAULT_PIPELINE_CONFIG, ...(JSON.parse(raw) as Partial<PipelineConfig>) };
  } catch {
    return DEFAULT_PIPELINE_CONFIG;
  }
}

export default function App() {
  const [activeStep, setActiveStep] = useState<StudioStepId>('transcript');
  const [showEmptyDropCard, setShowEmptyDropCard] = useState(false);
  const [project, setProject] = useState<ProjectState>(loadInitialProject);
  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(loadInitialPipeline);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupWizardOpen, setSetupWizardOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return false;
    return params.get('setup') === '1';
  });
  const [isExportRendering, setIsExportRendering] = useState(false);

  // Playback & media state
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(380);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const filePickerRef = useRef<HTMLInputElement | null>(null);

  // Async local engine & QA states
  const [preflight, setPreflight] = useState<LocalPreflightStatus | null>(null);
  const [isLoadingPreflight, setIsLoadingPreflight] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isRealigning, setIsRealigning] = useState(false);
  const [hasManualEdits, setHasManualEdits] = useState(false);
  const [realignError, setRealignError] = useState<string | null>(null);
  const [lastNormReport, setLastNormReport] = useState<NormalizationReport | null>(null);

  const fetchPreflight = useCallback(async () => {
    setIsLoadingPreflight(true);
    try {
      const res = await apiFetch('/api/system/preflight');
      if (res.ok) {
        const data = (await res.json()) as LocalPreflightStatus;
        setPreflight(data);
      }
    } catch {
      // ignore offline probe error
    } finally {
      setIsLoadingPreflight(false);
    }
  }, []);

  useEffect(() => {
    fetchPreflight();
  }, [fetchPreflight]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(project));
    } catch {
      // ignore quota errors
    }
  }, [project]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PIPELINE_KEY, JSON.stringify(pipelineConfig));
    } catch {
      // ignore quota errors
    }
  }, [pipelineConfig]);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const pages = useMemo(
    () =>
      chunkWordsIntoPages(project.words, {
        maxWordsPerPage: project.style.maxWordsPerPage,
        maxCharsPerPage: project.style.maxCharsPerPage,
        pauseSplitMs: project.style.pauseSplitMs,
      }),
    [
      project.style.maxCharsPerPage,
      project.style.maxWordsPerPage,
      project.style.pauseSplitMs,
      project.words,
    ]
  );

  const qaIssues = useMemo(
    () => auditCaptionsQuality(project.words, pages, project.style.maxCharsPerPage),
    [pages, project.style.maxCharsPerPage, project.words]
  );

  // Playback loop (uploaded <video> or demo clock)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTick = performance.now();

    if (videoUrl && videoRef.current) {
      videoRef.current.currentTime = currentTimeMs / 1000;
      videoRef.current.play().catch(() => undefined);
    }

    const tick = (now: number) => {
      if (videoUrl && videoRef.current) {
        const ms = Math.round(videoRef.current.currentTime * 1000);
        if (videoRef.current.ended || ms >= project.durationMs) {
          setCurrentTimeMs(0);
          videoRef.current.currentTime = 0;
          setIsPlaying(false);
          return;
        }
        setCurrentTimeMs(ms);
      } else {
        const dt = now - lastTick;
        lastTick = now;
        setCurrentTimeMs((prev) => {
          const next = prev + dt;
          return next >= project.durationMs ? 0 : next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    };
  }, [isPlaying, project.durationMs, videoUrl]);

  // Space to play/pause when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (exportOpen || settingsOpen || setupWizardOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportOpen, settingsOpen, setupWizardOpen]);

  const handleSeek = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(project.durationMs, ms));
      setCurrentTimeMs(clamped);
      if (videoRef.current && videoUrl) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [project.durationMs, videoUrl]
  );

  const handleStyleChange = useCallback((patch: Partial<MotionStyleConfig>) => {
    setProject((prev) => ({
      ...prev,
      style: { ...prev.style, ...patch },
    }));
  }, []);

  const handleUpdateWord = useCallback((id: string, patch: Partial<WordToken>) => {
    setProject((prev) => ({
      ...prev,
      words: prev.words.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
    setHasManualEdits(true);
    setRealignError(null);
  }, []);

  const handleRunLocalNormalize = useCallback((): NormalizationReport => {
    let computedReport: NormalizationReport = {
      wordsChanged: 0,
      arabicCharsFixed: 0,
      zwnjFixed: 0,
      bidiIssuesFound: 0,
    };
    setProject((prev) => {
      const { words, report } = normalizeWordTokens(prev.words);
      computedReport = report;
      return {
        ...prev,
        words,
        lastNormalizedAt: new Date().toISOString(),
      };
    });
    setLastNormReport(computedReport);
    setRealignError(null);
    return computedReport;
  }, []);

  const handleRunRealign = useCallback(async () => {
    setIsRealigning(true);
    setRealignError(null);
    try {
      const res = await apiFetch('/api/normalize-persian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words: project.words }),
      });
      if (res.ok) {
        const data = (await res.json()) as { words?: WordToken[] };
        if (Array.isArray(data.words) && data.words.length > 0) {
          const { words: cleanWords, report } = normalizeWordTokens(data.words);
          setProject((prev) => ({
            ...prev,
            words: cleanWords,
            lastNormalizedAt: new Date().toISOString(),
          }));
          setLastNormReport(report);
        }
      } else {
        // Offline local fallback: re-normalize & lock monotonic timestamps locally
        setProject((prev) => {
          const { words: cleanWords, report } = normalizeWordTokens(prev.words);
          setLastNormReport(report);
          return { ...prev, words: cleanWords };
        });
      }
      setHasManualEdits(false);
    } catch {
      setRealignError('خطا در هم‌ترازی مجدد متن');
    } finally {
      setIsRealigning(false);
    }
  }, [project.words]);

  const handleUploadMedia = useCallback(async (file: File) => {
    setExtractError(null);
    setIsPlaying(false);
    setShowEmptyDropCard(false);
    setVideoFile(file);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setCurrentTimeMs(0);

    try {
      const extracted = await extractAudio16kWavFromFile(file);
      setProject((prev) => ({
        ...prev,
        title: file.name.replace(/\.[^.]+$/, ''),
        durationMs: Math.max(2000, extracted.durationMs),
      }));
    } catch {
      setProject((prev) => ({
        ...prev,
        title: file.name.replace(/\.[^.]+$/, ''),
      }));
    }
  }, []);

  const handleExtractSubtitles = useCallback(async () => {
    if (!videoFile) return;
    setIsExtracting(true);
    setExtractError(null);
    try {
      const extracted = await extractAudio16kWavFromFile(videoFile);
      const useLocalEngine = Boolean(preflight?.asrEngine.packagesReady);
      const endpoint = useLocalEngine ? '/api/local/transcribe' : '/api/transcribe';
      const payload = useLocalEngine
        ? {
            audioBase64: extracted.wavBase64,
            fileExtension: 'wav',
            model:
              pipelineConfig.whisperModel === 'large-v3-turbo-int8'
                ? 'large-v3-turbo'
                : 'large-v3',
            computeType:
              pipelineConfig.whisperModel === 'large-v3-fp16' ? 'float16' : 'int8_float16',
            separateVocals: pipelineConfig.useVocalSeparation,
          }
        : {
            audioBase64: extracted.wavBase64,
            mimeType: 'audio/wav',
            durationMs: extracted.durationMs,
          };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { words?: WordToken[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در استخراج زیرنویس');
      }
      if (!Array.isArray(data.words) || data.words.length === 0) {
        throw new Error('کلمه‌ای از فایل صوتی تشخیص داده نشد.');
      }

      const { words: normalized, report } = normalizeWordTokens(data.words);
      setProject((prev) => ({
        ...prev,
        durationMs: Math.max(extracted.durationMs, normalized[normalized.length - 1].endMs + 400),
        words: normalized,
        lastNormalizedAt: new Date().toISOString(),
      }));
      setLastNormReport(report);
      setHasManualEdits(false);
      setCurrentTimeMs(normalized[0].startMs);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'خطا در پردازش صوت ویدیو');
    } finally {
      setIsExtracting(false);
    }
  }, [
    pipelineConfig.useVocalSeparation,
    pipelineConfig.whisperModel,
    preflight?.asrEngine.packagesReady,
    videoFile,
  ]);

  const handleImportCaptionsFile = useCallback(async (file: File) => {
    setExtractError(null);
    setShowEmptyDropCard(false);
    try {
      const content = await file.text();
      let importedWords: WordToken[] = [];

      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(content) as Array<{
          text?: string;
          word?: string;
          startMs?: number;
          endMs?: number;
          start?: number;
          end?: number;
          confidence?: number;
          highlight?: boolean;
        }>;
        if (!Array.isArray(parsed)) throw new Error('ساختار فایل زیرنویس معتبر نیست.');
        importedWords = parsed
          .filter((item) => (item.text ?? item.word ?? '').trim().length > 0)
          .map((item, idx) => {
            const startMs =
              typeof item.startMs === 'number'
                ? item.startMs
                : Math.round((item.start ?? 0) * 1000);
            const endMs =
              typeof item.endMs === 'number'
                ? item.endMs
                : Math.round((item.end ?? startMs / 1000 + 0.3) * 1000);
            return {
              id: `imp-${idx + 1}-${Date.now()}`,
              text: (item.text ?? item.word ?? '').trim(),
              startMs: Math.max(0, startMs),
              endMs: Math.max(startMs + 60, endMs),
              confidence: item.confidence ?? 0.96,
              highlight: Boolean(item.highlight),
            };
          });
      } else {
        importedWords = parseSRTToWords(content);
      }

      if (importedWords.length === 0) {
        throw new Error('هیچ زیرنویسی در فایل پیدا نشد.');
      }

      const totalMs = Math.max(3000, importedWords[importedWords.length - 1].endMs + 500);
      setProject((prev) => ({
        ...prev,
        words: importedWords,
        durationMs: Math.max(prev.durationMs, totalMs),
      }));
      setCurrentTimeMs(importedWords[0].startMs);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'خطا در خواندن فایل زیرنویس');
    }
  }, []);

  const handleResetDemo = useCallback(() => {
    setIsPlaying(false);
    setProject(DEMO_PROJECT);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setVideoFile(null);
    setCurrentTimeMs(380);
    setShowEmptyDropCard(false);
    setHasManualEdits(false);
    setLastNormReport(null);
    setExtractError(null);
    setRealignError(null);
  }, []);

  const handleSelectStep = (step: StudioStepId) => {
    setActiveStep(step);
    if (step === 'video' && !videoUrl) {
      setShowEmptyDropCard(true);
    } else {
      setShowEmptyDropCard(false);
    }
  };

  const isBusy = isExtracting || isRealigning || isExportRendering;
  const busyLabel = isExtracting
    ? '۲.۵ GB'
    : isExportRendering
    ? '۱.۵ GB'
    : isRealigning
    ? '۱.۴ GB'
    : undefined;

  return (
    <div className="relative flex min-h-screen lg:h-screen lg:overflow-hidden flex-col bg-[#07080C] text-[#F5F5F7] p-3 gap-3">
      {/* Subtle Ambient Light Fields for Authentic Liquid Glass Refraction */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 right-[12%] h-[420px] w-[420px] rounded-full bg-[#0A84FF] opacity-[0.12] blur-[130px]" />
        <div className="absolute bottom-[-120px] left-[18%] h-[460px] w-[460px] rounded-full bg-[#4B5E94] opacity-[0.14] blur-[140px]" />
        <div className="absolute top-[38%] left-[46%] h-[320px] w-[320px] rounded-full bg-[#1D4E89] opacity-[0.10] blur-[130px]" />
      </div>

      {/* Hidden Global Media/Captions Picker */}
      <input
        ref={filePickerRef}
        type="file"
        accept="video/*,audio/*,.srt,.json"
        aria-label="انتخاب فایل ویدیو یا زیرنویس"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            if (f.name.endsWith('.srt') || f.name.endsWith('.json')) {
              handleImportCaptionsFile(f);
            } else {
              handleUploadMedia(f);
            }
          }
          e.target.value = '';
        }}
      />

      {/* Section 1: Floating 52px Liquid Glass Header */}
      <TopNav
        activeStep={activeStep}
        onSelectStep={handleSelectStep}
        fileName={videoFile?.name ?? project.title}
        onPickVideo={() => filePickerRef.current?.click()}
        preflight={preflight}
        isLoadingPreflight={isLoadingPreflight}
        onRefreshPreflight={fetchPreflight}
        pipelineConfig={pipelineConfig}
        isBusy={isBusy}
        busyLabel={busyLabel}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSetupWizard={() => setSetupWizardOpen(true)}
        onOpenExport={() => setExportOpen(true)}
      />

      {/* Floating 3-Column Studio Workspace (RTL: Right Transcript | Center Hero Video | Left Inspector) */}
      <main className="relative z-10 flex flex-1 min-h-0 flex-col lg:flex-row gap-3">
        {/* Right Column (RTL): QA Gate Transcript Panel (~356px) */}
        <div
          className={`min-h-0 lg:block lg:w-[356px] lg:shrink-0 ${
            activeStep === 'transcript' ? 'block flex-1 lg:flex-none' : 'hidden'
          }`}
        >
          <WordQAEditor
            words={project.words}
            pages={pages}
            issues={qaIssues}
            currentTimeMs={currentTimeMs}
            onSeek={handleSeek}
            onUpdateWord={handleUpdateWord}
            onRunLocalNormalize={handleRunLocalNormalize}
            onRunRealign={handleRunRealign}
            isRealigning={isRealigning}
            hasManualEdits={hasManualEdits}
            realignError={realignError}
            lastReport={lastNormReport}
          />
        </div>

        {/* Center Column: Spacious Hero Video Stage (50%–55% width) */}
        <div
          className={`min-h-0 min-w-0 lg:flex lg:flex-1 ${
            activeStep === 'video' ? 'flex flex-1' : 'hidden lg:flex'
          }`}
        >
          <VideoStage
            aspectRatio={project.aspectRatio}
            onChangeAspectRatio={(ratio) =>
              setProject((p) => ({ ...p, aspectRatio: ratio }))
            }
            style={project.style}
            pages={pages}
            currentTimeMs={currentTimeMs}
            durationMs={project.durationMs}
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSeek={handleSeek}
            videoUrl={videoUrl}
            videoRef={videoRef}
            onUploadMedia={handleUploadMedia}
            onImportCaptionsFile={handleImportCaptionsFile}
            onExtractSubtitles={handleExtractSubtitles}
            isExtracting={isExtracting}
            extractError={extractError}
            showEmptyDropCard={showEmptyDropCard}
            onDismissEmptyCard={() => {
              setShowEmptyDropCard(false);
              setActiveStep('transcript');
            }}
            onOpenFilePicker={() => filePickerRef.current?.click()}
          />
        </div>

        {/* Left Column (RTL): Final Cut Style & Motion Inspector (~300px) */}
        <div
          className={`min-h-0 lg:block lg:w-[300px] lg:shrink-0 ${
            activeStep === 'style' ? 'block flex-1 lg:flex-none' : 'hidden'
          }`}
        >
          <StyleInspector
            style={project.style}
            onChangeStyle={handleStyleChange}
            pipelineConfig={pipelineConfig}
            onChangePipeline={(patch) =>
              setPipelineConfig((prev) => ({ ...prev, ...patch }))
            }
          />
        </div>
      </main>

      {/* Advanced Settings Sheet (Progressive Disclosure via Gear Icon) */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={pipelineConfig}
        onChangeConfig={(patch) =>
          setPipelineConfig((prev) => ({ ...prev, ...patch }))
        }
        preflight={preflight}
        onResetDemo={handleResetDemo}
      />

      {/* Section 5: Clean Progress & Export Glass Sheet */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title={project.title}
        aspectRatio={project.aspectRatio}
        durationMs={project.durationMs}
        words={project.words}
        pages={pages}
        style={project.style}
        videoFile={videoFile}
        preflight={preflight}
        pipelineConfig={pipelineConfig}
        onChangeRenderEngine={(renderEngine) =>
          setPipelineConfig((prev) => ({ ...prev, renderEngine }))
        }
        onRenderStateChange={setIsExportRendering}
      />
      {/* Section 6: Liquid Glass Auto-Setup & 5-Gate Self-Test Wizard */}
      <SetupWizardModal
        open={setupWizardOpen}
        onClose={() => setSetupWizardOpen(false)}
        preflight={preflight}
        onRefreshPreflight={fetchPreflight}
      />
    </div>
  );
}
