import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  X,
} from 'lucide-react';
import type {
  AspectRatioId,
  CaptionPage,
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
import { apiFetch } from '../utils/apiClient';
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

const PROGRESS_STAGES = [
  'در حال آماده‌سازی صدا و زیرنویس...',
  'تنظیم دقیق زمان‌بندی کلمات...',
  'در حال رندر فریم‌های ویدیو...',
  'انکود نهایی فایل MP4...',
];

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  const remotionJson = useMemo(() => exportRemotionJSON(words), [words]);
  const srtText = useMemo(() => exportSRT(pages), [pages]);
  const assText = useMemo(() => {
    const res =
      aspectRatio === '9:16'
        ? { width: 720, height: 1280 }
        : aspectRatio === '1:1'
        ? { width: 720, height: 720 }
        : { width: 1280, height: 720 };
    return exportASS(pages, style, res);
  }, [aspectRatio, pages, style]);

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

  if (!open) return null;

  const safeSlug =
    title.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-').slice(0, 32) || 'kinetic-subtitles';

  const effectiveEngine: 'ffmpeg-libass' | 'remotion-nvenc' =
    pipelineConfig.renderEngine === 'remotion-nvenc' && !preflight?.motionStudio.remotionInstalled
      ? 'ffmpeg-libass'
      : pipelineConfig.renderEngine;

  const handleStartRender = async () => {
    setIsRendering(true);
    onRenderStateChange?.(true);
    setRenderError(null);
    setResult(null);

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
          remotionCaptionsJson: remotionJson,
          styleConfig: style,
          aspectRatio,
          durationMs,
          fps: style.fps,
          uploadId,
          videoExt,
          concurrency: pipelineConfig.remotionConcurrency,
        }),
      });

      const data = (await res.json()) as ServerRenderResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید فایل ویدیو');
      }

      setProgressPct(100);
      setResult(data);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'خطا در رندر ویدیو');
      setShowTechDetails(true);
    } finally {
      setIsRendering(false);
      onRenderStateChange?.(false);
    }
  };

  const handleDownloadMp4 = async () => {
    if (!result) return;
    setIsDownloading(true);
    try {
      const res = await apiFetch(result.downloadUrl);
      if (!res.ok) {
        throw new Error('خطا در دانلود فایل خروجی از سرور محلی');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeSlug}.mp4`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'خطا در دانلود فایل ویدیو');
    } finally {
      setIsDownloading(false);
    }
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
        className="sonic-surface sonic-animate-in w-full max-w-[440px] overflow-hidden rounded-[var(--radius-panel)] p-6 shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 id="export-sheet-title" className="text-[16px] font-semibold text-[var(--text-primary)]">
              خروجی ویدیو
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

        {/* 2-Mode Engine Selector */}
        <div className="mt-5 grid grid-cols-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[12px]">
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

        {/* Progress or Result Area */}
        <div className="mt-5">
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
            <div className="space-y-2 rounded-[var(--radius-card)] border border-[var(--status-ok-border)] bg-[var(--status-ok-soft)] p-4 text-center">
              <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--status-ok)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ویدیوی نهایی آماده دانلود است
              </div>
              <p dir="ltr" className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                MP4 · {(result.sizeBytes / 1024).toFixed(1)} KB
              </p>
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

        {/* Primary Action Button */}
        <div className="mt-5 flex flex-col gap-2.5">
          {result ? (
            <button
              type="button"
              disabled={isDownloading}
              onClick={handleDownloadMp4}
              data-testid="download-mp4-btn"
              className="sonic-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] text-[13px] font-medium disabled:opacity-55"
            >
              {isDownloading ? (
                <SonicPulseLoader size="sm" tone="on-accent" label="در حال دانلود" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              {isDownloading ? 'در حال آماده‌سازی فایل...' : 'دانلود فایل ویدیو (MP4)'}
            </button>
          ) : (
            <button
              type="button"
              disabled={isRendering}
              onClick={handleStartRender}
              className="sonic-btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] text-[13px] font-medium disabled:opacity-55"
            >
              {isRendering ? (
                <SonicPulseLoader size="sm" tone="on-accent" label="در حال رندر" />
              ) : (
                <Film className="h-4 w-4" aria-hidden="true" />
              )}
              {isRendering ? 'در حال رندر ویدیو...' : 'شروع رندر MP4'}
            </button>
          )}

          {result && (
            <button
              type="button"
              onClick={handleStartRender}
              className="inline-flex h-9 w-full items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              رندر مجدد با تغییرات جدید
            </button>
          )}
        </div>

        {/* Quiet 1-Click Subtitle Downloads */}
        <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-secondary)]">
          <span>فایل زیرنویس:</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={words.length === 0}
              onClick={() => downloadTextFile(`${safeSlug}.srt`, srtText, 'text/plain;charset=utf-8')}
              className="font-mono-tabular font-medium hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              SRT
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              disabled={words.length === 0}
              onClick={() =>
                downloadTextFile(`${safeSlug}.captions.json`, remotionJson, 'application/json;charset=utf-8')
              }
              className="font-mono-tabular font-medium hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              JSON
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              disabled={words.length === 0}
              onClick={() => downloadTextFile(`${safeSlug}.ass`, assText, 'text/plain;charset=utf-8')}
              className="font-mono-tabular font-medium hover:text-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              ASS
            </button>
          </div>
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
              className="font-mono-tabular mt-2.5 space-y-1 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-left text-[10px] leading-relaxed text-[var(--text-secondary)]"
            >
              <div>engine: {effectiveEngine}</div>
              <div>
                encoder:{' '}
                {result?.encoderUsed ??
                  (preflight?.gpu.available && preflight?.ffmpeg.hasNvenc
                    ? 'h264_nvenc'
                    : 'libx264')}
              </div>
              {result?.outputFilePath && <div>output: {result.outputFilePath}</div>}
              {renderError && <div className="text-[var(--status-err)]">error: {renderError}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
