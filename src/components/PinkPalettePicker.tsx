import React from 'react';
import type { PinkPaletteId } from '../utils/theme';

interface PinkPalettePickerProps {
  palette: PinkPaletteId;
  onChange: (next: PinkPaletteId) => void;
}

const PALETTES: Array<{
  id: PinkPaletteId;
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
}) => {
  return (
    <div
      role="radiogroup"
      aria-label="انتخاب پالت صورتی"
      data-testid="pink-palette-picker"
      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5"
    >
      {PALETTES.map((item) => {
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
                ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-subtle)] scale-105'
                : 'opacity-75 hover:opacity-100 hover:scale-105'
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
    </div>
  );
};
