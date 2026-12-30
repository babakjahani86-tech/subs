import React, { useEffect, useRef, useState } from 'react';
import { Film, Loader2, Pause, Play, Sparkles, Upload } from 'lucide-react';
import type { AspectRatioId, CaptionPage, MotionStyleConfig } from '../types/subtitle';
import { getCanvasDimensions, renderCompositeFrame } from '../utils/canvasRenderer';

interface VideoStageProps {
  aspectRatio: AspectRatioId;
  onChangeAspectRatio: (ratio: AspectRatioId) => void;
  style: MotionStyleConfig;
  pages: CaptionPage[];
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (ms: number) => void;
  videoUrl: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onUploadMedia: (file: File) => void;
  onImportCaptionsFile: (file: File) => void;
  onExtractSubtitles: () => void;
  isExtracting: boolean;
  extractError: string | null;
  showEmptyDropCard: boolean;
  onDismissEmptyCard: () => void;
  onOpenFilePicker: () => void;
}

const ASPECT_OPTIONS: Array<{ id: AspectRatioId; label: string }> = [
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '16:9', label: '16:9' },
];

function formatShortTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  aspectRatio,
  onChangeAspectRatio,
  style,
  pages,
  currentTimeMs,
  durationMs,
  isPlaying,
  onTogglePlay,
  onSeek,
  videoUrl,
  videoRef,
  onUploadMedia,
  onImportCaptionsFile,
  onExtractSubtitles,
  isExtracting,
  extractError,
  showEmptyDropCard,
  onDismissEmptyCard,
  onOpenFilePicker,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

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
      includeSafeZones: false,
    });
  }, [aspectRatio, currentTimeMs, dims.height, dims.width, pages, style, videoRef, videoUrl]);

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (dropped.name.endsWith('.srt') || dropped.name.endsWith('.json')) {
      onImportCaptionsFile(dropped);
    } else if (dropped.type.startsWith('video/') || dropped.type.startsWith('audio/')) {
      onUploadMedia(dropped);
    }
  };

  const handleScrub = (clientX: number) => {
    const bar = scrubberRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Math.round(ratio * durationMs));
  };

  const progressPct = Math.min(100, Math.max(0, (currentTimeMs / Math.max(1, durationMs)) * 100));
  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
  );

  return (
    <section
      aria-label="صحنه پیش‌نمایش ویدیو"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className="relative flex h-full min-h-[460px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[24px] px-3 pb-20 pt-3"
    >
      {/* Hidden source video element for real frame compositing */}
      <video
        ref={videoRef}
        src={videoUrl ?? undefined}
        playsInline
        preload="auto"
        className="hidden"
      />

      {showEmptyDropCard || isDraggingOver ? (
        /* Serene Liquid Glass Empty / Drop State */
        <div
          data-testid="empty-video-dropcard"
          className={`liquid-glass flex w-full max-w-[380px] flex-col items-center rounded-[24px] px-8 py-10 text-center transition-transform duration-200 ${
            isDraggingOver ? 'scale-[1.02] border-[#0A84FF]/50' : ''
          }`}
        >
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.08] text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
            {isDraggingOver ? (
              <Upload className="h-6 w-6 text-[#0A84FF]" aria-hidden="true" />
            ) : (
              <Film className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-[16px] font-medium text-[#F5F5F7]">ویدیو را اینجا رها کنید</h2>
          <p className="mt-1.5 text-[12px] text-[rgba(235,235,245,0.52)]">
            فایل ویدیویی MP4، MOV یا زیرنویس SRT / JSON
          </p>
          <button
            type="button"
            onClick={onOpenFilePicker}
            className="liquid-accent-btn mt-6 inline-flex h-10 items-center gap-2 rounded-full px-6 text-[13px] font-medium text-white transition-transform active:scale-[0.98]"
          >
            انتخاب ویدیو
          </button>
          {!isDraggingOver && (
            <button
              type="button"
              onClick={onDismissEmptyCard}
              className="mt-4 text-[12px] text-[rgba(235,235,245,0.5)] transition-colors hover:text-[#F5F5F7]"
            >
              ادامه با پیش‌نمایش نمونه
            </button>
          )}
        </div>
      ) : (
        /* Hero Video Canvas — Large, Uncluttered, 24px Rounded Corners with Specular Rim */
        <div className="relative flex h-full w-full items-center justify-center">
          <div
            className="relative flex items-center justify-center overflow-hidden rounded-[24px] border border-white/[0.14] bg-[#0A0C12] shadow-[0_32px_70px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-300"
            style={{
              aspectRatio:
                aspectRatio === '9:16' ? '9 / 16' : aspectRatio === '1:1' ? '1 / 1' : '16 / 9',
              height: aspectRatio === '16:9' ? 'auto' : '100%',
              maxHeight: aspectRatio === '9:16' ? 'calc(100vh - 180px)' : 'calc(100vh - 210px)',
              width: aspectRatio === '16:9' ? 'min(100%, 720px)' : 'auto',
              maxWidth: '100%',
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

          {/* Optional Floating Extract Action when user uploaded a real local video */}
          {videoUrl && (
            <button
              type="button"
              disabled={isExtracting}
              onClick={onExtractSubtitles}
              className="liquid-glass-elevated absolute top-3 left-1/2 -translate-x-1/2 inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[12px] font-medium text-[#F5F5F7] transition-all hover:bg-white/[0.14] disabled:opacity-50"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0A84FF]" aria-hidden="true" />
                  در حال تشخیص گفتار...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[#0A84FF]" aria-hidden="true" />
                  استخراج خودکار زیرنویس
                </>
              )}
            </button>
          )}
        </div>
      )}

      {extractError && (
        <div
          role="alert"
          className="liquid-glass-elevated absolute top-4 left-1/2 z-20 -translate-x-1/2 rounded-full border-[#FF453A]/35 px-4 py-1.5 text-[12px] text-[#FF6961]"
        >
          {extractError}
        </div>
      )}

      {/* Floating QuickTime / Apple TV+ Playback Pill */}
      <div
        data-testid="floating-playback-pill"
        className="liquid-glass-elevated absolute bottom-3 left-1/2 z-20 flex h-12 w-[min(94%,540px)] -translate-x-1/2 items-center gap-3 rounded-full px-2.5"
      >
        {/* Play / Pause */}
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'توقف پخش' : 'شروع پخش'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F5F5F7] text-[#07080C] transition-transform hover:scale-105 active:scale-95"
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current translate-x-[1px]" aria-hidden="true" />
          )}
        </button>

        {/* Scrubber + Single-line Tabular Timecode */}
        <div dir="ltr" className="flex flex-1 items-center gap-2.5 min-w-0">
          <span className="font-mono-tabular shrink-0 text-[11px] text-[#F5F5F7]">
            {formatShortTime(currentTimeMs)}
          </span>

          <div
            ref={scrubberRef}
            role="slider"
            tabIndex={0}
            aria-label="زمان پخش ویدیو"
            aria-valuemin={0}
            aria-valuemax={durationMs}
            aria-valuenow={Math.round(currentTimeMs)}
            onClick={(e) => handleScrub(e.clientX)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') onSeek(currentTimeMs + 500);
              if (e.key === 'ArrowLeft') onSeek(currentTimeMs - 500);
            }}
            className="group relative flex h-5 flex-1 cursor-pointer items-center"
          >
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.16]">
              <div
                className="h-full rounded-full bg-[#0A84FF] transition-[width] duration-75"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.6)] opacity-90 transition-transform group-hover:scale-115"
              style={{ left: `${progressPct}%` }}
            />
          </div>

          <span className="font-mono-tabular shrink-0 text-[11px] text-[rgba(235,235,245,0.48)]">
            {formatShortTime(durationMs)}
          </span>
        </div>

        {/* Compact Aspect Ratio Switcher */}
        <div
          role="group"
          aria-label="نسبت تصویر"
          className="hidden sm:flex shrink-0 items-center rounded-full bg-white/[0.06] p-0.5"
        >
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              dir="ltr"
              aria-pressed={aspectRatio === opt.id}
              onClick={() => onChangeAspectRatio(opt.id)}
              className={`font-mono-tabular whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-medium transition-all ${
                aspectRatio === opt.id
                  ? 'bg-white/[0.18] text-white'
                  : 'text-[rgba(235,235,245,0.52)] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
