import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../utils/theme';

interface ThemeToggleProps {
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
}

const OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'light', label: 'حالت روشن (Daylight Studio)', Icon: Sun },
  { id: 'dark', label: 'حالت تاریک (Midnight Studio)', Icon: Moon },
  { id: 'system', label: 'هماهنگ با سیستم‌عامل', Icon: Monitor },
];

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ preference, onChange }) => {
  return (
    <div
      role="group"
      aria-label="انتخاب تم ظاهری (Ctrl+Shift+T)"
      data-testid="theme-toggle-group"
      title="تغییر تم روشن / تاریک / سیستم (Ctrl+Shift+T)"
      className="inline-flex h-8 shrink-0 items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = preference === id;
        return (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={active}
            data-testid={`theme-btn-${id}`}
            onClick={() => onChange(id)}
            className={`inline-flex h-6.5 w-6.5 items-center justify-center rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] active:scale-95 ${
              active
                ? 'sonic-segment-active text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
};
