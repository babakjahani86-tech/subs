import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type PinkPaletteId = 'rose-berry' | 'sakura' | 'velvet-magenta';

export const THEME_STORAGE_KEY = 'kinetic_studio_theme';
export const PINK_PALETTE_STORAGE_KEY = 'kinetic_studio_pink_palette';

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function cycleThemePreference(current: ThemePreference): ThemePreference {
  if (current === 'light') return 'dark';
  if (current === 'dark') return 'system';
  return 'light';
}

export function normalizePinkPalette(raw: string | null | undefined): PinkPaletteId {
  if (raw === 'sakura' || raw === 'velvet-magenta' || raw === 'rose-berry') {
    return raw;
  }
  return 'rose-berry';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // ignore storage restrictions
  }
  return 'light';
}

export function readStoredPinkPalette(): PinkPaletteId {
  if (typeof window === 'undefined') return 'rose-berry';
  try {
    return normalizePinkPalette(localStorage.getItem(PINK_PALETTE_STORAGE_KEY));
  } catch {
    return 'rose-berry';
  }
}

export function applyThemeToDocument(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference, getSystemPrefersDark());
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themePref = preference;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
  }
  return resolved;
}

export function applyPinkPaletteToDocument(palette: PinkPaletteId): PinkPaletteId {
  const safe = normalizePinkPalette(palette);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.pinkPalette = safe;
  }
  return safe;
}

export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredThemePreference);
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(readStoredThemePreference(), getSystemPrefersDark())
  );
  const [pinkPalette, setPinkPaletteState] = useState<PinkPaletteId>(readStoredPinkPalette);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    setResolved(applyThemeToDocument(next));
  }, []);

  const setPinkPalette = useCallback((next: PinkPaletteId) => {
    const safe = normalizePinkPalette(next);
    setPinkPaletteState(safe);
    try {
      localStorage.setItem(PINK_PALETTE_STORAGE_KEY, safe);
    } catch {
      // ignore storage errors
    }
    applyPinkPaletteToDocument(safe);
  }, []);

  const cycleTheme = useCallback(() => {
    setPreferenceState((prev) => {
      const next = cycleThemePreference(prev);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage errors
      }
      setResolved(applyThemeToDocument(next));
      return next;
    });
  }, []);

  // Keep synced with OS color scheme changes when preference === 'system'
  useEffect(() => {
    setResolved(applyThemeToDocument(preference));
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (preference === 'system') {
        setResolved(applyThemeToDocument('system'));
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [preference]);

  useEffect(() => {
    applyPinkPaletteToDocument(pinkPalette);
  }, [pinkPalette]);

  // Global Ctrl+Shift+T keyboard shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        cycleTheme();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cycleTheme]);

  return { preference, resolved, setPreference, cycleTheme, pinkPalette, setPinkPalette };
}
