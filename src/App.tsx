import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CustomFontEntry,
  LocalPreflightStatus,
  MotionStyleConfig,
  NormalizationReport,
  PipelineConfig,
  ProjectState,
  WordToken,
} from './types/subtitle';
import {
  DEFAULT_PIPELINE_CONFIG,
  DEFAULT_STYLE_CONFIG,
  EMPTY_PROJECT,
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
import { useTheme } from './utils/theme';
import {
  computeWaveformPeaksFromWords,
  extractWaveformPeaksFromFile,
} from './utils/waveform';
import { TopNav, type StudioStepId } from './components/TopNav';
import { VideoStage } from './components/VideoStage';
import { StyleInspector } from './components/StyleInspector';
import { WordQAEditor } from './components/WordQAEditor';
import { ExportModal } from './components/ExportModal';
import { SettingsSheet } from './components/SettingsSheet';
import { SetupWizardModal } from './components/SetupWizardModal';
import { DiagnosticReportModal } from './components/DiagnosticReportModal';
import { apiFetch } from './utils/apiClient';

const STORAGE_PROJECT_KEY = 'kinetic_persian_studio_project_v1';
const STORAGE_PIPELINE_KEY = 'kinetic_persian_studio_pipeline_v1';
const MAX_UNDO_HISTORY = 30;

function isLegacyDemoProject(parsed: ProjectState): boolean {
  return (
    parsed.title === 'ریلز تست پایپ‌لاین لوکال G614JU' &&
    Array.isArray(parsed.words) &&
    parsed.words[0]?.id === 'd-1'
  );
}

function loadInitialProject(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECT_KEY);
    if (!raw) return EMPTY_PROJECT;
    const parsed = JSON.parse(raw) as ProjectState;
    if (isLegacyDemoProject(parsed)) {
      localStorage.removeItem(STORAGE_PROJECT_KEY);
      return EMPTY_PROJECT;
    }
    if (Array.isArray(parsed.words) && parsed.style && parsed.aspectRatio) {
      return {
        ...parsed,
        style: { ...DEFAULT_STYLE_CONFIG, ...parsed.style },
      };
    }
  } catch {
    // ignore storage errors
  }
  return EMPTY_PROJECT;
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
  const {
    preference: themePreference,
    setPreference: setThemePreference,
    pinkPalette,
    setPinkPalette,
    customAccentHex,
    setCustomAccentHex,
    customUiPalettes,
    addCustomUiPalette,
    deleteCustomUiPalette,
  } = useTheme();

  const [activeStep, setActiveStep] = useState<StudioStepId>('transcript');
  const [project, setProject] = useState<ProjectState>(loadInitialProject);
  const [showEmptyDropCard, setShowEmptyDropCard] = useState<boolean>(
    () => project.words.length === 0
  );
  const [wordHistory, setWordHistory] = useState<WordToken[][]>([]);
  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(loadInitialPipeline);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [setupWizardOpen, setSetupWizardOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return false;
    return params.get('setup') === '1';
  });
  const [isExportRendering, setIsExportRendering] = useState(false);

  // Playback & media state
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(() => {
    const first = project.words[0];
    if (!first) return 0;
    return Math.min(first.endMs - 10, first.startMs + 180);
  });
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [audioPeaks, setAudioPeaks] = useState<number[] | null>(null);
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

  // Custom user fonts state
  const [customFonts, setCustomFonts] = useState<CustomFontEntry[]>([]);
  const [isUploadingFont, setIsUploadingFont] = useState(false);
  const [fontError, setFontError] = useState<string | null>(null);
  const loadedFontIdsRef = useRef<Set<string>>(new Set());

  const registerFontInBrowser = useCallback(async (entry: CustomFontEntry) => {
    if (typeof window === 'undefined' || typeof FontFace === 'undefined') return;
    if (loadedFontIdsRef.current.has(entry.id)) return;
    try {
      const res = await apiFetch(`/api/fonts/${entry.id}/file`);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      const face = new FontFace(entry.fontFamily, buf);
      const loaded = await face.load();
      document.fonts.add(loaded);
      loadedFontIdsRef.current.add(entry.id);
    } catch {
      // font might still render via fallback if browser refuses malformed glyph tables
    }
  }, []);

  const fetchCustomFonts = useCallback(async () => {
    try {
      const res = await apiFetch('/api/fonts');
      if (!res.ok) return;
      const data = (await res.json()) as { fonts?: CustomFontEntry[] };
      const list = Array.isArray(data.fonts) ? data.fonts : [];
      setCustomFonts(list);
      for (const entry of list) {
        void registerFontInBrowser(entry);
      }
    } catch {
      // ignore offline error
    }
  }, [registerFontInBrowser]);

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
    fetchCustomFonts();
  }, [fetchCustomFonts, fetchPreflight]);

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

  const waveformPeaks = useMemo(() => {
    if (audioPeaks && audioPeaks.length > 0) return audioPeaks;
    return computeWaveformPeaksFromWords(project.words, project.durationMs, 56);
  }, [audioPeaks, project.durationMs, project.words]);

  const handleUndoWords = useCallback(() => {
    setWordHistory((prev) => {
      if (prev.length === 0) return prev;
      const previousWords = prev[prev.length - 1];
      if (!previousWords) return prev;
      setProject((proj) => ({ ...proj, words: previousWords }));
      setRealignError(null);
      return prev.slice(0, -1);
    });
  }, []);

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

  // Global Studio Shortcuts: Space (Play/Pause) & Ctrl+Z (Undo word edits)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (exportOpen || settingsOpen || setupWizardOpen || diagnosticsOpen) return;
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (!isEditingInput && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        if (wordHistory.length > 0) {
          e.preventDefault();
          handleUndoWords();
        }
        return;
      }

      if (isEditingInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [diagnosticsOpen, exportOpen, handleUndoWords, settingsOpen, setupWizardOpen, wordHistory.length]);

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

  const handleUploadCustomFont = useCallback(
    async (file: File) => {
      setFontError(null);
      if (file.size > 15 * 1024 * 1024) {
        setFontError('حجم فونت نباید بیشتر از ۱۵ مگابایت باشد.');
        return;
      }
      setIsUploadingFont(true);
      try {
        const res = await apiFetch('/api/fonts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Font-Filename': encodeURIComponent(file.name),
          },
          body: file,
        });
        const data = (await res.json()) as { font?: CustomFontEntry; error?: string };
        if (!res.ok || !data.font) {
          throw new Error(data.error || 'خطا در آپلود فونت دلخواه');
        }
        const entry = data.font;
        await registerFontInBrowser(entry);
        setCustomFonts((prev) => [entry, ...prev.filter((f) => f.id !== entry.id)]);
        handleStyleChange({ fontFamily: entry.fontFamily, customFontId: entry.id });
      } catch (err) {
        setFontError(err instanceof Error ? err.message : 'خطا در بارگذاری فونت');
      } finally {
        setIsUploadingFont(false);
      }
    },
    [handleStyleChange, registerFontInBrowser]
  );

  const handleDeleteCustomFont = useCallback(
    async (fontId: string) => {
      setFontError(null);
      try {
        const res = await apiFetch(`/api/fonts/${fontId}`, { method: 'DELETE' });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'خطا در حذف فونت');
        }
        loadedFontIdsRef.current.delete(fontId);
        setCustomFonts((prev) => prev.filter((f) => f.id !== fontId));
        setProject((prev) =>
          prev.style.customFontId === fontId
            ? {
                ...prev,
                style: { ...prev.style, fontFamily: 'Vazirmatn', customFontId: undefined },
              }
            : prev
        );
      } catch (err) {
        setFontError(err instanceof Error ? err.message : 'خطا در حذف فونت');
      }
    },
    []
  );

  const handleUpdateWord = useCallback((id: string, patch: Partial<WordToken>) => {
    setProject((prev) => {
      setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), prev.words]);
      return {
        ...prev,
        words: prev.words.map((w) => (w.id === id ? { ...w, ...patch } : w)),
      };
    });
    setHasManualEdits(true);
    setRealignError(null);
  }, []);

  const handleRunLocalNormalize = useCallback((): NormalizationReport => {
    const { words, report } = normalizeWordTokens(project.words);
    if (report.wordsChanged > 0) {
      setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), project.words]);
    }
    setProject((prev) => ({
      ...prev,
      words,
      lastNormalizedAt: new Date().toISOString(),
    }));
    setLastNormReport(report);
    setRealignError(null);
    return report;
  }, [project.words]);

  const streamFileForLocalApi = useCallback(async (file: File): Promise<string> => {
    const mediaExt = file.name.split('.').pop()?.toLowerCase() || 'mp4';
    const uploadRes = await apiFetch('/api/local/upload-stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Media-Ext': mediaExt,
      },
      body: file,
    });
    const uploadData = (await uploadRes.json()) as { uploadId?: string; error?: string };
    if (!uploadRes.ok || !uploadData.uploadId) {
      throw new Error(uploadData.error || 'خطا در استریم فایل رسانه‌ای به سرور لوکال');
    }
    return uploadData.uploadId;
  }, []);

  const readMediaDurationMs = useCallback((objectUrl: string, isAudioOnly: boolean): Promise<number | null> => {
    return new Promise((resolve) => {
      const el = document.createElement(isAudioOnly ? 'audio' : 'video');
      el.preload = 'metadata';
      const cleanup = () => {
        el.onloadedmetadata = null;
        el.onerror = null;
        el.removeAttribute('src');
        el.load();
      };
      const timer = window.setTimeout(() => {
        cleanup();
        resolve(null);
      }, 4500);
      el.onloadedmetadata = () => {
        window.clearTimeout(timer);
        const sec = el.duration;
        cleanup();
        resolve(Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : null);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        cleanup();
        resolve(null);
      };
      el.src = objectUrl;
    });
  }, []);

  const handleRunRealign = useCallback(async () => {
    setIsRealigning(true);
    setRealignError(null);
    try {
      const canUseLocalRealign =
        Boolean(preflight?.asrEngine.packagesReady) &&
        Boolean(videoFile) &&
        project.words.length > 0;

      if (canUseLocalRealign && videoFile) {
        const correctedText = project.words
          .map((w) => w.text.trim())
          .filter(Boolean)
          .join(' ');
        if (!correctedText) {
          setHasManualEdits(false);
          return;
        }
        const uploadId = await streamFileForLocalApi(videoFile);
        const res = await apiFetch('/api/local/realign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploadId,
            correctedText,
            model:
              pipelineConfig.whisperModel === 'large-v3-turbo-int8'
                ? 'large-v3-turbo'
                : 'large-v3',
            computeType:
              pipelineConfig.whisperModel === 'large-v3-fp16' ? 'float16' : 'int8_float16',
            separateVocals: pipelineConfig.useVocalSeparation,
          }),
        });
        const data = (await res.json()) as { words?: WordToken[]; error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'خطا در هم‌ترازی مجدد صوتی (stable-ts)');
        }
        if (Array.isArray(data.words) && data.words.length > 0) {
          const { words: cleanWords, report } = normalizeWordTokens(data.words);
          const lastWord = cleanWords[cleanWords.length - 1];
          setProject((prev) => {
            setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), prev.words]);
            return {
              ...prev,
              durationMs: Math.max(prev.durationMs, (lastWord?.endMs ?? 0) + 400),
              words: cleanWords,
              lastNormalizedAt: new Date().toISOString(),
            };
          });
          setLastNormReport(report);
        }
        setHasManualEdits(false);
        return;
      }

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
        setProject((prev) => {
          const { words: cleanWords, report } = normalizeWordTokens(prev.words);
          setLastNormReport(report);
          return { ...prev, words: cleanWords };
        });
      }
      setHasManualEdits(false);
    } catch (err) {
      setRealignError(err instanceof Error ? err.message : 'خطا در هم‌ترازی مجدد متن');
    } finally {
      setIsRealigning(false);
    }
  }, [
    pipelineConfig.useVocalSeparation,
    pipelineConfig.whisperModel,
    preflight?.asrEngine.packagesReady,
    project.words,
    streamFileForLocalApi,
    videoFile,
  ]);

  const handleUploadMedia = useCallback(
    async (file: File) => {
      setExtractError(null);
      setIsPlaying(false);
      setShowEmptyDropCard(false);
      setVideoFile(file);
      setAudioPeaks(null);
      const nextUrl = URL.createObjectURL(file);
      setVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setCurrentTimeMs(0);

      extractWaveformPeaksFromFile(file, 56).then((peaks) => {
        if (peaks) setAudioPeaks(peaks);
      });

      const isAudioOnly = file.type.startsWith('audio/');
      const metaDurationMs = await readMediaDurationMs(nextUrl, isAudioOnly);
      if (metaDurationMs && metaDurationMs > 0) {
        setProject((prev) => ({
          ...prev,
          title: file.name.replace(/\.[^.]+$/, ''),
          durationMs: Math.max(2000, metaDurationMs),
        }));
        return;
      }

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
    },
    [readMediaDurationMs]
  );

  const handleExtractSubtitles = useCallback(async () => {
    if (!videoFile) return;
    setIsExtracting(true);
    setExtractError(null);
    try {
      const useLocalEngine = Boolean(preflight?.asrEngine.packagesReady);
      let fallbackDurationMs = project.durationMs;
      let res: Response;

      if (useLocalEngine) {
        // Stream full media file directly to local disk so long videos (>3 min) are never truncated in browser RAM
        const uploadId = await streamFileForLocalApi(videoFile);
        res = await apiFetch('/api/local/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploadId,
            model:
              pipelineConfig.whisperModel === 'large-v3-turbo-int8'
                ? 'large-v3-turbo'
                : 'large-v3',
            computeType:
              pipelineConfig.whisperModel === 'large-v3-fp16' ? 'float16' : 'int8_float16',
            separateVocals: pipelineConfig.useVocalSeparation,
          }),
        });
      } else {
        const extracted = await extractAudio16kWavFromFile(videoFile);
        fallbackDurationMs = extracted.durationMs;
        res = await apiFetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: extracted.wavBase64,
            mimeType: 'audio/wav',
            durationMs: extracted.durationMs,
          }),
        });
      }

      const data = (await res.json()) as { words?: WordToken[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در استخراج زیرنویس');
      }
      if (!Array.isArray(data.words) || data.words.length === 0) {
        throw new Error('کلمه‌ای از فایل صوتی تشخیص داده نشد.');
      }

      const { words: normalized, report } = normalizeWordTokens(data.words);
      const lastWord = normalized[normalized.length - 1];
      const firstWord = normalized[0];
      setProject((prev) => {
        setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), prev.words]);
        return {
          ...prev,
          durationMs: Math.max(prev.durationMs, fallbackDurationMs, (lastWord?.endMs ?? 0) + 400),
          words: normalized,
          lastNormalizedAt: new Date().toISOString(),
        };
      });
      setLastNormReport(report);
      setHasManualEdits(false);
      setCurrentTimeMs(firstWord?.startMs ?? 0);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'خطا در پردازش صوت ویدیو');
    } finally {
      setIsExtracting(false);
    }
  }, [
    pipelineConfig.useVocalSeparation,
    pipelineConfig.whisperModel,
    preflight?.asrEngine.packagesReady,
    project.durationMs,
    streamFileForLocalApi,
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

      const lastImported = importedWords[importedWords.length - 1];
      const firstImported = importedWords[0];
      const totalMs = Math.max(3000, (lastImported?.endMs ?? 0) + 500);
      setProject((prev) => {
        setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), prev.words]);
        return {
          ...prev,
          words: importedWords,
          durationMs: Math.max(prev.durationMs, totalMs),
        };
      });
      setCurrentTimeMs(firstImported?.startMs ?? 0);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'خطا در خواندن فایل زیرنویس');
    }
  }, []);

  const handleAddManualText = useCallback((rawText: string) => {
    const tokens = rawText
      .replace(/\r\n/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const now = Date.now();
    let cursor = 120;
    const generated: WordToken[] = tokens.map((text, idx) => {
      const duration = Math.max(280, Math.min(620, text.length * 68));
      const startMs = cursor;
      const endMs = startMs + duration;
      cursor = endMs + 45;
      return {
        id: `manual-${now}-${idx + 1}`,
        text,
        startMs,
        endMs,
        confidence: 1,
        highlight: false,
      };
    });

    const totalMs = Math.max(4000, cursor + 400);
    setProject((prev) => {
      if (prev.words.length > 0) {
        setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), prev.words]);
      }
      return {
        ...prev,
        words: generated,
        durationMs: Math.max(prev.durationMs, totalMs),
      };
    });
    setCurrentTimeMs(generated[0] ? generated[0].startMs + 120 : 180);
    setShowEmptyDropCard(false);
    setExtractError(null);
    setHasManualEdits(false);
  }, []);

  const handleClearWords = useCallback(() => {
    setIsPlaying(false);
    setProject((prev) => {
      if (prev.words.length > 0) {
        setWordHistory((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), prev.words]);
      }
      return {
        ...prev,
        words: [],
        lastNormalizedAt: null,
      };
    });
    setCurrentTimeMs(0);
    setHasManualEdits(false);
    setLastNormReport(null);
    if (!videoUrl) {
      setShowEmptyDropCard(true);
    }
  }, [videoUrl]);

  const handleResetDemo = useCallback(() => {
    setIsPlaying(false);
    setProject(EMPTY_PROJECT);
    setWordHistory([]);
    setAudioPeaks(null);
    setVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setVideoFile(null);
    setCurrentTimeMs(0);
    setShowEmptyDropCard(true);
    setHasManualEdits(false);
    setLastNormReport(null);
    setExtractError(null);
    setRealignError(null);
  }, []);

  const handleSelectStep = (step: StudioStepId) => {
    setActiveStep(step);
    if (step === 'video' && !videoUrl && project.words.length === 0) {
      setShowEmptyDropCard(true);
    } else if (project.words.length > 0 || videoUrl) {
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
    <div className="flex min-h-screen lg:h-screen lg:overflow-hidden flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] p-3 gap-3">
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

      {/* Section 1: 52px Astryx-Clean Studio Header */}
      <TopNav
        activeStep={activeStep}
        onSelectStep={handleSelectStep}
        fileName={videoFile?.name ?? project.title}
        onPickVideo={() => filePickerRef.current?.click()}
        themePreference={themePreference}
        onChangeTheme={setThemePreference}
        pinkPalette={pinkPalette}
        onChangePinkPalette={setPinkPalette}
        customAccentHex={customAccentHex}
        onChangeCustomAccentHex={setCustomAccentHex}
        customUiPalettes={customUiPalettes}
        onAddCustomUiPalette={addCustomUiPalette}
        onDeleteCustomUiPalette={deleteCustomUiPalette}
        preflight={preflight}
        isLoadingPreflight={isLoadingPreflight}
        onRefreshPreflight={fetchPreflight}
        pipelineConfig={pipelineConfig}
        isBusy={isBusy}
        busyLabel={busyLabel}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenSetupWizard={() => setSetupWizardOpen(true)}
        onOpenDiagnostics={() => setDiagnosticsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
      />

      {/* 3-Column Studio Workspace (RTL: Right Transcript | Center Acoustic Video Stage | Left Inspector) */}
      <main className="flex flex-1 min-h-0 flex-col lg:flex-row gap-3">
        {/* Right Column (RTL): Inline Transcript QA Panel */}
        <div
          className={`min-h-0 lg:block lg:w-[288px] xl:w-[336px] lg:shrink-0 ${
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
            onAddManualText={handleAddManualText}
            onClearWords={handleClearWords}
            onOpenFilePicker={() => filePickerRef.current?.click()}
            canUndo={wordHistory.length > 0}
            onUndo={handleUndoWords}
            onRunLocalNormalize={handleRunLocalNormalize}
            onRunRealign={handleRunRealign}
            isRealigning={isRealigning}
            hasManualEdits={hasManualEdits}
            realignError={realignError}
            lastReport={lastNormReport}
          />
        </div>

        {/* Center Column: Constant-Dark Acoustic Video Stage */}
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
            onChangeStyle={handleStyleChange}
            pages={pages}
            waveformPeaks={waveformPeaks}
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
            onOpenFilePicker={() => filePickerRef.current?.click()}
          />
        </div>

        {/* Left Column (RTL): Minimal Style & Motion Inspector */}
        <div
          className={`min-h-0 lg:block lg:w-[272px] xl:w-[296px] lg:shrink-0 ${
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
            customFonts={customFonts}
            isUploadingFont={isUploadingFont}
            fontError={fontError}
            onUploadCustomFont={handleUploadCustomFont}
            onDeleteCustomFont={handleDeleteCustomFont}
          />
        </div>
      </main>

      {/* Advanced Settings Sheet */}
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

      {/* Export Sheet */}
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

      {/* Auto-Setup & 5-Gate Self-Test Wizard */}
      <SetupWizardModal
        open={setupWizardOpen}
        onClose={() => setSetupWizardOpen(false)}
        preflight={preflight}
        onRefreshPreflight={fetchPreflight}
        onOpenDiagnostics={() => setDiagnosticsOpen(true)}
      />

      {/* 12-Stage Automated Self-Audit & Health Report Modal */}
      <DiagnosticReportModal
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
      />
    </div>
  );
}
