import React, { useCallback, useRef } from 'react';

interface WaveformScrubberProps {
  peaks: number[];
  currentTimeMs: number;
  durationMs: number;
  onSeek: (ms: number) => void;
}

function formatShortTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = React.memo(
  ({ peaks, currentTimeMs, durationMs, onSeek }) => {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const draggingRef = useRef(false);

    const safeDuration = Math.max(1, durationMs);
    const progressRatio = Math.min(1, Math.max(0, currentTimeMs / safeDuration));
    const progressPct = progressRatio * 100;
    const activeBarIdx = Math.min(
      peaks.length - 1,
      Math.max(0, Math.floor(progressRatio * peaks.length))
    );

    const seekFromClientX = useCallback(
      (clientX: number) => {
        const track = trackRef.current;
        if (!track) return;
        const rect = track.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
        onSeek(Math.round(ratio * safeDuration));
      },
      [onSeek, safeDuration]
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      draggingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      seekFromClientX(e.clientX);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      seekFromClientX(e.clientX);
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    };

    return (
      <div dir="ltr" className="flex flex-1 items-center gap-2 min-w-0">
        <span className="font-mono-tabular shrink-0 text-[11px] font-medium text-[var(--text-primary)]">
          {formatShortTime(currentTimeMs)}
        </span>

        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          data-testid="waveform-scrubber"
          aria-label="نوار موج صدای ویدیو"
          aria-valuemin={0}
          aria-valuemax={Math.round(safeDuration)}
          aria-valuenow={Math.round(currentTimeMs)}
          aria-valuetext={`${formatShortTime(currentTimeMs)} از ${formatShortTime(safeDuration)}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeek(currentTimeMs + 500);
            }
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeek(currentTimeMs - 500);
            }
            if (e.key === 'Home') {
              e.preventDefault();
              onSeek(0);
            }
            if (e.key === 'End') {
              e.preventDefault();
              onSeek(safeDuration);
            }
          }}
          className="group relative flex h-7 min-w-[72px] flex-1 cursor-pointer select-none items-center gap-[2px] overflow-hidden rounded-[var(--radius-control)] px-0.5 touch-none"
        >
          {/* Lightweight GPU scaleY acoustic waveform bars */}
          {peaks.map((amp, idx) => {
            const isCurrent = idx === activeBarIdx;
            const isPlayed = idx < activeBarIdx;
            const barColor = isCurrent
              ? 'var(--wave-active)'
              : isPlayed
              ? 'var(--wave-played)'
              : 'var(--wave-unplayed)';

            return (
              <span
                key={idx}
                aria-hidden="true"
                className="h-5 flex-1 rounded-[var(--radius-pill)]"
                style={{
                  backgroundColor: barColor,
                  transform: `scaleY(${amp})`,
                  transformOrigin: 'center center',
                }}
              />
            );
          })}

          {/* Sonic Peak Playhead (GPU-only transform positioning) */}
          <span
            aria-hidden="true"
            data-testid="waveform-playhead"
            className="pointer-events-none absolute inset-y-0.5 left-0 w-full"
            style={{
              transform: `translateX(${progressPct}%)`,
            }}
          >
            <span className="block h-full w-[2px] -translate-x-1/2 rounded-[var(--radius-pill)] bg-[var(--sonic-peak)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] group-hover:scale-x-125" />
          </span>
        </div>

        <span className="font-mono-tabular shrink-0 text-[11px] text-[var(--text-secondary)]">
          {formatShortTime(safeDuration)}
        </span>
      </div>
    );
  }
);

WaveformScrubber.displayName = 'WaveformScrubber';
