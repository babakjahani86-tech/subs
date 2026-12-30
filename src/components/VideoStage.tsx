import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlignCenterHorizontal, Film, Move, Pause, Play, Sparkles, Upload } from 'lucide-react';
import type { AspectRatioId, CaptionPage, MotionStyleConfig } from '../types/subtitle';
import {
  type CaptionBoundsPct,
  getCanvasDimensions,
  renderCompositeFrame,
} from '../utils/canvasRenderer';
import {
  computeCornerResizeFontSize,
  computeSideResizeWidthPct,
  snapCaptionPosition,
} from '../utils/colorUtils';
import { WaveformScrubber } from './WaveformScrubber';
import { SonicPulseLoader } from './SonicPulseLoader';

interface VideoStageProps {
  aspectRatio: AspectRatioId;
  onChangeAspectRatio: (ratio: AspectRatioId) => void;
  style: MotionStyleConfig;
  onChangeStyle: (patch: Partial<MotionStyleConfig>) => void;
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
  onOpenFilePicker: () => void;
}

type DragMode =
  | {
      kind: 'move';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      initX: number;
      initY: number;
    }
  | {
      kind: 'corner';
      pointerId: number;
      centerClientX: number;
      centerClientY: number;
      startDist: number;
      initFontSize: number;
    }
  | {
      kind: 'side';
      side: 'left' | 'right';
      pointerId: number;
      startClientX: number;
      initWidthPct: number;
    };

const ASPECT_OPTIONS: Array<{ id: AspectRatioId; label: string }> = [
  { id: '9:16', label: '9:16' },
  { id: '1:1', label: '1:1' },
  { id: '16:9', label: '16:9' },
];

export const VideoStage: React.FC<VideoStageProps> = ({
  aspectRatio,
  onChangeAspectRatio,
  style,
  onChangeStyle,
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
  onOpenFilePicker,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [captionBounds, setCaptionBounds] = useState<CaptionBoundsPct | null>(null);
  const [isSelected, setIsSelected] = useState(true);
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [activeDragKind, setActiveDragKind] = useState<DragMode['kind'] | null>(null);
  const dragRef = useRef<DragMode | null>(null);

  const dims = getCanvasDimensions(aspectRatio);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bounds = renderCompositeFrame({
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
      previewFallbackWhenIdle: !isPlaying,
    });
    setCaptionBounds(bounds);
  }, [aspectRatio, currentTimeMs, dims.height, dims.width, isPlaying, pages, style, videoRef, videoUrl]);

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

  const handleMovePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.preventDefault();
      setIsSelected(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'move',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        initX: style.horizontalPosition ?? 50,
        initY: style.verticalPosition ?? 74,
      };
      setActiveDragKind('move');
    },
    [style.horizontalPosition, style.verticalPosition]
  );

  const handleCornerPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      const stageRect = stageBoxRef.current?.getBoundingClientRect();
      if (!stageRect || !captionBounds) return;
      setIsSelected(true);
      const centerClientX = stageRect.left + (captionBounds.centerXPct / 100) * stageRect.width;
      const centerClientY = stageRect.top + (captionBounds.centerYPct / 100) * stageRect.height;
      const startDist = Math.hypot(e.clientX - centerClientX, e.clientY - centerClientY);
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'corner',
        pointerId: e.pointerId,
        centerClientX,
        centerClientY,
        startDist,
        initFontSize: style.fontSize,
      };
      setActiveDragKind('corner');
    },
    [captionBounds, style.fontSize]
  );

  const handleSidePointerDown = useCallback(
    (side: 'left' | 'right') => (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      setIsSelected(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        kind: 'side',
        side,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        initWidthPct: style.boxMaxWidthPct ?? 84,
      };
      setActiveDragKind('side');
    },
    [style.boxMaxWidthPct]
  );

  const handleTransformPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      const stageRect = stageBoxRef.current?.getBoundingClientRect();
      if (!drag || !stageRect || stageRect.width === 0 || stageRect.height === 0) return;

      if (drag.kind === 'move') {
        const dxPct = ((e.clientX - drag.startClientX) / stageRect.width) * 100;
        const dyPct = ((e.clientY - drag.startClientY) / stageRect.height) * 100;
        const snapped = snapCaptionPosition(drag.initX + dxPct, drag.initY + dyPct);
        setSnapGuides({ x: snapped.snappedX, y: snapped.snappedY });
        onChangeStyle({
          horizontalPosition: snapped.horizontalPosition,
          verticalPosition: snapped.verticalPosition,
        });
      } else if (drag.kind === 'corner') {
        const currentDist = Math.hypot(
          e.clientX - drag.centerClientX,
          e.clientY - drag.centerClientY
        );
        const nextSize = computeCornerResizeFontSize(
          drag.initFontSize,
          drag.startDist,
          currentDist
        );
        onChangeStyle({ fontSize: nextSize });
      } else if (drag.kind === 'side') {
        const nextWidth = computeSideResizeWidthPct(
          drag.initWidthPct,
          e.clientX - drag.startClientX,
          stageRect.width,
          drag.side
        );
        onChangeStyle({ boxMaxWidthPct: nextWidth });
      }
    },
    [onChangeStyle]
  );

  const handleTransformPointerUp = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setActiveDragKind(null);
    setSnapGuides({ x: false, y: false });
  }, []);

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
  );

  const shouldShowDropCard = isDraggingOver || (showEmptyDropCard && !videoUrl && pages.length === 0);
  const showInteractiveBox = Boolean(captionBounds && pages.length > 0 && !shouldShowDropCard);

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
      className="relative flex h-full min-h-[460px] flex-1 flex-col items-center justify-center overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-stage-surround)] px-3 pb-18 pt-3"
    >
      {/* Hidden source video element for real frame compositing */}
      <video
        ref={videoRef}
        src={videoUrl ?? undefined}
        playsInline
        preload="auto"
        className="hidden"
      />

      {shouldShowDropCard ? (
        /* Clean Acoustic Drop Card — Zero pre-filled demo text */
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
          <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
            فایل ویدیویی MP4، MOV یا زیرنویس SRT / JSON آپلود کنید، یا از پنل سمت راست متن دلخواه بنویسید.
          </p>
          <button
            type="button"
            onClick={onOpenFilePicker}
            className="sonic-btn-primary mt-6 inline-flex h-10 items-center gap-2 rounded-[var(--radius-pill)] px-6 text-[13px] font-medium"
          >
            انتخاب ویدیو یا زیرنویس
          </button>
        </div>
      ) : (
        /* Color-Accurate Video Canvas on Constant Dark Stage + Interactive Caption Transform Box */
        <div className="relative flex h-full w-full items-center justify-center">
          <div
            ref={stageBoxRef}
            className="relative flex items-center justify-center overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border-stage)] bg-[var(--bg-stage)] shadow-[var(--shadow-stage)] select-none"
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
              data-pos-x={Math.round(style.horizontalPosition ?? 50)}
              data-pos-y={Math.round(style.verticalPosition ?? 74)}
              data-font-size={style.fontSize}
              data-shadow-preset={style.shadowPreset ?? 'soft'}
              data-active-caption={activePage?.fullText ?? ''}
              onClick={() => {
                setIsSelected(false);
                onTogglePlay();
              }}
              className="h-full w-full cursor-pointer object-contain"
            />

            {/* Center Magnetic Snap Alignment Guides */}
            {activeDragKind === 'move' && snapGuides.x && (
              <div
                aria-hidden="true"
                data-testid="snap-guide-x"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-[var(--accent-primary)]"
              />
            )}
            {activeDragKind === 'move' && snapGuides.y && (
              <div
                aria-hidden="true"
                data-testid="snap-guide-y"
                className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 border-t border-dashed border-[var(--accent-primary)]"
              />
            )}

            {/* Interactive On-Screen Caption Box (Drag to Move + Corner & Side Resize Handles) */}
            {showInteractiveBox && captionBounds && (
              <div
                role="region"
                aria-label="باکس تعاملی جابه‌جایی و تغییر اندازه زیرنویس"
                data-testid="caption-transform-box"
                onPointerDown={handleMovePointerDown}
                onPointerMove={handleTransformPointerMove}
                onPointerUp={handleTransformPointerUp}
                onPointerCancel={handleTransformPointerUp}
                onClick={(e) => e.stopPropagation()}
                className={`group absolute touch-none rounded-[var(--radius-control)] border transition-opacity duration-[var(--motion-instant)] ${
                  activeDragKind
                    ? 'cursor-grabbing border-[var(--accent-primary)] bg-[var(--accent-soft)] opacity-100'
                    : isSelected && !isPlaying
                    ? 'cursor-grab border-dashed border-[var(--accent-primary)] opacity-95 hover:opacity-100'
                    : 'cursor-grab border-transparent opacity-0 hover:border-dashed hover:border-[var(--accent-primary)] hover:opacity-95'
                }`}
                style={{
                  left: `${captionBounds.leftPct}%`,
                  top: `${captionBounds.topPct}%`,
                  width: `${captionBounds.widthPct}%`,
                  height: `${captionBounds.heightPct}%`,
                }}
              >
                {/* Floating Coordinate / Size HUD & Quick Center Action */}
                <div
                  dir="ltr"
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`sonic-stage-controls absolute -top-7 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-pill)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-on-stage)] transition-opacity ${
                    activeDragKind || (isSelected && !isPlaying)
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <Move className="h-2.5 w-2.5 text-[var(--accent-primary)]" aria-hidden="true" />
                  <span className="font-mono-tabular">
                    {Math.round(style.horizontalPosition ?? 50)}% · {Math.round(style.verticalPosition ?? 74)}% · {style.fontSize}px
                  </span>
                  {Math.round(style.horizontalPosition ?? 50) !== 50 && (
                    <button
                      type="button"
                      aria-label="وسط‌چین افقی زیرنویس"
                      title="وسط‌چین افقی"
                      data-testid="caption-center-x-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeStyle({ horizontalPosition: 50 });
                      }}
                      className="inline-flex h-4 w-4 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--accent-primary)] text-[var(--text-on-accent)] hover:opacity-90"
                    >
                      <AlignCenterHorizontal className="h-2.5 w-2.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* 4 Corner Handles (Scale Font Size) */}
                {(
                  [
                    { id: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                    { id: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                    { id: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    { id: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                  ] as const
                ).map((corner) => (
                  <button
                    key={corner.id}
                    type="button"
                    aria-label="تغییر اندازه فونت زیرنویس"
                    data-testid={`caption-resize-${corner.id}`}
                    onPointerDown={handleCornerPointerDown}
                    onPointerMove={handleTransformPointerMove}
                    onPointerUp={handleTransformPointerUp}
                    onPointerCancel={handleTransformPointerUp}
                    className={`absolute h-3 w-3 rounded-[var(--radius-pill)] border-2 border-[var(--accent-primary)] bg-[var(--text-on-stage)] shadow-[var(--shadow-control)] transition-transform hover:scale-125 ${corner.pos}`}
                  />
                ))}

                {/* Left & Right Side Handles (Adjust Caption Box Max Width) */}
                <button
                  type="button"
                  aria-label="تغییر عرض کادر زیرنویس از چپ"
                  data-testid="caption-resize-left"
                  onPointerDown={handleSidePointerDown('left')}
                  onPointerMove={handleTransformPointerMove}
                  onPointerUp={handleTransformPointerUp}
                  onPointerCancel={handleTransformPointerUp}
                  className="absolute -left-1.5 top-1/2 h-5 w-2 -translate-y-1/2 cursor-ew-resize rounded-[var(--radius-pill)] border border-[var(--accent-primary)] bg-[var(--text-on-stage)] shadow-[var(--shadow-control)]"
                />
                <button
                  type="button"
                  aria-label="تغییر عرض کادر زیرنویس از راست"
                  data-testid="caption-resize-right"
                  onPointerDown={handleSidePointerDown('right')}
                  onPointerMove={handleTransformPointerMove}
                  onPointerUp={handleTransformPointerUp}
                  onPointerCancel={handleTransformPointerUp}
                  className="absolute -right-1.5 top-1/2 h-5 w-2 -translate-y-1/2 cursor-ew-resize rounded-[var(--radius-pill)] border border-[var(--accent-primary)] bg-[var(--text-on-stage)] shadow-[var(--shadow-control)]"
                />
              </div>
            )}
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

      {/* Floating Sonic Waveform Transport Bar */}
      <div
        dir="ltr"
        data-testid="floating-playback-pill"
        className="sonic-popover absolute bottom-3 left-1/2 z-20 flex h-12 w-[min(96%,560px)] -translate-x-1/2 items-center gap-2.5 rounded-[var(--radius-panel)] px-2.5"
      >
        {/* Play / Pause */}
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'توقف پخش' : 'شروع پخش'}
          className="sonic-btn-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] hover:scale-105 active:scale-95"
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
          className="hidden sm:flex shrink-0 items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
        >
          {ASPECT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              dir="ltr"
              aria-pressed={aspectRatio === opt.id}
              onClick={() => onChangeAspectRatio(opt.id)}
              className={`font-mono-tabular whitespace-nowrap rounded-[6px] px-1.5 py-1 text-[10px] font-medium transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-95 ${
                aspectRatio === opt.id
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
