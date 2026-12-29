import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { FontChoiceId, MotionPresetId, MotionStyleConfig } from '../types/subtitle';
import { MOTION_PRESETS } from '../data/demoProject';

interface StyleInspectorProps {
  style: MotionStyleConfig;
  onChange: (patch: Partial<MotionStyleConfig>) => void;
}

const ACCENT_SWATCHES = [
  { label: 'کهربایی استودیو', value: '#F59E0B' },
  { label: 'زرد لیمویی ریلز', value: '#EAB308' },
  { label: 'زمردی روشن', value: '#10B981' },
  { label: 'آبی یخی', value: '#38BDF8' },
  { label: 'سرخ مرجانی', value: '#FB7185' },
  { label: 'سفید خالص', value: '#FFFFFF' },
];

export const StyleInspector: React.FC<StyleInspectorProps> = ({ style, onChange }) => {
  return (
    <aside
      aria-label="تنظیمات موشن و تایپوگرافی"
      className="flex flex-col bg-[#0F141E] lg:max-h-[650px] lg:overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
          <SlidersHorizontal className="h-4 w-4 text-amber-400" aria-hidden="true" />
          موتور موشن و تایپوگرافی
        </h2>
        <span className="text-xs text-slate-500">Spring · RTL</span>
      </div>

      <div className="space-y-6 p-4">
        {/* 1. Motion Presets */}
        <div>
          <span className="mb-2.5 block text-xs font-semibold text-slate-300">
            تمپلیت موشن کینتیک
          </span>
          <div className="space-y-2" role="radiogroup" aria-label="انتخاب تمپلیت موشن">
            {MOTION_PRESETS.map((preset) => {
              const selected = style.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange({ preset: preset.id as MotionPresetId })}
                  className={`w-full rounded-lg border px-3 py-2.5 text-right transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    selected
                      ? 'border-amber-400/70 bg-amber-400/10 text-slate-50'
                      : 'border-slate-800/90 bg-[#131926] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{preset.name}</span>
                    {selected && (
                      <span className="text-[11px] font-medium text-amber-300">فعال</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Typography */}
        <div className="space-y-3 border-t border-slate-800/80 pt-4">
          <span className="block text-xs font-semibold text-slate-300">تایپوگرافی فارسی</span>

          <div className="grid grid-cols-2 gap-2">
            {(['Vazirmatn', 'Lalezar'] as FontChoiceId[]).map((font) => (
              <button
                key={font}
                type="button"
                aria-pressed={style.fontFamily === font}
                onClick={() => onChange({ fontFamily: font })}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  style.fontFamily === font
                    ? 'border-amber-400/70 bg-amber-400/10 text-amber-200'
                    : 'border-slate-800 bg-[#131926] text-slate-300 hover:border-slate-700'
                }`}
              >
                {font === 'Vazirmatn' ? 'وزیرمتن (استاندارد)' : 'لاله‌زار (قلاب ریلز)'}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 pt-1">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="font-size-slider" className="text-slate-400">
                  اندازه فونت (مبنای 1080p)
                </label>
                <span dir="ltr" className="font-mono-tabular text-slate-200">
                  {style.fontSize}px
                </span>
              </div>
              <input
                id="font-size-slider"
                type="range"
                min={40}
                max={96}
                step={2}
                value={style.fontSize}
                onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="vertical-pos-slider" className="text-slate-400">
                  موقعیت عمودی روی کادر
                </label>
                <span dir="ltr" className="font-mono-tabular text-slate-200">
                  {style.verticalPosition}%
                </span>
              </div>
              <input
                id="vertical-pos-slider"
                type="range"
                min={20}
                max={86}
                step={1}
                value={style.verticalPosition}
                onChange={(e) => onChange({ verticalPosition: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label htmlFor="active-scale-slider" className="text-slate-400">
                  شدت زوم کلمه فعال (Spring)
                </label>
                <span dir="ltr" className="font-mono-tabular text-slate-200">
                  {style.activeScale.toFixed(2)}x
                </span>
              </div>
              <input
                id="active-scale-slider"
                type="range"
                min={1.0}
                max={1.32}
                step={0.02}
                value={style.activeScale}
                onChange={(e) => onChange({ activeScale: Number(e.target.value) })}
                className="w-full accent-amber-400"
              />
            </div>
          </div>
        </div>

        {/* 3. Accent & Highlight Color */}
        <div className="space-y-2.5 border-t border-slate-800/80 pt-4">
          <span className="block text-xs font-semibold text-slate-300">
            رنگ هایلایت کلمه فعال
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_SWATCHES.map((swatch) => {
              const isSelected = style.activeColor.toLowerCase() === swatch.value.toLowerCase();
              return (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  aria-label={`انتخاب رنگ ${swatch.label}`}
                  aria-pressed={isSelected}
                  onClick={() =>
                    onChange({
                      activeColor: swatch.value,
                      boxColor: swatch.value,
                    })
                  }
                  className={`h-7 w-7 rounded-md border transition-transform ${
                    isSelected
                      ? 'scale-110 border-white ring-2 ring-amber-400/50'
                      : 'border-slate-700 hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch.value }}
                />
              );
            })}
          </div>
        </div>

        {/* 4. Mobile Chunking Rules */}
        <div className="space-y-3 border-t border-slate-800/80 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">قانون چانک‌بندی موبایل</span>
            <span className="text-[11px] text-slate-500">ضد شکست نیم‌فاصله</span>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="max-words-slider" className="text-slate-400">
                حداکثر کلمه در هر صفحه
              </label>
              <span dir="ltr" className="font-mono-tabular text-slate-200">
                {style.maxWordsPerPage}
              </span>
            </div>
            <input
              id="max-words-slider"
              type="range"
              min={2}
              max={5}
              step={1}
              value={style.maxWordsPerPage}
              onChange={(e) => onChange({ maxWordsPerPage: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="max-chars-slider" className="text-slate-400">
                سقف کاراکتر هر صفحه
              </label>
              <span dir="ltr" className="font-mono-tabular text-slate-200">
                {style.maxCharsPerPage}
              </span>
            </div>
            <input
              id="max-chars-slider"
              type="range"
              min={16}
              max={28}
              step={1}
              value={style.maxCharsPerPage}
              onChange={(e) => onChange({ maxCharsPerPage: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>
        </div>
      </div>
    </aside>
  );
};
