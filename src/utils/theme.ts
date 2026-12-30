import { useCallback, useEffect, useState } from 'react';
import type { CustomUiPalette } from '../types/subtitle';
import {
  CUSTOM_UI_ACCENT_HEX_KEY,
  DEFAULT_FALLBACK_HEX,
  deriveThemeAccentTokens,
  loadCustomUiPalettes,
  normalizeHex,
  saveCustomUiPalettes,
} from './colorUtils';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type PinkPaletteId = 'rose-berry' | 'sakura' | 'velvet-magenta' | 'custom';

export const THEME_STORAGE_KEY = 'kinetic_studio_theme';
export const PINK_PALETTE_STORAGE_KEY = 'kinetic_studio_pink_palette';

const OVERRIDE_CSS_PROPS = [
  '--accent-primary',
  '--accent-primary-hover',
  '--accent-soft',
  '--accent-border',
  '--accent-secondary',
  '--text-on-accent',
  '--sonic-low',
  '--sonic-mid',
  '--sonic-peak',
  '--sonic-peak-soft',
] as const;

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
  if (
    raw === 'sakura' ||
    raw === 'velvet-magenta' ||
    raw === 'rose-berry' ||
    raw === 'custom'
  ) {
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

export function readStoredCustomAccentHex(): string {
  if (typeof window === 'undefined') return DEFAULT_FALLBACK_HEX;
  try {
    return normalizeHex(localStorage.getItem(CUSTOM_UI_ACCENT_HEX_KEY) ?? '') ?? DEFAULT_FALLBACK_HEX;
  } catch {
    return DEFAULT_FALLBACK_HEX;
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

export function applyPinkPaletteToDocument(
  palette: PinkPaletteId,
  customAccentHex?: string,
  resolvedTheme: ResolvedTheme = 'light'
): PinkPaletteId {
  const safe = normalizePinkPalette(palette);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.pinkPalette = safe;

    if (safe === 'custom') {
      const tokens = deriveThemeAccentTokens(customAccentHex ?? DEFAULT_FALLBACK_HEX, resolvedTheme);
      root.style.setProperty('--accent-primary', tokens.primary);
      root.style.setProperty('--accent-primary-hover', tokens.hover);
      root.style.setProperty('--accent-soft', tokens.soft);
      root.style.setProperty('--accent-border', tokens.border);
      root.style.setProperty('--accent-secondary', tokens.secondary);
      root.style.setProperty('--text-on-accent', tokens.textOnAccent);
      root.style.setProperty('--sonic-low', tokens.sonicLow);
      root.style.setProperty('--sonic-mid', tokens.sonicMid);
      root.style.setProperty('--sonic-peak', tokens.sonicPeak);
      root.style.setProperty('--sonic-peak-soft', tokens.sonicPeakSoft);
    } else {
      for (const prop of OVERRIDE_CSS_PROPS) {
        root.style.removeProperty(prop);
      }
    }
  }
  return safe;
}

export function useTheme() {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredThemePreference);
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(readStoredThemePreference(), getSystemPrefersDark())
  );
  const [pinkPalette, setPinkPaletteState] = useState<PinkPaletteId>(readStoredPinkPalette);
  const [customAccentHex, setCustomAccentHexState] = useState<string>(readStoredCustomAccentHex);
  const [customUiPalettes, setCustomUiPalettes] = useState<CustomUiPalette[]>(loadCustomUiPalettes);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    setResolved(applyThemeToDocument(next));
  }, []);

  const setPinkPalette = useCallback(
    (next: PinkPaletteId) => {
      const safe = normalizePinkPalette(next);
      setPinkPaletteState(safe);
      try {
        localStorage.setItem(PINK_PALETTE_STORAGE_KEY, safe);
      } catch {
        // ignore storage errors
      }
      applyPinkPaletteToDocument(safe, customAccentHex, resolved);
    },
    [customAccentHex, resolved]
  );

  const setCustomAccentHex = useCallback(
    (hex: string) => {
      const norm = normalizeHex(hex);
      if (!norm) return;
      setCustomAccentHexState(norm);
      setPinkPaletteState('custom');
      try {
        localStorage.setItem(CUSTOM_UI_ACCENT_HEX_KEY, norm);
        localStorage.setItem(PINK_PALETTE_STORAGE_KEY, 'custom');
      } catch {
        // ignore storage errors
      }
      applyPinkPaletteToDocument('custom', norm, resolved);
    },
    [resolved]
  );

  const addCustomUiPalette = useCallback((name: string, accentHex: string) => {
    const norm = normalizeHex(accentHex);
    const trimmed = name.trim();
    if (!norm || !trimmed) return;
    const entry: CustomUiPalette = {
      id: `ui-pal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      accentHex: norm,
    };
    setCustomUiPalettes((prev) => {
      const next = [entry, ...prev].slice(0, 16);
      saveCustomUiPalettes(next);
      return next;
    });
  }, []);

  const deleteCustomUiPalette = useCallback((id: string) => {
    setCustomUiPalettes((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomUiPalettes(next);
      return next;
    });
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
    applyPinkPaletteToDocument(pinkPalette, customAccentHex, resolved);
  }, [pinkPalette, customAccentHex, resolved]);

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

  return {
    preference,
    resolved,
    setPreference,
    cycleTheme,
    pinkPalette,
    setPinkPalette,
    customAccentHex,
    setCustomAccentHex,
    customUiPalettes,
    addCustomUiPalette,
    deleteCustomUiPalette,
  };
}
