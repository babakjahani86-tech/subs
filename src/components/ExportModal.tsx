import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Film,
  Folder,
  FolderOpen,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type {
  AspectRatioId,
  CaptionPage,
  ExportDestinationInfo,
  LocalPreflightStatus,
  MotionStyleConfig,
  PipelineConfig,
  ServerRenderResult,
  WordToken,
} from '../types/subtitle';
import {
  exportASS,
  exportRemotionJSON,
  exportSRT,
} from '../utils/captionChunker';
import {
  buildDefaultExportFilename,
  buildExportPreviewPath,
  loadExportDestinationPreferences,
  sanitizeExportFilename,
  sanitizeSubfolderPath,
  saveExportDestinationPreferences,
  type ExportConflictPolicy,
} from '../utils/exportPath';
import { apiFetch, isDesktopApp } from '../utils/apiClient';
import { SonicPulseLoader } from './SonicPulseLoader';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  aspectRatio: AspectRatioId;
  durationMs: number;
  words: WordToken[];
  pages: CaptionPage[];
  style: MotionStyleConfig;
  videoFile: File | null;
  preflight: LocalPreflightStatus | null;
  pipelineConfig: PipelineConfig;
  onChangeRenderEngine: (engine: PipelineConfig['renderEngine']) => void;
  onRenderStateChange?: (rendering: boolean) => void;
}

interface BrowserDirectoryHandleLike {
  name: string;
  getDirectoryHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<BrowserDirectoryHandleLike>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

interface WindowWithFsPickers extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<BrowserDirectoryHandleLike>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

const PROGRESS_STAGES = [
  'در حال آماده‌سازی صدا و زیرنویس...',
  'تنظیم دقیق زمان‌بندی کلمات...',
  'در حال رندر فریم‌های ویدیو...',
  'انکود و ذخیره نهایی فایل MP4...',
];

const QUICK_SUBFOLDERS = ['Reels', 'Shorts', 'YouTube'];

function downloadBlobFile(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function writeToBrowserFolder(
  rootHandle: BrowserDirectoryHandleLike,
  subfolder: string,
  fileName: string,
  data: Blob | string
): Promise<void> {
  let targetDir = rootHandle;
  const cleanSub = sanitizeSubfolderPath(subfolder);
  if (cleanSub) {
    for (const seg of cleanSub.split('/')) {
      targetDir = await targetDir.getDirectoryHandle(seg, { create: true });
    }
  }
  const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  title,
  aspectRatio,
  durationMs,
  words,
  pages,
  style,
  videoFile,
  preflight,
  pipelineConfig,
  onChangeRenderEngine,
  onRenderStateChange,
}) => {
  const [isRendering, setIsRendering] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [result, setResult] = useState<ServerRenderResult | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);

  // Principled save destination & filename state
  const [destInfo, setDestInfo] = useState<ExportDestinationInfo | null>(null);
  const [filenameInput, setFilenameInput] = useState('');
  const [customDir, setCustomDir] = useState('');
  const [subfolderInput, setSubfolderInput] = useState('');
  const [conflictPolicy, setConflictPolicy] = useState<ExportConflictPolicy>('rename');
  const [includeSubtitles, setIncludeSubtitles] = useState(false);
  const [browserDirHandle, setBrowserDirHandle] = useState<BrowserDirectoryHandleLike | null>(null);
  const [browserSavedNotice, setBrowserSavedNotice] = useState<string | null>(null);
  const [subtitleNotice, setSubtitleNotice] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);

  const desktopMode = isDesktopApp() || Boolean(destInfo?.isDesktop);

  const remotionJson = useMemo(() => exportRemotionJSON(words), [words]);
  const srtText = useMemo(() => exportSRT(pages), [pages]);
  const assText = useMemo(() => {
    const res =
      aspectRatio === '9:16'
        ? { width: 1080, height: 1920 }
        : aspectRatio === '1:1'
        ? { width: 1080, height: 1080 }
        : { width: 1920, height: 1080 };
    return exportASS(pages, style, res);
  }, [aspectRatio, pages, style]);

  // Load saved destination preferences & fetch real server output directory when modal opens
  useEffect(() => {
    if (!open) return;
    const savedPrefs = loadExportDestinationPreferences();
    setCustomDir(savedPrefs.customDir);
    setSubfolderInput(savedPrefs.subfolder);
    setConflictPolicy(savedPrefs.conflictPolicy);
    setIncludeSubtitles(savedPrefs.includeSubtitles);
    setFilenameInput((prev) =>
      prev.trim() ? prev : buildDefaultExportFilename(title, videoFile?.name)
    );
    setRenderError(null);
    setSubtitleNotice(null);
    setBrowserSavedNotice(null);

    let cancelled = false;
    apiFetch('/api/local/export-destination')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ExportDestinationInfo | null) => {
        if (!cancelled && data) {
          setDestInfo(data);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [open, title, videoFile?.name]);

  // Persist destination preferences whenever user adjusts folder / policy / sidecar option
  useEffect(() => {
    if (!open) return;
    saveExportDestinationPreferences({
      customDir,
      subfolder: subfolderInput,
      conflictPolicy,
      includeSubtitles,
    });
  }, [open, customDir, subfolderInput, conflictPolicy, includeSubtitles]);

  useEffect(() => {
    if (!isRendering) return;
    setStageIdx(0);
    setProgressPct(14);
    const timer = window.setInterval(() => {
      setProgressPct((prev) => (prev < 88 ? prev + 11 : prev));
      setStageIdx((prev) => (prev < PROGRESS_STAGES.length - 1 ? prev + 1 : prev));
    }, 850);
    return () => window.clearInterval(timer);
  }, [isRendering]);

  const sanitizedName = useMemo(
    () => sanitizeExportFilename(filenameInput, buildDefaultExportFilename(title, videoFile?.name)),
    [filenameInput, title, videoFile?.name]
  );

  const sanitizedSubfolder = useMemo(
    () => sanitizeSubfolderPath(subfolderInput),
    [subfolderInput]
  );

  const activeBaseDirLabel = useMemo(() => {
    if (desktopMode && customDir.trim()) return customDir.trim();
    if (!desktopMode && browserDirHandle) return `[پوشه محلی] ${browserDirHandle.name}`;
    return destInfo?.defaultOutputRoot || 'output';
  }, [desktopMode, customDir, browserDirHandle, destInfo?.defaultOutputRoot]);

  const fullPathPreview = useMemo(
    () =>
      buildExportPreviewPath({
        baseDir: activeBaseDirLabel,
        subfolder: sanitizedSubfolder,
        filename: sanitizedName,
        extension: 'mp4',
      }),
    [activeBaseDirLabel, sanitizedSubfolder, sanitizedName]
  );

  const subfolderChips = useMemo(() => {
    const existing = destInfo?.existingSubfolders ?? [];
    const merged = [...existing, ...QUICK_SUBFOLDERS];
    return Array.from(new Set(merged)).slice(0, 6);
  }, [destInfo?.existingSubfolders]);

  if (!open) return null;

  const effectiveEngine: 'ffmpeg-libass' | 'remotion-nvenc' =
    pipelineConfig.renderEngine === 'remotion-nvenc' && !preflight?.motionStudio.remotionInstalled
      ? 'ffmpeg-libass'
      : pipelineConfig.renderEngine;

  const handlePickFolder = async () => {
    setRenderError(null);
    if (window.kineticDesktop?.selectOutputDirectory) {
      const picked = await window.kineticDesktop.selectOutputDirectory(
        customDir || destInfo?.defaultOutputRoot || ''
      );
      if (!picked.canceled && picked.path) {
        setCustomDir(picked.path);
      }
      return;
    }

    const winFs = window as WindowWithFsPickers;
    if (typeof winFs.showDirectoryPicker === 'function') {
      try {
        const handle = await winFs.showDirectoryPicker({
          id: 'kinetic-studio-output',
          mode: 'readwrite',
        });
        setBrowserDirHandle(handle);
        setBrowserSavedNotice(`پوشه محلی «${handle.name}» برای ذخیره مستقیم متصل شد.`);
      } catch (err) {
        if ((err as DOMException)?.name !== 'AbortError') {
          setRenderError('امکان انتخاب پوشه در این مرورگر فراهم نشد؛ فایل در پوشه output ذخیره می‌شود.');
        }
      }
      return;
    }

    // Fallback hint when running inside restricted iframe / Firefox without Directory Picker
    setBrowserSavedNotice(
      'در این مرورگر می‌توانید نام زیرپوشه را پایین وارد کنید تا فایل مستقیم در پوشه output ذخیره شود.'
    );
  };

  const handleResetFolder = () => {
    setCustomDir('');
    setBrowserDirHandle(null);
    setSubfolderInput('');
    setBrowserSavedNotice(null);
  };

  const handleStartRender = async () => {
    setIsRendering(true);
    onRenderStateChange?.(true);
    setRenderError(null);
    setResult(null);
    setBrowserSavedNotice(null);

    try {
      let uploadId: string | undefined;
      let videoExt = 'mp4';

      if (videoFile) {
        videoExt = videoFile.name.split('.').pop()?.toLowerCase() || 'mp4';
        const uploadRes = await apiFetch('/api/local/upload-stream', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Media-Ext': videoExt,
          },
          body: videoFile,
        });
        const uploadData = (await uploadRes.json()) as { uploadId?: string; error?: string };
        if (!uploadRes.ok || !uploadData.uploadId) {
          throw new Error(uploadData.error || 'خطا در انتقال استریم فایل ویدیو به سرور محلی');
        }
        uploadId = uploadData.uploadId;
      }

      const res = await apiFetch('/api/local/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine: effectiveEngine,
          assContent: assText,
          srtContent: srtText,
          remotionCaptionsJson: remotionJson,
          styleConfig: style,
          aspectRatio,
          durationMs,
          fps: style.fps,
          uploadId,
          videoExt,
          concurrency: pipelineConfig.remotionConcurrency,
          outputFilename: sanitizedName,
          outputDir: desktopMode && customDir.trim() ? customDir.trim() : undefined,
          outputSubfolder: sanitizedSubfolder || undefined,
          conflictPolicy,
          includeSubtitles,
        }),
      });

      const data = (await res.json()) as ServerRenderResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید فایل ویدیو');
      }

      setProgressPct(100);
      setResult(data);

      // Refresh existing subfolders list after successful render
      apiFetch('/api/local/export-destination')
        .then((r) => (r.ok ? r.json() : null))
        .then((info: ExportDestinationInfo | null) => {
          if (info) setDestInfo(info);
        })
        .catch(() => undefined);

      // If user connected a browser local folder via File System Access API, mirror directly into it
      if (!desktopMode && browserDirHandle) {
        try {
          const dlRes = await apiFetch(data.downloadUrl);
          if (dlRes.ok) {
            const mp4Blob = await dlRes.blob();
            await writeToBrowserFolder(
              browserDirHandle,
              sanitizedSubfolder,
              data.savedFileName,
              mp4Blob
            );
            if (includeSubtitles && words.length > 0) {
              const base = data.savedFileName.replace(/\.mp4$/i, '');
              await writeToBrowserFolder(browserDirHandle, sanitizedSubfolder, `${base}.srt`, srtText);
              await writeToBrowserFolder(browserDirHandle, sanitizedSubfolder, `${base}.ass`, assText);
              await writeToBrowserFolder(
                browserDirHandle,
                sanitizedSubfolder,
                `${base}.captions.json`,
                remotionJson
              );
            }
            setBrowserSavedNotice(
              `نسخه نهایی مستقیم در پوشه محلی «${browserDirHandle.name}» نیز ذخیره شد.`
            );
          }
        } catch {
          setBrowserSavedNotice('فایل روی سرور ذخیره شد؛ برای ذخیره دستی روی دکمه دانلود کلیک کنید.');
        }
      }
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'خطا در رندر ویدیو');
      setShowTechDetails(true);
    } finally {
      setIsRendering(false);
      onRenderStateChange?.(false);
    }
  };

  const handleDownloadOrSaveAsMp4 = async () => {
    if (!result) return;
    setIsDownloading(true);
    try {
      const res = await apiFetch(result.downloadUrl);
      if (!res.ok) {
        throw new Error('خطا در دریافت فایل خروجی از سرور محلی');
      }
      const blob = await res.blob();
      const targetName = result.savedFileName || `${sanitizedName}.mp4`;

      const winFs = window as WindowWithFsPickers;
      if (!desktopMode && typeof winFs.showSaveFilePicker === 'function') {
        try {
          const handle = await winFs.showSaveFilePicker({
            suggestedName: targetName,
            types: [{ description: 'MP4 Video', accept: { 'video/mp4': ['.mp4'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          setBrowserSavedNotice(`فایل با نام «${targetName}» در مسیر انتخابی ذخیره شد.`);
          return;
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') return;
        }
      }

      downloadBlobFile(targetName, blob);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'خطا در ذخیره فایل ویدیو');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSaveSubtitle = async (format: 'srt' | 'ass' | 'captions.json') => {
    if (words.length === 0) return;
    const content = format === 'srt' ? srtText : format === 'ass' ? assText : remotionJson;
    const mime =
      format === 'captions.json'
        ? 'application/json;charset=utf-8'
        : 'text/plain;charset=utf-8';
    const fileName = `${sanitizedName}.${format}`;

    try {
      // 1. Save cleanly into the server/desktop chosen output folder
      const saveRes = await apiFetch('/api/local/save-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: sanitizedName,
          format,
          content,
          outputDir: desktopMode && customDir.trim() ? customDir.trim() : undefined,
          outputSubfolder: sanitizedSubfolder || undefined,
          conflictPolicy,
        }),
      });
      const saved = (await saveRes.json()) as {
        ok?: boolean;
        fileName?: string;
        savedFolder?: string;
        error?: string;
      };
      if (saveRes.ok && saved.ok) {
        setSubtitleNotice(`فایل ${saved.fileName || fileName} در پوشه خروجی ذخیره شد.`);
      }

      // 2. Also write to browser-selected local folder OR download copy in browser mode
      if (!desktopMode) {
        if (browserDirHandle) {
          await writeToBrowserFolder(browserDirHandle, sanitizedSubfolder, fileName, content);
        } else {
          downloadBlobFile(fileName, new Blob([content], { type: mime }));
        }
      }
    } catch {
      downloadBlobFile(fileName, new Blob([content], { type: mime }));
    }
  };

  const handleCopySavedPath = async () => {
    const target = result?.outputFilePath || fullPathPreview;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Ignore clipboard permission errors in headless mode
    }
  };

  const handleRevealInFolder = async () => {
    if (!result?.outputFilePath || !window.kineticDesktop?.revealInFolder) return;
    await window.kineticDesktop.revealInFolder(result.outputFilePath);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-sheet-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-scrim)] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="export-glass-sheet"
        className="sonic-surface sonic-animate-in flex max-h-[90vh] w-full max-w-[500px] flex-col overflow-hidden rounded-[var(--radius-panel)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2 id="export-sheet-title" className="text-[16px] font-semibold text-[var(--text-primary)]">
              خروجی و ذخیره فایل
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              <span dir="ltr" className="font-mono-tabular">
                {aspectRatio}
              </span>{' '}
              ·{' '}
              <span className="tabular-nums-fa">
                {Math.round(durationMs / 1000)} ثانیه
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره خروجی"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-6 py-5">
          {/* 2-Mode Engine Selector */}
          <div className="grid grid-cols-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[12px]">
            <button
              type="button"
              aria-pressed={effectiveEngine === 'ffmpeg-libass'}
              onClick={() => onChangeRenderEngine('ffmpeg-libass')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                effectiveEngine === 'ffmpeg-libass'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              سریع (FFmpeg)
            </button>
            <button
              type="button"
              aria-pressed={effectiveEngine === 'remotion-nvenc'}
              onClick={() => onChangeRenderEngine('remotion-nvenc')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                effectiveEngine === 'remotion-nvenc'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              استودیویی (Remotion)
            </button>
          </div>

          {/* Save Destination & Filename Section */}
          <div className="mt-4 space-y-3.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
            {/* Filename Field */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="export-filename-input"
                  className="text-[12px] font-medium text-[var(--text-primary)]"
                >
                  نام فایل خروجی
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setFilenameInput(buildDefaultExportFilename(title, videoFile?.name))
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>نام پیش‌فرض</span>
                </button>
              </div>
              <div className="flex items-center overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] focus-within:border-[var(--accent-primary)]">
                <input
                  id="export-filename-input"
                  data-testid="export-filename-input"
                  type="text"
                  value={filenameInput}
                  onChange={(e) => setFilenameInput(e.target.value)}
                  placeholder="نام دلخواه ویدیو (فارسی یا انگلیسی)..."
                  maxLength={80}
                  className="h-9 flex-1 bg-transparent px-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <span
                  dir="ltr"
                  className="font-mono-tabular border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  .mp4
                </span>
              </div>
            </div>

            {/* Folder & Subfolder Picker */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[12px] font-medium text-[var(--text-primary)]">
                  پوشه و مسیر ذخیره
                </span>
                {(customDir || browserDirHandle || subfolderInput) && (
                  <button
                    type="button"
                    onClick={handleResetFolder}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-primary)]"
                  >
                    بازگشت به پوشه پیش‌فرض
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div
                  dir="ltr"
                  title={activeBaseDirLabel}
                  className="font-mono-tabular flex h-9 min-w-0 flex-1 items-center gap-2 truncate rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-[11px] text-[var(--text-secondary)]"
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span className="truncate">{activeBaseDirLabel}</span>
                </div>
                <button
                  type="button"
                  data-testid="export-folder-picker-btn"
                  onClick={handlePickFolder}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-accent)] bg-[var(--accent-soft)] px-3 text-[12px] font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>انتخاب پوشه</span>
                </button>
              </div>

              {/* Subfolder Input + Quick Folder Chips */}
              <div className="mt-2.5">
                <label
                  htmlFor="export-subfolder-input"
                  className="mb-1 block text-[11px] text-[var(--text-secondary)]"
                >
                  زیرپوشه دسته‌بندی (اختیاری)
                </label>
                <input
                  id="export-subfolder-input"
                  data-testid="export-subfolder-input"
                  type="text"
                  value={subfolderInput}
                  onChange={(e) => setSubfolderInput(e.target.value)}
                  placeholder="مثلاً Reels یا کمپین-بهار (خالی = ریشه پوشه)"
                  maxLength={96}
                  className="h-8.5 w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSubfolderInput('')}
                    className={`rounded-[var(--radius-control)] border px-2 py-0.5 text-[11px] transition-colors ${
                      !sanitizedSubfolder
                        ? 'border-[var(--border-accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    ریشه پوشه
                  </button>
                  {subfolderChips.map((chip) => {
                    const active = sanitizedSubfolder === chip;
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setSubfolderInput(chip)}
                        className={`rounded-[var(--radius-control)] border px-2 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'border-[var(--border-accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Conflict Policy & Sidecar Subtitles */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="text-[var(--text-secondary)]">در صورت وجود فایل همنام:</span>
                <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
                  <button
                    type="button"
                    data-testid="conflict-rename-btn"
                    aria-pressed={conflictPolicy === 'rename'}
                    onClick={() => setConflictPolicy('rename')}
                    className={`rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-medium ${
                      conflictPolicy === 'rename'
                        ? 'sonic-segment-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    شماره‌گذاری خودکار
                  </button>
                  <button
                    type="button"
                    data-testid="conflict-overwrite-btn"
                    aria-pressed={conflictPolicy === 'overwrite'}
                    onClick={() => setConflictPolicy('overwrite')}
                    className={`rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-medium ${
                      conflictPolicy === 'overwrite'
                        ? 'sonic-segment-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    جایگزینی
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2 text-[11.5px] text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>ذخیره هم‌زمان زیرنویس‌ها (SRT · ASS · JSON) کنار ویدیو</span>
                </span>
                <input
                  type="checkbox"
                  data-testid="export-include-subtitles-toggle"
                  checked={includeSubtitles}
                  onChange={(e) => setIncludeSubtitles(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
              </label>
            </div>

            {/* Live Destination Path Preview */}
            <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-code)] px-3 py-2">
              <div className="mb-0.5 flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                <span>مسیر نهایی ذخیره فایل</span>
                <span className="text-[var(--accent-primary)]">آماده ثبت</span>
              </div>
              <div
                dir="ltr"
                data-testid="export-path-preview"
                className="break-all text-left text-[11.5px] font-medium tracking-normal text-[var(--text-primary)]"
              >
                {fullPathPreview}
              </div>
            </div>
          </div>

          {/* Progress or Result Area */}
          <div className="mt-4">
            {isRendering && (
              <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                    <SonicPulseLoader size="sm" tone="peak" label="در حال رندر" />
                    {PROGRESS_STAGES[stageIdx]}
                  </span>
                  <span dir="ltr" className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                    {progressPct}%
                  </span>
                </div>
                <div
                  dir="ltr"
                  className="h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-hover)]"
                >
                  <div
                    className="h-full w-full origin-left rounded-[var(--radius-pill)] bg-[var(--accent-primary)] transition-transform duration-[var(--motion-normal)] ease-[var(--ease-snappy)]"
                    style={{ transform: `scaleX(${Math.max(0.05, progressPct / 100)})` }}
                  />
                </div>
              </div>
            )}

            {result && !isRendering && (
              <div
                data-testid="export-saved-card"
                className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--status-ok-border)] bg-[var(--status-ok-soft)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--status-ok)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>فایل ویدیو با موفقیت ذخیره شد</span>
                  </div>
                  <span dir="ltr" className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                    {(result.sizeBytes / 1024).toFixed(1)} KB
                  </span>
                </div>

                <div
                  dir="ltr"
                  data-testid="export-saved-path"
                  className="break-all rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)]"
                >
                  {result.outputFilePath}
                </div>

                {result.renamedFromCollision && (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    به‌دلیل وجود فایل همنام قبلی، نسخه جدید با نام «<bdi>{result.savedFileName}</bdi>» ثبت شد.
                  </p>
                )}

                {result.savedSubtitles && result.savedSubtitles.length > 0 && (
                  <div className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                    <span>فایل‌های زیرنویس همراه نیز در همین پوشه ذخیره شدند:</span>
                    <div className="flex flex-wrap gap-1.5" dir="ltr">
                      {result.savedSubtitles.map((subName) => (
                        <span
                          key={subName}
                          className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                        >
                          <bdi>{subName}</bdi>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleCopySavedPath}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    {copiedPath ? (
                      <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedPath ? 'مسیر کپی شد' : 'کپی مسیر کامل'}</span>
                  </button>

                  {window.kineticDesktop?.revealInFolder && (
                    <button
                      type="button"
                      onClick={handleRevealInFolder}
                      className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>نمایش در پوشه ویندوز</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {browserSavedNotice && !isRendering && (
              <div className="mt-2.5 rounded-[var(--radius-control)] border border-[var(--border-accent)] bg-[var(--accent-soft)] px-3 py-2 text-[11.5px] text-[var(--accent-primary)]">
                {browserSavedNotice}
              </div>
            )}

            {renderError && !isRendering && (
              <div
                role="alert"
                className="rounded-[var(--radius-card)] border border-[var(--status-err-border)] bg-[var(--status-err-soft)] px-4 py-3 text-[12px] leading-relaxed text-[var(--status-err)]"
              >
                {renderError}
              </div>
            )}
          </div>

          {/* Direct Subtitle Save / Download Row */}
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
            <div className="flex items-center justify-between text-[11.5px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ذخیره مستقیم زیرنویس در همین مسیر:</span>
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={words.length === 0}
                  onClick={() => handleSaveSubtitle('srt')}
                  className="font-mono-tabular font-medium hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  SRT
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  disabled={words.length === 0}
                  onClick={() => handleSaveSubtitle('captions.json')}
                  className="font-mono-tabular font-medium hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  JSON
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  disabled={words.length === 0}
                  onClick={() => handleSaveSubtitle('ass')}
                  className="font-mono-tabular font-medium hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ASS
                </button>
              </div>
            </div>
            {subtitleNotice && (
              <p className="mt-1.5 text-[11px] text-[var(--status-ok)]">{subtitleNotice}</p>
            )}
          </div>

          {/* Optional Collapsible Technical Details */}
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => setShowTechDetails((s) => !s)}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <span>جزئیات فنی</span>
              {showTechDetails ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>

            {showTechDetails && (
              <div
                dir="ltr"
                className="mt-2 space-y-1 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-left text-[10.5px] leading-relaxed text-[var(--text-secondary)]"
              >
                <div>engine: {effectiveEngine}</div>
                <div>
                  encoder:{' '}
                  {result?.encoderUsed ??
                    (preflight?.gpu.available && preflight?.ffmpeg.hasNvenc
                      ? 'h264_nvenc'
                      : 'libx264')}
                </div>
                <div className="break-all">destination: {result?.outputFilePath || fullPathPreview}</div>
                {renderError && <div className="text-[var(--status-err)]">error: {renderError}</div>}
              </div>
            )}
          </div>
        </div>

        {/* Pinned Footer Primary Action Bar */}
        <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-6 py-4">
          {result ? (
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadOrSaveAsMp4}
              data-testid="download-mp4-btn"
              className="sonic-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] px-4 text-[13px] font-medium disabled:opacity-55"
            >
              {isDownloading ? (
                <SonicPulseLoader size="sm" tone="on-accent" label="در حال آماده‌سازی" />
              ) : (
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {isDownloading
                  ? 'در حال آماده‌سازی فایل...'
                  : `ذخیره / دانلود نسخه محلی (${result.savedFileName})`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isRendering}
              onClick={handleStartRender}
              data-testid="start-render-mp4-btn"
              className="sonic-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] text-[13px] font-medium disabled:opacity-55"
            >
              {isRendering ? (
                <SonicPulseLoader size="sm" tone="on-accent" label="در حال رندر" />
              ) : (
                <Film className="h-4 w-4" aria-hidden="true" />
              )}
              {isRendering ? 'در حال رندر و ذخیره ویدیو...' : 'رندر و ذخیره فایل MP4'}
            </button>
          )}

          {result && (
            <button
              type="button"
              onClick={handleStartRender}
              className="inline-flex h-9 w-full items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              رندر مجدد با نام یا مسیر جدید
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
