import React, { useEffect, useRef, useState } from 'react';
import { Film, Pause, Play, Sparkles, Upload } from 'lucide-react';
import type { AspectRatioId, CaptionPage, MotionStyleConfig } from '../types/subtitle';
import { getCanvasDimensions, renderCompositeFrame } from '../utils/canvasRenderer';
import { WaveformScrubber } from './WaveformScrubber';
import { SonicPulseLoader } from './SonicPulseLoader';

interface VideoStageProps {
  aspectRatio: AspectRatioId;
  onChangeAspectRatio: (ratio: AspectRatioId) => void;
  style: MotionStyleConfig;
  pages: CaptionPage[];
  waveformPeaks: number[];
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

export const VideoStage: React.FC<VideoStageProps> = ({
  aspectRatio,
  onChangeAspectRatio,
  style,
  pages,
  waveformPeaks,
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

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
  );

  return (
    <section
      aria-label="صحنه پیش‌نمایش ویدیو"
      data-testid="video-stage-surface"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className="relative flex h-full min-h-[460px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-stage)] px-4 pb-20 pt-4"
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
        /* Clean Acoustic Drop Card */
        <div
          data-testid="empty-video-dropcard"
          className={`sonic-surface flex w-full max-w-[380px] flex-col items-center rounded-[var(--radius-panel)] px-8 py-10 text-center transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
            isDraggingOver ? 'scale-[1.02] border-[var(--accent-primary)]' : ''
          }`}
        >
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[var(--radius-card)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            {isDraggingOver ? (
              <Upload className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Film className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
            ویدیو را اینجا رها کنید
          </h2>
          <p className="mt-1.5 text-[12px] text-[var(--text-secondary)]">
            فایل ویدیویی MP4، MOV یا زیرنویس SRT / JSON
          </p>
          <button
            type="button"
            onClick={onOpenFilePicker}
            className="sonic-btn-primary mt-6 inline-flex h-10 items-center gap-2 rounded-[var(--radius-pill)] px-6 text-[13px] font-medium"
          >
            انتخاب ویدیو
          </button>
          {!isDraggingOver && (
            <button
              type="button"
              onClick={onDismissEmptyCard}
              className="mt-3.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              ادامه با پیش‌نمایش نمونه
            </button>
          )}
        </div>
      ) : (
        /* Color-Accurate Video Canvas on Constant Dark Stage */
        <div className="relative flex h-full w-full items-center justify-center">
          <div
            className="relative flex items-center justify-center overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border-stage)] bg-[var(--bg-stage)] shadow-[var(--shadow-stage)]"
            style={{
              aspectRatio:
                aspectRatio === '9:16' ? '9 / 16' : aspectRatio === '1:1' ? '1 / 1' : '16 / 9',
              height: aspectRatio === '16:9' ? 'auto' : '100%',
              maxHeight: aspectRatio === '9:16' ? 'calc(100vh - 184px)' : 'calc(100vh - 210px)',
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

          {/* Floating Extract Action when user uploaded a real local video */}
          {videoUrl && (
            <button
              type="button"
              disabled={isExtracting}
              onClick={onExtractSubtitles}
              className="sonic-stage-controls absolute top-3 left-1/2 -translate-x-1/2 inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-[var(--radius-pill)] px-4 text-[12px] font-medium text-[var(--text-on-stage)] disabled:opacity-60"
            >
              {isExtracting ? (
                <>
                  <SonicPulseLoader size="sm" tone="peak" label="در حال تشخیص گفتار" />
                  <span>در حال تشخیص گفتار...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[var(--sonic-mid)]" aria-hidden="true" />
                  <span>استخراج خودکار زیرنویس</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {extractError && (
        <div
          role="alert"
          className="sonic-stage-controls absolute top-4 left-1/2 z-20 -translate-x-1/2 rounded-[var(--radius-pill)] border border-[var(--status-err-border)] px-4 py-1.5 text-[12px] font-medium text-[var(--status-err)]"
        >
          {extractError}
        </div>
      )}

      {/* Floating Sonic Waveform Transport Bar (Max blur(12px)) */}
      <div
        dir="ltr"
        data-testid="floating-playback-pill"
        className="sonic-stage-controls absolute bottom-3 left-1/2 z-20 flex h-13 w-[min(95%,580px)] -translate-x-1/2 items-center gap-3 rounded-[var(--radius-panel)] px-3"
      >
        {/* Play / Pause */}
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'توقف پخش' : 'شروع پخش'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--text-on-stage)] text-[var(--bg-stage)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] hover:scale-105 active:scale-95"
        >
          {isPlaying ? (
            <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current translate-x-[1px]" aria-hidden="true" />
          )}
        </button>

        {/* Acoustic Waveform Scrubber with Sonic Peak Playhead */}
        <WaveformScrubber
          peaks={waveformPeaks}
          currentTimeMs={currentTimeMs}
          durationMs={durationMs}
          onSeek={onSeek}
        />

        {/* Compact Aspect Ratio Switcher */}
        <div
          role="group"
          aria-label="نسبت تصویر"
          className="hidden sm:flex shrink-0 items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border-stage)] p-0.5"
        >
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              dir="ltr"
              aria-pressed={aspectRatio === opt.id}
              onClick={() => onChangeAspectRatio(opt.id)}
              className={`font-mono-tabular whitespace-nowrap rounded-[6px] px-2 py-1 text-[10px] font-medium transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-95 ${
                aspectRatio === opt.id
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-on-stage-muted)] hover:text-[var(--text-on-stage)]'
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
