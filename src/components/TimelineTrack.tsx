import React, { useRef } from 'react';
import type { CaptionPage } from '../types/subtitle';
import { formatTimecode } from '../utils/captionChunker';

interface TimelineTrackProps {
  pages: CaptionPage[];
  waveform: number[];
  currentTimeMs: number;
  durationMs: number;
  onSeek: (ms: number) => void;
}

export const TimelineTrack: React.FC<TimelineTrackProps> = ({
  pages,
  waveform,
  currentTimeMs,
  durationMs,
  onSeek,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const safeDuration = Math.max(1000, durationMs);
  const progressPct = Math.min(100, Math.max(0, (currentTimeMs / safeDuration) * 100));

  const seekFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // Timeline flows LTR left-to-right for standard video editing muscle memory
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * safeDuration));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    seekFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => seekFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <section
      aria-label="تایم‌لاین و موج صدا"
      className="border-t border-slate-800/90 bg-[#0E131D] px-4 py-3"
    >
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-200">تایم‌لاین صفحات کینتیک</span>
          <span aria-hidden="true">·</span>
          <span>کلیک یا درگ برای اسکرآب دقیق فریم</span>
        </div>
        <span dir="ltr" className="font-mono-tabular text-[11px] text-slate-500">
          00:00.000 — {formatTimecode(safeDuration)}
        </span>
      </div>

      {/* LTR Scrubber Container */}
      <div
        ref={trackRef}
        dir="ltr"
        role="slider"
        tabIndex={0}
        aria-label="موقعیت پخش ویدیو"
        aria-valuemin={0}
        aria-valuemax={safeDuration}
        aria-valuenow={Math.round(currentTimeMs)}
        onPointerDown={handlePointerDown}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(Math.min(safeDuration, currentTimeMs + 250));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTimeMs - 250));
        }}
        className="relative h-24 w-full select-none overflow-hidden rounded-lg border border-slate-800 bg-[#090C12] cursor-ew-resize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
      >
        {/* Caption Pages Row (Top half) */}
        <div className="relative h-11 border-b border-slate-800/80">
          {pages.map((page) => {
            const leftPct = (page.startMs / safeDuration) * 100;
            const widthPct = Math.max(1.2, ((page.endMs - page.startMs) / safeDuration) * 100);
            const isActive =
              currentTimeMs >= page.startMs && currentTimeMs <= page.endMs + 60;

            return (
              <div
                key={page.id}
                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                title={`${page.fullText} (${formatTimecode(page.startMs)})`}
                className={`absolute top-1.5 bottom-1.5 flex items-center overflow-hidden rounded border px-1.5 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'border-amber-400/80 bg-amber-400/20 text-amber-200'
                    : 'border-slate-700/80 bg-[#151D2B] text-slate-300'
                }`}
              >
                <span dir="rtl" className="truncate w-full text-right">
                  {page.fullText}
                </span>
              </div>
            );
          })}
        </div>

        {/* Waveform Row (Bottom half) */}
        <div className="flex h-[52px] items-center gap-[2px] px-1">
          {waveform.map((amp, i) => {
            const barPct = (i / Math.max(1, waveform.length)) * 100;
            const passed = barPct <= progressPct;
            return (
              <div
                key={i}
                style={{ height: `${Math.round(Math.max(14, amp * 86))}%` }}
                className={`flex-1 rounded-xs transition-colors ${
                  passed ? 'bg-amber-400/75' : 'bg-slate-700/60'
                }`}
              />
            );
          })}
        </div>

        {/* Playhead Indicator */}
        <div
          style={{ left: `${progressPct}%` }}
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-amber-400"
        >
          <div className="absolute -top-0.5 -left-1.5 h-2.5 w-3.5 rounded-xs bg-amber-400" />
        </div>
      </div>
    </section>
  );
};
