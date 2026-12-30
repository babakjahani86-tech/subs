import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Loader2,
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

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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

  // Smooth stage progression while server render is executing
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

  // Auto-select fast FFmpeg engine if user hasn't installed Remotion locally yet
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
      let videoBase64: string | undefined;
      let videoExt = 'mp4';

      if (videoFile) {
        if (videoFile.size > 55 * 1024 * 1024) {
          throw new Error(
            'برای ویدیوهای بالای ۵۵ مگابایت، فایل را در پوشه input/ قرار داده و از حالت پوشه خودکار استفاده کنید.'
          );
        }
        videoBase64 = await fileToBase64(videoFile);
        videoExt = videoFile.name.split('.').pop()?.toLowerCase() || 'mp4';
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
          videoBase64,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="export-glass-sheet"
        className="liquid-glass-elevated w-full max-w-[440px] overflow-hidden rounded-[24px] p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 id="export-sheet-title" className="text-[16px] font-medium text-[#F5F5F7]">
              خروجی ویدیو
            </h2>
            <p className="mt-0.5 text-[12px] text-[rgba(235,235,245,0.52)]">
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
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-[rgba(235,235,245,0.65)] transition-colors hover:bg-white/[0.12] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Simple 2-Mode Engine Selector */}
        <div className="mt-5 grid grid-cols-2 rounded-full border border-white/[0.08] bg-white/[0.05] p-1 text-[12px]">
          <button
            type="button"
            aria-pressed={effectiveEngine === 'ffmpeg-libass'}
            onClick={() => onChangeRenderEngine('ffmpeg-libass')}
            className={`rounded-full py-1.5 font-medium transition-all ${
              effectiveEngine === 'ffmpeg-libass'
                ? 'liquid-pill-active text-[#F5F5F7]'
                : 'text-[rgba(235,235,245,0.55)] hover:text-[#F5F5F7]'
            }`}
          >
            سریع (FFmpeg)
          </button>
          <button
            type="button"
            aria-pressed={effectiveEngine === 'remotion-nvenc'}
            onClick={() => onChangeRenderEngine('remotion-nvenc')}
            className={`rounded-full py-1.5 font-medium transition-all ${
              effectiveEngine === 'remotion-nvenc'
                ? 'liquid-pill-active text-[#F5F5F7]'
                : 'text-[rgba(235,235,245,0.55)] hover:text-[#F5F5F7]'
            }`}
          >
            استودیویی (Remotion)
          </button>
        </div>

        {/* Progress or Result Area */}
        <div className="mt-5">
          {isRendering && (
            <div className="space-y-3 rounded-[16px] bg-white/[0.04] p-4">
              <div className="flex items-center justify-between text-[12px]">
                <span className="inline-flex items-center gap-2 text-[#F5F5F7]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0A84FF]" />
                  {PROGRESS_STAGES[stageIdx]}
                </span>
                <span dir="ltr" className="font-mono-tabular text-[11px] text-[rgba(235,235,245,0.62)]">
                  {progressPct}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#0A84FF] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {result && !isRendering && (
            <div className="rounded-[16px] border border-[#30D158]/25 bg-[#30D158]/[0.08] p-4 text-center space-y-2">
              <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#30D158]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ویدیوی نهایی آماده دانلود است
              </div>
              <p dir="ltr" className="font-mono-tabular text-[11px] text-[rgba(235,235,245,0.65)]">
                MP4 · {(result.sizeBytes / 1024).toFixed(1)} KB
              </p>
            </div>
          )}

          {renderError && !isRendering && (
            <div
              role="alert"
              className="rounded-[16px] border border-[#FF453A]/30 bg-[#FF453A]/10 px-4 py-3 text-[12px] leading-relaxed text-[#FF6961]"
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
              className="liquid-accent-btn inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-[13px] font-medium text-white transition-all active:scale-[0.98] disabled:opacity-50"
            >
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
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
              className="liquid-accent-btn inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-[13px] font-medium text-white transition-all active:scale-[0.98] disabled:opacity-50"
            >
              <Film className="h-4 w-4" aria-hidden="true" />
              {isRendering ? 'در حال رندر ویدیو...' : 'شروع رندر MP4'}
            </button>
          )}

          {result && (
            <button
              type="button"
              onClick={handleStartRender}
              className="inline-flex h-9 w-full items-center justify-center rounded-full bg-white/[0.06] text-[12px] text-[rgba(235,235,245,0.75)] transition-colors hover:bg-white/[0.11] hover:text-white"
            >
              رندر مجدد با تغییرات جدید
            </button>
          )}
        </div>

        {/* Quiet 1-Click Subtitle Downloads */}
        <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] pt-4 text-[11px] text-[rgba(235,235,245,0.52)]">
          <span>فایل زیرنویس:</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => downloadTextFile(`${safeSlug}.srt`, srtText, 'text/plain;charset=utf-8')}
              className="transition-colors hover:text-[#F5F5F7]"
            >
              SRT
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(`${safeSlug}.captions.json`, remotionJson, 'application/json;charset=utf-8')
              }
              className="transition-colors hover:text-[#F5F5F7]"
            >
              JSON
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => downloadTextFile(`${safeSlug}.ass`, assText, 'text/plain;charset=utf-8')}
              className="transition-colors hover:text-[#F5F5F7]"
            >
              ASS
            </button>
          </div>
        </div>

        {/* Optional Collapsible Technical Details (Hidden by default) */}
        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={() => setShowTechDetails((s) => !s)}
            className="inline-flex items-center gap-1 text-[11px] text-[rgba(235,235,245,0.38)] transition-colors hover:text-[rgba(235,235,245,0.72)]"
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
              className="font-mono-tabular mt-2.5 rounded-xl bg-black/40 p-3 text-left text-[10px] leading-relaxed text-[rgba(235,235,245,0.58)] space-y-1"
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
              {renderError && <div className="text-[#FF6961]">error: {renderError}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
