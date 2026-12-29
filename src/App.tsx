import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type {
  AppViewId,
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
import {
  extractAudio16kWavFromFile,
  synthesizeDemoWaveform,
} from './utils/audioExtractor';
import { TopNav } from './components/TopNav';
import { VideoStage } from './components/VideoStage';
import { StyleInspector } from './components/StyleInspector';
import { WordQAEditor } from './components/WordQAEditor';
import { TimelineTrack } from './components/TimelineTrack';
import { ExportModal } from './components/ExportModal';
import { LocalPipelineView } from './components/LocalPipelineView';
import { RoadmapReposView } from './components/RoadmapReposView';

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
  const [activeView, setActiveView] = useState<AppViewId>('studio');
  const [project, setProject] = useState<ProjectState>(loadInitialProject);
  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(loadInitialPipeline);
  const [exportOpen, setExportOpen] = useState(false);

  // Playback & media state
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(380);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [waveform, setWaveform] = useState<number[]>(() =>
    synthesizeDemoWaveform(DEMO_PROJECT.words, DEMO_PROJECT.durationMs, 96)
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Async AI / local engine states
  const [preflight, setPreflight] = useState<LocalPreflightStatus | null>(null);
  const [isLoadingPreflight, setIsLoadingPreflight] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [isProofreading, setIsProofreading] = useState(false);
  const [proofreadError, setProofreadError] = useState<string | null>(null);
  const [lastNormReport, setLastNormReport] = useState<NormalizationReport | null>(null);

  const fetchPreflight = useCallback(async () => {
    setIsLoadingPreflight(true);
    try {
      const res = await fetch('/api/system/preflight');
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

  // Persist project & pipeline config to localStorage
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

  // Clean up object URL on unmount/change
  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  // Derived kinetic caption pages & QA issues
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

  // Animation loop for playback (synchronizes either uploaded <video> or demo timeline clock)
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
          if (next >= project.durationMs) {
            return 0; // loop smoothly in demo preview
          }
          return next;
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

  // Global keyboard shortcut: Space to play/pause when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeView !== 'studio' || exportOpen) return;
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
  }, [activeView, exportOpen]);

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
  }, []);

  const handleDeleteWord = useCallback((id: string) => {
    setProject((prev) => ({
      ...prev,
      words: prev.words.filter((w) => w.id !== id),
    }));
  }, []);

  const handleAddWordAfter = useCallback((id: string) => {
    setProject((prev) => {
      const idx = prev.words.findIndex((w) => w.id === id);
      if (idx === -1) return prev;
      const cur = prev.words[idx];
      const nextWord: WordToken = {
        id: `w-manual-${Date.now()}`,
        text: 'کلمه',
        startMs: cur.endMs + 20,
        endMs: cur.endMs + 320,
        confidence: 1,
        highlight: false,
      };
      const updated = [...prev.words];
      updated.splice(idx + 1, 0, nextWord);
      return {
        ...prev,
        durationMs: Math.max(prev.durationMs, nextWord.endMs + 400),
        words: updated,
      };
    });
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
    setProofreadError(null);
    return computedReport;
  }, []);

  const handleRunAiProofread = useCallback(async () => {
    setIsProofreading(true);
    setProofreadError(null);
    try {
      const res = await fetch('/api/normalize-persian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words: project.words }),
      });
      const data = (await res.json()) as { words?: WordToken[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در ارتباط با سرویس تصحیح هوشمند');
      }
      if (Array.isArray(data.words) && data.words.length > 0) {
        const { words: cleanWords, report } = normalizeWordTokens(data.words);
        setProject((prev) => ({
          ...prev,
          words: cleanWords,
          lastNormalizedAt: new Date().toISOString(),
        }));
        setLastNormReport(report);
      }
    } catch (err) {
      setProofreadError(err instanceof Error ? err.message : 'خطا در تصحیح هوشمند فارسی');
    } finally {
      setIsProofreading(false);
    }
  }, [project.words]);

  const handleUploadMedia = useCallback(async (file: File) => {
    setExtractError(null);
    setIsPlaying(false);
    setVideoFile(file);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setCurrentTimeMs(0);

    try {
      const extracted = await extractAudio16kWavFromFile(file);
      setWaveform(extracted.waveform);
      setProject((prev) => ({
        ...prev,
        title: file.name.replace(/\.[^.]+$/, ''),
        durationMs: Math.max(2000, extracted.durationMs),
      }));
    } catch {
      // Video still plays visually even if Web Audio cannot decode exotic codecs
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
      setWaveform(extracted.waveform);

      // Prefer 100% local Python asr-engine (faster-whisper + WhisperX) whenever installed on host
      const useLocalEngine = Boolean(preflight?.asrEngine.packagesReady);
      const endpoint = useLocalEngine ? '/api/local/transcribe' : '/api/transcribe';
      const payload = useLocalEngine
        ? {
            audioBase64: extracted.wavBase64,
            fileExtension: 'wav',
            model: pipelineConfig.whisperModel === 'large-v3-turbo-int8' ? 'large-v3-turbo' : 'large-v3',
            computeType: pipelineConfig.whisperModel === 'large-v3-fp16' ? 'float16' : 'int8_float16',
            separateVocals: pipelineConfig.useVocalSeparation,
          }
        : {
            audioBase64: extracted.wavBase64,
            mimeType: 'audio/wav',
            durationMs: extracted.durationMs,
          };

      const res = await fetch(endpoint, {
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
      setCurrentTimeMs(normalized[0].startMs);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'خطا در پردازش صوت ویدیو');
    } finally {
      setIsExtracting(false);
    }
  }, [pipelineConfig.useVocalSeparation, pipelineConfig.whisperModel, preflight?.asrEngine.packagesReady, videoFile]);

  const handleImportCaptionsFile = useCallback(async (file: File) => {
    setExtractError(null);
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
        if (!Array.isArray(parsed)) throw new Error('ساختار JSON معتبر نیست.');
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
      if (!videoFile) {
        setWaveform(synthesizeDemoWaveform(importedWords, totalMs, 96));
      }
      setCurrentTimeMs(importedWords[0].startMs);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'خطا در خواندن فایل زیرنویس');
    }
  }, [videoFile]);

  const handleResetDemo = useCallback(() => {
    setIsPlaying(false);
    setProject(DEMO_PROJECT);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setVideoFile(null);
    setWaveform(synthesizeDemoWaveform(DEMO_PROJECT.words, DEMO_PROJECT.durationMs, 96));
    setCurrentTimeMs(380);
    setLastNormReport(null);
    setExtractError(null);
    setProofreadError(null);
  }, []);

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      <TopNav
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenExport={() => setExportOpen(true)}
      />

      {activeView === 'studio' && (
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col">
          {/* Compact Project Sub-Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0D1119] px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <label htmlFor="project-title-input" className="sr-only">
                نام پروژه
              </label>
              <input
                id="project-title-input"
                type="text"
                value={project.title}
                onChange={(e) => setProject((p) => ({ ...p, title: e.target.value }))}
                className="min-w-0 max-w-xs rounded bg-transparent px-1.5 py-0.5 text-sm font-bold text-slate-100 focus:bg-[#131926] focus:outline-none focus:ring-1 focus:ring-amber-400/60"
              />
              <span className="hidden sm:inline text-xs text-slate-500" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline text-xs text-slate-400">
                پروفایل هدف: ASUS ROG Strix G16 (G614JU)
              </span>
            </div>

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-xs text-slate-400 transition-colors hover:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              بازنشانی پروژه نمونه
            </button>
          </div>

          {/* 3-Column Studio Workspace (RTL desktop: Word QA Editor | Video Stage | Motion Inspector; Mobile: Stage first) */}
          <div className="grid flex-1 grid-cols-1 lg:grid-cols-12">
            <div className="order-2 lg:order-1 lg:col-span-4">
              <WordQAEditor
                words={project.words}
                pages={pages}
                issues={qaIssues}
                currentTimeMs={currentTimeMs}
                onSeek={handleSeek}
                onUpdateWord={handleUpdateWord}
                onDeleteWord={handleDeleteWord}
                onAddWordAfter={handleAddWordAfter}
                onRunLocalNormalize={handleRunLocalNormalize}
                onRunAiProofread={handleRunAiProofread}
                isProofreading={isProofreading}
                proofreadError={proofreadError}
                lastReport={lastNormReport}
              />
            </div>

            <div className="order-1 lg:order-2 lg:col-span-5">
              <VideoStage
                aspectRatio={project.aspectRatio}
                onChangeAspectRatio={(ratio) =>
                  setProject((p) => ({ ...p, aspectRatio: ratio }))
                }
                style={project.style}
                onToggleSafeZones={() =>
                  handleStyleChange({ showSafeZones: !project.style.showSafeZones })
                }
                pages={pages}
                currentTimeMs={currentTimeMs}
                durationMs={project.durationMs}
                isPlaying={isPlaying}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                onSeek={handleSeek}
                videoUrl={videoUrl}
                videoFileName={videoFile?.name ?? null}
                videoRef={videoRef}
                onUploadMedia={handleUploadMedia}
                onExtractSubtitles={handleExtractSubtitles}
                isExtracting={isExtracting}
                extractError={extractError}
                onImportCaptionsFile={handleImportCaptionsFile}
              />
            </div>

            <div className="order-3 lg:col-span-3">
              <StyleInspector style={project.style} onChange={handleStyleChange} />
            </div>
          </div>

          {/* Bottom Precision Timeline */}
          <TimelineTrack
            pages={pages}
            waveform={waveform}
            currentTimeMs={currentTimeMs}
            durationMs={project.durationMs}
            onSeek={handleSeek}
          />
        </main>
      )}

      {activeView === 'pipeline' && (
        <LocalPipelineView
          config={pipelineConfig}
          onChangeConfig={(patch) =>
            setPipelineConfig((prev) => ({ ...prev, ...patch }))
          }
          preflight={preflight}
          onRefreshPreflight={fetchPreflight}
          isLoadingPreflight={isLoadingPreflight}
        />
      )}

      {activeView === 'roadmap' && <RoadmapReposView />}

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title={project.title}
        aspectRatio={project.aspectRatio}
        durationMs={project.durationMs}
        words={project.words}
        pages={pages}
        style={project.style}
        videoEl={videoRef.current}
        videoFile={videoFile}
        hasVideo={Boolean(videoUrl)}
        preflight={preflight}
        remotionConcurrency={pipelineConfig.remotionConcurrency}
      />
    </div>
  );
}
