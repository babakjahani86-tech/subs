import React from 'react';
import type { MotionPresetId, MotionStyleConfig, PipelineConfig } from '../types/subtitle';
import { CAPTION_SWATCHES } from '../data/captionPalette';

interface StyleInspectorProps {
  style: MotionStyleConfig;
  onChangeStyle: (patch: Partial<MotionStyleConfig>) => void;
  pipelineConfig: PipelineConfig;
  onChangePipeline: (patch: Partial<PipelineConfig>) => void;
}

const VISUAL_PRESETS: Array<{
  id: MotionPresetId;
  name: string;
}> = [
  { id: 'kinetic-box', name: 'هایلایت متحرک' },
  { id: 'word-pop', name: 'زوم پویا' },
  { id: 'editorial-clean', name: 'تایپوگرافی برند' },
  { id: 'fluorescent-sweep', name: 'کارائوکه پیوسته' },
  { id: 'hook-impact', name: 'پاپ کلیدی' },
];

export const StyleInspector: React.FC<StyleInspectorProps> = ({
  style,
  onChangeStyle,
  pipelineConfig,
  onChangePipeline,
}) => {
  return (
    <aside
      aria-label="تنظیمات استایل و موشن"
      data-testid="style-inspector-panel"
      className="sonic-surface flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)]"
    >
      {/* Clean Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">استایل و موشن</h2>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
        {/* 1. Visual Presets 2-Column Grid */}
        <div className="space-y-2">
          <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            قالب‌های آماده
          </span>

          <div
            role="radiogroup"
            aria-label="انتخاب قالب زیرنویس"
            className="grid grid-cols-2 gap-2"
          >
            {VISUAL_PRESETS.map((preset, idx) => {
              const active = style.preset === preset.id;
              const spanFull = idx === VISUAL_PRESETS.length - 1 && VISUAL_PRESETS.length % 2 === 1;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChangeStyle({ preset: preset.id })}
                  className={`flex flex-col items-center justify-between rounded-[var(--radius-card)] border p-2 text-center transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-[0.98] ${
                    spanFull ? 'col-span-2' : ''
                  } ${
                    active
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {/* Visual Mini Specimen on Constant Dark Acoustic Stage */}
                  <div className="flex h-8 w-full items-center justify-center rounded-[var(--radius-control)] bg-[var(--bg-stage)] px-1.5 text-[11px]">
                    {preset.id === 'kinetic-box' && (
                      <span className="inline-flex items-center gap-1">
                        <span className="text-[var(--text-on-stage-muted)]">متن</span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-on-swatch-dark)]"
                          style={{ backgroundColor: style.boxColor }}
                        >
                          فعال
                        </span>
                      </span>
                    )}
                    {preset.id === 'word-pop' && (
                      <span className="inline-flex items-baseline gap-1">
                        <span className="text-[10px] text-[var(--text-on-stage-muted)]">کلمه</span>
                        <span
                          className="text-[13px] font-semibold"
                          style={{ color: style.activeColor }}
                        >
                          پویا
                        </span>
                      </span>
                    )}
                    {preset.id === 'editorial-clean' && (
                      <span className="rounded-[6px] border border-[var(--border-stage)] px-1.5 py-0.5 text-[10px] text-[var(--text-on-stage)]">
                        تیتر <span style={{ color: style.activeColor }}>برند</span>
                      </span>
                    )}
                    {preset.id === 'fluorescent-sweep' && (
                      <span className="inline-flex items-center gap-1">
                        <span
                          style={{ color: style.activeColor }}
                          className="-translate-y-0.5 font-medium"
                        >
                          نور
                        </span>
                        <span className="text-[var(--text-on-stage-muted)]">جاری</span>
                      </span>
                    )}
                    {preset.id === 'hook-impact' && (
                      <span className="inline-flex items-center gap-1 font-display-hook text-[13px]">
                        <span style={{ color: style.emphasisColor }}>قلاب</span>
                        <span className="text-[var(--text-on-stage)]">ریلز</span>
                      </span>
                    )}
                  </div>

                  <span
                    className={`mt-1.5 text-[11px] font-medium ${
                      active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Typography Controls */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3.5">
          <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            تایپوگرافی
          </span>

          {/* Font Selector */}
          <div className="grid grid-cols-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
            {(
              [
                { id: 'Vazirmatn', label: 'وزیرمتن' },
                { id: 'Lalezar', label: 'لاله‌زار' },
              ] as const
            ).map((font) => (
              <button
                key={font.id}
                type="button"
                aria-pressed={style.fontFamily === font.id}
                onClick={() => onChangeStyle({ fontFamily: font.id })}
                className={`rounded-[var(--radius-pill)] py-1 text-[11px] font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                  style.fontFamily === font.id
                    ? 'sonic-segment-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {font.label}
              </button>
            ))}
          </div>

          {/* Font Size Slider */}
          <div className="space-y-1.5 px-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="slider-font-size" className="text-[var(--text-secondary)]">
                اندازه متن
              </label>
              <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                {style.fontSize}px
              </span>
            </div>
            <input
              id="slider-font-size"
              type="range"
              min={44}
              max={84}
              step={2}
              value={style.fontSize}
              onChange={(e) => onChangeStyle({ fontSize: Number(e.target.value) })}
              className="sonic-slider w-full"
            />
          </div>

          {/* Height from Bottom Slider */}
          <div className="space-y-1.5 px-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="slider-bottom-offset" className="text-[var(--text-secondary)]">
                ارتفاع از پایین
              </label>
              <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                {100 - style.verticalPosition}%
              </span>
            </div>
            <input
              id="slider-bottom-offset"
              type="range"
              min={15}
              max={55}
              step={1}
              value={100 - style.verticalPosition}
              onChange={(e) =>
                onChangeStyle({ verticalPosition: 100 - Number(e.target.value) })
              }
              className="sonic-slider w-full"
            />
          </div>

          {/* 5 Token-Backed Active Highlight Color Circles */}
          <div className="space-y-1.5 px-0.5">
            <span className="block text-[11px] text-[var(--text-secondary)]">
              رنگ کلمه فعال
            </span>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              {CAPTION_SWATCHES.map((swatch) => {
                const selected =
                  style.activeColor.toLowerCase() === swatch.canvasHex.toLowerCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    aria-label={`انتخاب رنگ ${swatch.label}`}
                    aria-pressed={selected}
                    onClick={() =>
                      onChangeStyle({ activeColor: swatch.canvasHex, boxColor: swatch.canvasHex })
                    }
                    className={`h-6 w-6 rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] ${
                      selected
                        ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]'
                        : 'opacity-85 hover:opacity-100 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.cssVar }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Simple Output Options */}
        <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3.5">
          <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            گزینه‌های خروجی
          </span>

          {/* Vocal Separation Toggle Switch */}
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-medium text-[var(--text-primary)]">
              جداسازی موزیک پس‌زمینه
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={pipelineConfig.useVocalSeparation}
              aria-label="جداسازی موزیک پس‌زمینه"
              onClick={() =>
                onChangePipeline({ useVocalSeparation: !pipelineConfig.useVocalSeparation })
              }
              className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] ${
                pipelineConfig.useVocalSeparation
                  ? 'bg-[var(--accent-primary)]'
                  : 'bg-[var(--bg-hover)]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-[var(--radius-pill)] bg-[var(--text-on-accent)] shadow-[var(--shadow-control)] transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                  pipelineConfig.useVocalSeparation ? '-translate-x-5' : '-translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* 2-State Output Engine Selector */}
          <div
            role="group"
            aria-label="روش رندر ویدیو"
            className="grid grid-cols-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={pipelineConfig.renderEngine === 'remotion-nvenc'}
              onClick={() => onChangePipeline({ renderEngine: 'remotion-nvenc' })}
              className={`whitespace-nowrap rounded-[var(--radius-pill)] py-1.5 text-[10.5px] font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                pipelineConfig.renderEngine === 'remotion-nvenc'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              استودیویی (Remotion)
            </button>
            <button
              type="button"
              aria-pressed={pipelineConfig.renderEngine === 'ffmpeg-libass'}
              onClick={() => onChangePipeline({ renderEngine: 'ffmpeg-libass' })}
              className={`whitespace-nowrap rounded-[var(--radius-pill)] py-1.5 text-[10.5px] font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                pipelineConfig.renderEngine === 'ffmpeg-libass'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              سریع (FFmpeg)
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
