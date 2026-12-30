import React, { useEffect, useRef, useState } from 'react';
import { Palette, Plus, Trash2, X } from 'lucide-react';
import type { CustomUiPalette } from '../types/subtitle';
import type { PinkPaletteId } from '../utils/theme';
import { SPECTRUM_WHEEL_BADGE_BG } from '../utils/colorUtils';
import { FullSpectrumColorPicker } from './ColorPickerPopover';

interface PinkPalettePickerProps {
  palette: PinkPaletteId;
  onChange: (next: PinkPaletteId) => void;
  customAccentHex: string;
  onChangeCustomAccentHex: (hex: string) => void;
  customUiPalettes: CustomUiPalette[];
  onAddCustomUiPalette: (name: string, hex: string) => void;
  onDeleteCustomUiPalette: (id: string) => void;
}

const BUILTIN_PALETTES: Array<{
  id: Exclude<PinkPaletteId, 'custom'>;
  label: string;
  cssVar: string;
}> = [
  { id: 'rose-berry', label: 'پالت رزِ بری', cssVar: 'var(--palette-rose-berry)' },
  { id: 'sakura', label: 'پالت ساکورا', cssVar: 'var(--palette-sakura)' },
  { id: 'velvet-magenta', label: 'پالت مگنتای مخملی', cssVar: 'var(--palette-velvet-magenta)' },
];

export const PinkPalettePicker: React.FC<PinkPalettePickerProps> = ({
  palette,
  onChange,
  customAccentHex,
  onChangeCustomAccentHex,
  customUiPalettes,
  onAddCustomUiPalette,
  onDeleteCustomUiPalette,
}) => {
  const [open, setOpen] = useState(false);
  const [paletteName, setPaletteName] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleSavePalette = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = paletteName.trim();
    if (!trimmed) return;
    onAddCustomUiPalette(trimmed, customAccentHex);
    setPaletteName('');
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <div
        role="radiogroup"
        aria-label="انتخاب پالت رنگ رابط کاربری"
        data-testid="pink-palette-picker"
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5"
      >
        {BUILTIN_PALETTES.map((item) => {
          const active = palette === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={item.label}
              title={item.label}
              data-testid={`palette-opt-${item.id}`}
              onClick={() => onChange(item.id)}
              className={`inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-95 ${
                active
                  ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-surface)] scale-105'
                  : 'opacity-80 hover:opacity-100 hover:scale-105'
              }`}
            >
              <span
                className="h-3.5 w-3.5 rounded-[var(--radius-pill)]"
                style={{ backgroundColor: item.cssVar }}
                aria-hidden="true"
              />
            </button>
          );
        })}

        {/* Full-spectrum Custom UI Color Wheel Trigger */}
        <button
          type="button"
          aria-label="پالت رنگ سفارشی و دایره رنگ"
          aria-expanded={open}
          title="پالت رنگ سفارشی و انتخاب از دایره رنگ"
          data-testid="palette-opt-custom"
          onClick={() => setOpen((prev) => !prev)}
          className={`inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-95 ${
            palette === 'custom' || open
              ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-surface)] scale-105'
              : 'opacity-90 hover:opacity-100 hover:scale-105'
          }`}
        >
          <span
            className="flex h-3.5 w-3.5 items-center justify-center rounded-[var(--radius-pill)]"
            style={{
              background: palette === 'custom' ? customAccentHex : SPECTRUM_WHEEL_BADGE_BG,
            }}
            aria-hidden="true"
          >
            {palette !== 'custom' && (
              <span className="h-1.5 w-1.5 rounded-[var(--radius-pill)] bg-[var(--bg-surface)]" />
            )}
          </span>
        </button>
      </div>

      {/* Floating Full-Spectrum UI Palette Popover */}
      {open && (
        <div
          role="dialog"
          aria-label="پالت رنگی سفارشی استودیو"
          data-testid="custom-ui-palette-popover"
          className="sonic-popover sonic-animate-in absolute left-0 top-10 z-50 w-[264px] rounded-[var(--radius-panel)] p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <div className="flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                رنگ سفارشی استودیو
              </span>
            </div>
            <button
              type="button"
              aria-label="بستن انتخابگر رنگ"
              onClick={() => setOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <FullSpectrumColorPicker
            value={customAccentHex}
            onChange={onChangeCustomAccentHex}
            wheelSize={138}
            testIdPrefix="ui-accent"
          />

          {/* Save current UI accent as a reusable named palette */}
          <form onSubmit={handleSavePalette} className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            <input
              type="text"
              value={paletteName}
              onChange={(e) => setPaletteName(e.target.value)}
              placeholder="نام پالت جدید..."
              aria-label="نام پالت سفارشی رابط کاربری"
              data-testid="ui-palette-name-input"
              className="h-7 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!paletteName.trim()}
              data-testid="save-ui-palette-btn"
              className="sonic-btn-primary inline-flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-control)] px-2.5 text-[11px] font-medium disabled:opacity-45"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              ذخیره
            </button>
          </form>

          {/* Saved Custom UI Palettes */}
          {customUiPalettes.length > 0 && (
            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2" data-testid="saved-ui-palettes-list">
              <span className="block text-[10.5px] font-medium text-[var(--text-secondary)]">
                پالت‌های ذخیره‌شده
              </span>
              <div className="max-h-28 space-y-1 overflow-y-auto">
                {customUiPalettes.map((item) => {
                  const isActive =
                    palette === 'custom' &&
                    customAccentHex.toUpperCase() === item.accentHex.toUpperCase();
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-1.5 rounded-[var(--radius-control)] border px-2 py-1 text-[11px] ${
                        isActive
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onChangeCustomAccentHex(item.accentHex)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-right"
                      >
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-[var(--radius-pill)] border border-[var(--border-subtle)]"
                          style={{ backgroundColor: item.accentHex }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {item.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`حذف پالت ${item.name}`}
                        onClick={() => onDeleteCustomUiPalette(item.id)}
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--status-err)]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
