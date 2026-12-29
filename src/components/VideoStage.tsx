import React, { useEffect, useRef } from 'react';
import {
  FileUp,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AspectRatioId, CaptionPage, MotionStyleConfig } from '../types/subtitle';
import { getCanvasDimensions, renderCompositeFrame } from '../utils/canvasRenderer';
import { formatTimecode } from '../utils/captionChunker';

interface VideoStageProps {
  aspectRatio: AspectRatioId;
  onChangeAspectRatio: (ratio: AspectRatioId) => void;
  style: MotionStyleConfig;
  onToggleSafeZones: () => void;
  pages: CaptionPage[];
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (ms: number) => void;
  videoUrl: string | null;
  videoFileName: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onUploadMedia: (file: File) => void;
  onExtractSubtitles: () => void;
  isExtracting: boolean;
  extractError: string | null;
  onImportCaptionsFile: (file: File) => void;
}

const ASPECT_OPTIONS: Array<{ id: AspectRatioId; label: string }> = [
  { id: '9:16', label: '9:16 ریلز' },
  { id: '1:1', label: '1:1 مربعی' },
  { id: '16:9', label: '16:9 افقی' },
];

export const VideoStage: React.FC<VideoStageProps> = ({
  aspectRatio,
  onChangeAspectRatio,
  style,
  onToggleSafeZones,
  pages,
  currentTimeMs,
  durationMs,
  isPlaying,
  onTogglePlay,
  onSeek,
  videoUrl,
  videoFileName,
  videoRef,
  onUploadMedia,
  onExtractSubtitles,
  isExtracting,
  extractError,
  onImportCaptionsFile,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);

  const dims = getCanvasDimensions(aspectRatio);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderCompositeFrame({
      ctx,
      width: dims.width,
      height: dims.height,
      aspectRatio,
      videoEl: videoRef.current,
      hasVideo: Boolean(videoUrl),
      currentTimeMs,
      pages,
      style,
      includeSafeZones: true,
    });
  }, [aspectRatio, currentTimeMs, dims.height, dims.width, pages, style, videoRef, videoUrl]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (dropped.name.endsWith('.srt') || dropped.name.endsWith('.json')) {
      onImportCaptionsFile(dropped);
    } else if (dropped.type.startsWith('video/') || dropped.type.startsWith('audio/')) {
      onUploadMedia(dropped);
    }
  };

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
  );

  return (
    <section
      aria-label="پیشنمایش ویدیو و زیرنویس کینتیک"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="flex flex-col border-b lg:border-b-0 lg:border-x border-slate-800/90 bg-[#0D1119]"
    >
      {/* Stage toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-3 py-2.5">
        <div
          role="group"
          aria-label="نسبت تصویر ویدیو"
          className="inline-flex items-center rounded-lg border border-slate-800 bg-[#131924] p-0.5"
        >
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeAspectRatio(opt.id)}
              aria-pressed={aspectRatio === opt.id}
              className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                aspectRatio === opt.id
                  ? 'bg-slate-700/90 text-slate-50'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSafeZones}
            aria-pressed={style.showSafeZones}
            className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
              style.showSafeZones
                ? 'border-amber-400/50 bg-amber-400/10 text-amber-300'
                : 'border-slate-800 bg-[#131924] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            حاشیه امن
          </button>

          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-700/90 bg-[#151C29] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            ویدیو
          </button>

          <button
            type="button"
            onClick={() => captionInputRef.current?.click()}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-slate-800 bg-[#131924] px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-slate-100"
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            SRT/JSON
          </button>

          <input
            ref={mediaInputRef}
            type="file"
            accept="video/*,audio/*"
            aria-label="انتخاب فایل ویدیو یا صدا"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadMedia(f);
              e.target.value = '';
            }}
          />
          <input
            ref={captionInputRef}
            type="file"
            accept=".srt,.json"
            aria-label="ایمپورت فایل زیرنویس SRT یا JSON"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportCaptionsFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Hidden source video element used as live frame source for canvas compositing */}
      <video
        ref={videoRef}
        src={videoUrl ?? undefined}
        playsInline
        preload="auto"
        className="hidden"
      />

      {/* Main Canvas Preview Viewport */}
      <div className="relative flex flex-1 flex-col items-center justify-center p-4 sm:p-5 min-h-[380px]">
        <div
          className="relative flex items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-[#07090E] shadow-2xl"
          style={{
            aspectRatio:
              aspectRatio === '9:16' ? '9 / 16' : aspectRatio === '1:1' ? '1 / 1' : '16 / 9',
            maxHeight: aspectRatio === '9:16' ? '455px' : '400px',
            maxWidth: '100%',
            width: aspectRatio === '16:9' ? '100%' : 'auto',
          }}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            data-testid="kinetic-preview-canvas"
            data-preset={style.preset}
            data-active-caption={activePage?.fullText ?? ''}
            onClick={onTogglePlay}
            className="h-full w-full cursor-pointer object-contain"
          />
        </div>

        {/* Media source bar & AI transcription action */}
        <div className="mt-3 flex w-full max-w-[540px] flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate">
              {videoFileName ? videoFileName : 'پروژه نمونه فارسی (G614JU Demo)'}
            </span>
            <span aria-hidden="true">·</span>
            <span dir="ltr" className="font-mono-tabular text-slate-300">
              {style.fps} fps
            </span>
          </div>

          {videoUrl && (
            <button
              type="button"
              disabled={isExtracting}
              onClick={onExtractSubtitles}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-400/25 disabled:opacity-50"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  در حال استخراج کلمات...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  استخراج زیرنویس از ویدیو
                </>
              )}
            </button>
          )}
        </div>

        {extractError && (
          <p
            role="alert"
            className="mt-2 w-full max-w-[540px] rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs text-red-200"
          >
            {extractError}
          </p>
        )}
      </div>

      {/* Transport Controls Bar */}
      <div className="flex items-center justify-between gap-4 border-t border-slate-800/80 bg-[#101520] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'توقف پخش' : 'شروع پخش'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 translate-x-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="بازگشت به ابتدا"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#141A26] text-slate-300 transition-colors hover:border-slate-700 hover:text-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div
          dir="ltr"
          className="font-mono-tabular flex items-center gap-1.5 text-xs text-slate-300"
        >
          <span className="font-semibold text-amber-400">{formatTimecode(currentTimeMs)}</span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400">{formatTimecode(durationMs)}</span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
          <span>صفحه فعال:</span>
          <span className="max-w-[160px] truncate font-medium text-slate-200">
            {activePage ? activePage.fullText : '—'}
          </span>
        </div>
      </div>
    </section>
  );
};
