import React, { useRef, useState } from 'react';
import { Palette, Plus, RotateCcw, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react';
import type {
  CustomCaptionPalette,
  CustomFontEntry,
  MotionPresetId,
  MotionStyleConfig,
  PipelineConfig,
  ShadowPresetId,
} from '../types/subtitle';
import { DEFAULT_STYLE_CONFIG } from '../data/demoProject';
import {
  BUILTIN_CAPTION_PALETTES,
  extractStyleColorBundle,
  loadCustomCaptionPalettes,
  saveCustomCaptionPalettes,
} from '../utils/colorUtils';
import { FullSpectrumColorPicker } from './ColorPickerPopover';
import { SonicPulseLoader } from './SonicPulseLoader';

interface StyleInspectorProps {
  style: MotionStyleConfig;
  onChangeStyle: (patch: Partial<MotionStyleConfig>) => void;
  pipelineConfig: PipelineConfig;
  onChangePipeline: (patch: Partial<PipelineConfig>) => void;
  customFonts: CustomFontEntry[];
  isUploadingFont: boolean;
  fontError: string | null;
  onUploadCustomFont: (file: File) => void;
  onDeleteCustomFont: (fontId: string) => void;
}

type InspectorTabId = 'preset' | 'colors' | 'shadow';
type ColorRoleId = 'activeColor' | 'textColor' | 'emphasisColor' | 'strokeColor' | 'shadowColor';

const VISUAL_PRESETS: Array<{ id: MotionPresetId; name: string }> = [
  { id: 'kinetic-box', name: 'هایلایت متحرک' },
  { id: 'word-pop', name: 'زوم پویا' },
  { id: 'editorial-clean', name: 'تایپوگرافی برند' },
  { id: 'fluorescent-sweep', name: 'کارائوکه پیوسته' },
  { id: 'hook-impact', name: 'پاپ کلیدی' },
];

const COLOR_ROLES: Array<{ id: ColorRoleId; label: string }> = [
  { id: 'activeColor', label: 'کلمه فعال / باکس' },
  { id: 'textColor', label: 'متن اصلی' },
  { id: 'emphasisColor', label: 'کلمه کلیدی' },
  { id: 'strokeColor', label: 'حاشیه متن' },
  { id: 'shadowColor', label: 'رنگ سایه' },
];

const SHADOW_PRESETS: Array<{ id: ShadowPresetId; label: string }> = [
  { id: 'none', label: 'بدون سایه' },
  { id: 'soft', label: 'سایه نرم' },
  { id: 'hard', label: 'سایه تیز' },
  { id: 'glow', label: 'درخشش نئون' },
  { id: 'backdrop', label: 'کادر پس‌زمینه' },
];

export const StyleInspector: React.FC<StyleInspectorProps> = ({
  style,
  onChangeStyle,
  pipelineConfig,
  onChangePipeline,
  customFonts,
  isUploadingFont,
  fontError,
  onUploadCustomFont,
  onDeleteCustomFont,
}) => {
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTabId>('preset');
  const [activeColorRole, setActiveColorRole] = useState<ColorRoleId>('activeColor');
  const [customPalettes, setCustomPalettes] = useState<CustomCaptionPalette[]>(
    loadCustomCaptionPalettes
  );
  const [newPaletteName, setNewPaletteName] = useState('');

  const activeCustomFont = customFonts.find(
    (f) => f.id === style.customFontId || f.fontFamily === style.fontFamily
  );

  const currentRoleColor = style[activeColorRole] || DEFAULT_STYLE_CONFIG[activeColorRole];

  const handleRoleColorChange = (hex: string) => {
    if (activeColorRole === 'activeColor') {
      onChangeStyle({ activeColor: hex, boxColor: hex });
    } else {
      onChangeStyle({ [activeColorRole]: hex });
    }
  };

  const applyCaptionPalette = (pal: CustomCaptionPalette) => {
    onChangeStyle({
      textColor: pal.textColor,
      activeColor: pal.activeColor,
      boxColor: pal.activeColor,
      emphasisColor: pal.emphasisColor,
      strokeColor: pal.strokeColor,
      shadowColor: pal.shadowColor,
    });
  };

  const handleSaveCustomPalette = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPaletteName.trim();
    if (!trimmed) return;
    const entry: CustomCaptionPalette = {
      id: `cap-pal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      ...extractStyleColorBundle(style),
    };
    setCustomPalettes((prev) => {
      const next = [entry, ...prev].slice(0, 20);
      saveCustomCaptionPalettes(next);
      return next;
    });
    setNewPaletteName('');
  };

  const handleDeleteCustomPalette = (id: string) => {
    setCustomPalettes((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomCaptionPalettes(next);
      return next;
    });
  };

  return (
    <aside
      aria-label="تنظیمات استایل و موشن"
      data-testid="style-inspector-panel"
      className="sonic-surface flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)]"
    >
      {/* Clean Header + 3-Tab Switcher */}
      <div className="space-y-2 border-b border-[var(--border-subtle)] px-3 py-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[13.5px] font-semibold text-[var(--text-primary)]">استایل و موشن</h2>
          <button
            type="button"
            aria-label="بازنشانی تنظیمات استایل"
            title="بازنشانی استایل به حالت پایه"
            onClick={() => onChangeStyle({ ...DEFAULT_STYLE_CONFIG })}
            className="inline-flex h-6 items-center gap-1 rounded-[var(--radius-control)] px-1.5 text-[10.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>بازنشانی</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="بخش‌های تنظیمات استایل"
          className="grid grid-cols-3 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-[10.5px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'preset'}
            data-testid="inspector-tab-preset"
            onClick={() => setActiveTab('preset')}
            className={`inline-flex items-center justify-center gap-1 rounded-[var(--radius-pill)] py-1 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
              activeTab === 'preset'
                ? 'sonic-segment-active'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>قالب</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'colors'}
            data-testid="inspector-tab-colors"
            onClick={() => setActiveTab('colors')}
            className={`inline-flex items-center justify-center gap-1 rounded-[var(--radius-pill)] py-1 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
              activeTab === 'colors'
                ? 'sonic-segment-active'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Palette className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>رنگ و پالت</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shadow'}
            data-testid="inspector-tab-shadow"
            onClick={() => setActiveTab('shadow')}
            className={`inline-flex items-center justify-center gap-1 rounded-[var(--radius-pill)] py-1 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
              activeTab === 'shadow'
                ? 'sonic-segment-active'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>سایه و باکس</span>
          </button>
        </div>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3">
        {activeTab === 'preset' && (
          <>
            {/* 1. Visual Presets 2-Column Grid */}
            <div className="space-y-1.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                قالب‌های آماده
              </span>

              <div
                role="radiogroup"
                aria-label="انتخاب قالب زیرنویس"
                className="grid grid-cols-2 gap-1.5"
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
                      className={`flex flex-col items-center justify-between rounded-[var(--radius-card)] border p-1.5 text-center transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-[0.98] ${
                        spanFull ? 'col-span-2' : ''
                      } ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="flex h-7 w-full items-center justify-center rounded-[var(--radius-control)] bg-[var(--bg-stage)] px-1.5 text-[11px]">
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
                        className={`mt-1 text-[10.5px] font-medium ${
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

            {/* 2. Typography Controls + Custom User Font Upload */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  تایپوگرافی و فونت
                </span>
                <button
                  type="button"
                  disabled={isUploadingFont}
                  data-testid="upload-custom-font-btn"
                  onClick={() => fontInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-primary)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                >
                  {isUploadingFont ? (
                    <SonicPulseLoader size="sm" tone="accent" label="در حال بارگذاری فونت" />
                  ) : (
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>فونت دلخواه</span>
                </button>
              </div>

              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff2"
                data-testid="custom-font-file-input"
                aria-label="آپلود فونت دلخواه"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadCustomFont(f);
                  e.target.value = '';
                }}
              />

              {/* Built-in Offline Font Selector */}
              <div className="grid grid-cols-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
                {(
                  [
                    { id: 'Vazirmatn', label: 'وزیرمتن' },
                    { id: 'Lalezar', label: 'لاله‌زار' },
                  ] as const
                ).map((font) => {
                  const selected = !style.customFontId && style.fontFamily === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onChangeStyle({ fontFamily: font.id, customFontId: undefined })}
                      className={`rounded-[var(--radius-pill)] py-1 text-[11px] font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                        selected
                          ? 'sonic-segment-active'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {font.label}
                    </button>
                  );
                })}
              </div>

              {/* Uploaded User Custom Fonts List */}
              {customFonts.length > 0 && (
                <div className="space-y-1.5" data-testid="custom-fonts-list">
                  {customFonts.map((font) => {
                    const selected =
                      style.customFontId === font.id ||
                      (!style.customFontId && style.fontFamily === font.fontFamily);
                    return (
                      <div
                        key={font.id}
                        data-testid={`custom-font-item-${font.id}`}
                        className={`flex items-center justify-between gap-1.5 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[11px] ${
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onChangeStyle({ fontFamily: font.fontFamily, customFontId: font.id })
                          }
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right"
                        >
                          <span
                            className="truncate font-medium"
                            style={{ fontFamily: `'${font.fontFamily}', 'Vazirmatn', sans-serif` }}
                          >
                            {font.displayName}
                          </span>
                          <span
                            dir="ltr"
                            className="font-mono-tabular shrink-0 text-[9.5px] uppercase text-[var(--text-muted)]"
                          >
                            .{font.format}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`حذف فونت ${font.displayName}`}
                          data-testid={`delete-font-${font.id}`}
                          onClick={() => onDeleteCustomFont(font.id)}
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--status-err)]"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeCustomFont && activeCustomFont.format === 'woff2' && (
                <p className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[var(--text-secondary)]">
                  آماده برای رندر Remotion · برای رندر سریع FFmpeg، فرمت .ttf یا .otf پیشنهاد می‌شود.
                </p>
              )}

              {fontError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-control)] border border-[var(--status-err-border)] bg-[var(--status-err-soft)] px-2.5 py-1.5 text-[10.5px] text-[var(--status-err)]"
                >
                  {fontError}
                </div>
              )}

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
                  min={28}
                  max={120}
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
                    {Math.round(100 - style.verticalPosition)}%
                  </span>
                </div>
                <input
                  id="slider-bottom-offset"
                  type="range"
                  min={10}
                  max={90}
                  step={1}
                  value={Math.round(100 - style.verticalPosition)}
                  onChange={(e) =>
                    onChangeStyle({ verticalPosition: 100 - Number(e.target.value) })
                  }
                  className="sonic-slider w-full"
                />
              </div>
            </div>

            {/* 3. Simple Output Options */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                گزینه‌های خروجی
              </span>

              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-medium text-[var(--text-primary)]">
                  جداسازی موزیک پس‌زمینه
                </span>
                <button
                  type="button"
                  dir="ltr"
                  role="switch"
                  aria-checked={pipelineConfig.useVocalSeparation}
                  aria-label="جداسازی موزیک پس‌زمینه"
                  onClick={() =>
                    onChangePipeline({ useVocalSeparation: !pipelineConfig.useVocalSeparation })
                  }
                  className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-[var(--radius-pill)] border p-0.5 transition-colors duration-[var(--motion-fast)] ${
                    pipelineConfig.useVocalSeparation
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--text-on-stage)] shadow-[var(--shadow-control)] transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                      pipelineConfig.useVocalSeparation ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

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
          </>
        )}

        {activeTab === 'colors' && (
          <div className="space-y-3" data-testid="caption-colors-tab-content">
            {/* Color Role Chips */}
            <div className="space-y-1.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                بخش مورد نظر برای رنگ‌آمیزی
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {COLOR_ROLES.map((role, idx) => {
                  const selected = activeColorRole === role.id;
                  const roleHex = style[role.id] || DEFAULT_STYLE_CONFIG[role.id];
                  const spanFull = idx === COLOR_ROLES.length - 1 && COLOR_ROLES.length % 2 === 1;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      data-testid={`color-role-${role.id}`}
                      aria-pressed={selected}
                      onClick={() => setActiveColorRole(role.id)}
                      className={`flex items-center gap-2 rounded-[var(--radius-control)] border px-2 py-1.5 text-right text-[11px] font-medium transition-colors ${
                        spanFull ? 'col-span-2' : ''
                      } ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-[var(--radius-pill)] border border-[var(--border-strong)]"
                        style={{ backgroundColor: roleHex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{role.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Full-Spectrum Wheel + Brightness + Hex Input */}
            <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
              <FullSpectrumColorPicker
                value={currentRoleColor}
                onChange={handleRoleColorChange}
                label={COLOR_ROLES.find((r) => r.id === activeColorRole)?.label}
                wheelSize={142}
                testIdPrefix="caption-color"
              />
            </div>

            {/* Save Custom Caption Palette */}
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                پالت‌های رنگی شخصی‌سازی‌شده
              </span>
              <form onSubmit={handleSaveCustomPalette} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newPaletteName}
                  onChange={(e) => setNewPaletteName(e.target.value)}
                  placeholder="نام پالت جدید (مثلاً برند من)..."
                  aria-label="نام پالت رنگی سفارشی زیرنویس"
                  data-testid="caption-palette-name-input"
                  className="h-7 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!newPaletteName.trim()}
                  data-testid="save-caption-palette-btn"
                  className="sonic-btn-primary inline-flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-control)] px-2.5 text-[11px] font-medium disabled:opacity-45"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  ذخیره
                </button>
              </form>

              {/* Saved User Palettes */}
              {customPalettes.length > 0 && (
                <div className="space-y-1.5" data-testid="saved-caption-palettes-list">
                  {customPalettes.map((pal) => (
                    <div
                      key={pal.id}
                      className="flex items-center justify-between gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1.5 hover:bg-[var(--bg-hover)]"
                    >
                      <button
                        type="button"
                        onClick={() => applyCaptionPalette(pal)}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right"
                      >
                        <span className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                          {pal.name}
                        </span>
                        <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                          {[pal.activeColor, pal.textColor, pal.emphasisColor, pal.shadowColor].map(
                            (c, i) => (
                              <span
                                key={`${pal.id}-${i}`}
                                className="h-3 w-3 rounded-[var(--radius-pill)] border border-[var(--border-strong)]"
                                style={{ backgroundColor: c }}
                              />
                            )
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`حذف پالت ${pal.name}`}
                        onClick={() => handleDeleteCustomPalette(pal.id)}
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--status-err)]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Built-in Starter Palettes */}
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                {BUILTIN_CAPTION_PALETTES.map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => applyCaptionPalette(pal)}
                    className="flex items-center justify-between gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1.5 text-right hover:bg-[var(--bg-hover)]"
                  >
                    <span className="truncate text-[10.5px] font-medium text-[var(--text-primary)]">
                      {pal.name}
                    </span>
                    <span className="flex shrink-0 items-center -space-x-1" dir="ltr" aria-hidden="true">
                      <span
                        className="h-3 w-3 rounded-[var(--radius-pill)] border border-[var(--bg-surface)]"
                        style={{ backgroundColor: pal.activeColor }}
                      />
                      <span
                        className="h-3 w-3 rounded-[var(--radius-pill)] border border-[var(--bg-surface)]"
                        style={{ backgroundColor: pal.emphasisColor }}
                      />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'shadow' && (
          <div className="space-y-3" data-testid="caption-shadow-tab-content">
            {/* Shadow Modes */}
            <div className="space-y-1.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                حالت سایه زیرنویس
              </span>
              <div
                role="radiogroup"
                aria-label="حالت سایه زیرنویس"
                className="grid grid-cols-2 gap-1.5"
              >
                {SHADOW_PRESETS.map((item, idx) => {
                  const active = (style.shadowPreset ?? 'soft') === item.id;
                  const spanFull = idx === SHADOW_PRESETS.length - 1 && SHADOW_PRESETS.length % 2 === 1;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`shadow-preset-${item.id}`}
                      onClick={() => onChangeStyle({ shadowPreset: item.id })}
                      className={`rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                        spanFull ? 'col-span-2' : ''
                      } ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Shadow Fine-Tuning Sliders */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-shadow-blur" className="text-[var(--text-secondary)]">
                    محوشدگی سایه (Blur)
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.shadowBlur ?? 12}px
                  </span>
                </div>
                <input
                  id="slider-shadow-blur"
                  type="range"
                  min={0}
                  max={36}
                  step={1}
                  value={style.shadowBlur ?? 12}
                  onChange={(e) => onChangeStyle({ shadowBlur: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-shadow-offset" className="text-[var(--text-secondary)]">
                    فاصله سایه (Offset)
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.shadowOffsetY ?? 4}px
                  </span>
                </div>
                <input
                  id="slider-shadow-offset"
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={style.shadowOffsetY ?? 4}
                  onChange={(e) => onChangeStyle({ shadowOffsetY: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-stroke-width" className="text-[var(--text-secondary)]">
                    ضخامت حاشیه (Stroke)
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.strokeWidth}px
                  </span>
                </div>
                <input
                  id="slider-stroke-width"
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={style.strokeWidth}
                  onChange={(e) => onChangeStyle({ strokeWidth: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>
            </div>

            {/* Box Geometry & Layout Sliders */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
              <span className="block px-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                کادر، موقعیت و فاصله‌بندی
              </span>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-box-radius" className="text-[var(--text-secondary)]">
                    گردی گوشه باکس
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.boxRadius ?? 10}px
                  </span>
                </div>
                <input
                  id="slider-box-radius"
                  type="range"
                  min={0}
                  max={28}
                  step={1}
                  value={style.boxRadius ?? 10}
                  onChange={(e) => onChangeStyle({ boxRadius: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-box-opacity" className="text-[var(--text-secondary)]">
                    شفافیت باکس پس‌زمینه
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.boxOpacity ?? 100}%
                  </span>
                </div>
                <input
                  id="slider-box-opacity"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={style.boxOpacity ?? 100}
                  onChange={(e) => onChangeStyle({ boxOpacity: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-box-width" className="text-[var(--text-secondary)]">
                    عرض مجاز کادر متن
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.boxMaxWidthPct ?? 84}%
                  </span>
                </div>
                <input
                  id="slider-box-width"
                  type="range"
                  min={40}
                  max={96}
                  step={2}
                  value={style.boxMaxWidthPct ?? 84}
                  onChange={(e) => onChangeStyle({ boxMaxWidthPct: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-horiz-pos" className="text-[var(--text-secondary)]">
                    موقعیت افقی (X)
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {Math.round(style.horizontalPosition ?? 50)}%
                  </span>
                </div>
                <input
                  id="slider-horiz-pos"
                  type="range"
                  min={12}
                  max={88}
                  step={1}
                  value={Math.round(style.horizontalPosition ?? 50)}
                  onChange={(e) => onChangeStyle({ horizontalPosition: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-line-height" className="text-[var(--text-secondary)]">
                    فاصله خطوط
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {(style.lineHeight ?? 1.52).toFixed(2)}
                  </span>
                </div>
                <input
                  id="slider-line-height"
                  type="range"
                  min={1.1}
                  max={2.0}
                  step={0.05}
                  value={style.lineHeight ?? 1.52}
                  onChange={(e) => onChangeStyle({ lineHeight: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>

              <div className="space-y-1 px-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="slider-letter-spacing" className="text-[var(--text-secondary)]">
                    فاصله حروف
                  </label>
                  <span dir="ltr" className="font-mono-tabular text-[11px] font-medium text-[var(--text-primary)]">
                    {style.letterSpacing ?? 0}px
                  </span>
                </div>
                <input
                  id="slider-letter-spacing"
                  type="range"
                  min={-2}
                  max={8}
                  step={0.5}
                  value={style.letterSpacing ?? 0}
                  onChange={(e) => onChangeStyle({ letterSpacing: Number(e.target.value) })}
                  className="sonic-slider w-full"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
