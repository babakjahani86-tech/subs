import type {
  CustomCaptionPalette,
  CustomUiPalette,
  MotionStyleConfig,
} from '../types/subtitle';
import type { ResolvedTheme } from './theme';

export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

export const CUSTOM_CAPTION_PALETTES_KEY = 'kinetic_studio_custom_caption_palettes_v1';
export const CUSTOM_UI_PALETTES_KEY = 'kinetic_studio_custom_ui_palettes_v1';
export const CUSTOM_UI_ACCENT_HEX_KEY = 'kinetic_studio_custom_ui_accent_hex';

export const DEFAULT_FALLBACK_HEX = '#E11D74';
export const HEX_INPUT_PLACEHOLDER = 'E11D74';

/**
 * Curated starter swatches across the full color spectrum so users can jump
 * anywhere on the wheel in one click or fine-tune with the wheel/hex input.
 */
export const SPECTRUM_QUICK_HEXES: string[] = [
  '#FDF2F8',
  '#FFFFFF',
  '#0B0E14',
  '#F472B6',
  '#E11D74',
  '#E879F9',
  '#A855F7',
  '#6366F1',
  '#38BDF8',
  '#2DD4BF',
  '#22C55E',
  '#FDE047',
  '#F59E0B',
  '#FB7185',
];

export const BUILTIN_CAPTION_PALETTES: CustomCaptionPalette[] = [
  {
    id: 'builtin-rose-studio',
    name: 'رز استودیو',
    textColor: '#FDF2F8',
    activeColor: '#F472B6',
    emphasisColor: '#F43F8E',
    strokeColor: '#070A10',
    shadowColor: '#000000',
  },
  {
    id: 'builtin-cinema-gold',
    name: 'طلایی سینما',
    textColor: '#FFFFFF',
    activeColor: '#FACC15',
    emphasisColor: '#FB923C',
    strokeColor: '#0A0A0A',
    shadowColor: '#000000',
  },
  {
    id: 'builtin-cyber-cyan',
    name: 'فیروزه‌ای نئون',
    textColor: '#F0F9FF',
    activeColor: '#22D3EE',
    emphasisColor: '#C084FC',
    strokeColor: '#020617',
    shadowColor: '#0EA5E9',
  },
  {
    id: 'builtin-emerald-pop',
    name: 'زمردی پویا',
    textColor: '#ECFDF5',
    activeColor: '#34D399',
    emphasisColor: '#FDE047',
    strokeColor: '#052E16',
    shadowColor: '#000000',
  },
];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Normalizes a 3-digit or 6-digit hex string (with or without leading '#')
 * into canonical uppercase '#RRGGBB'. Returns null if invalid.
 */
export function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0] ?? '0';
    const g = cleaned[1] ?? '0';
    const b = cleaned[2] ?? '0';
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toUpperCase();
  }
  return null;
}

export function isValidHex(raw: string): boolean {
  return normalizeHex(raw) !== null;
}

export function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex(hex) ?? DEFAULT_FALLBACK_HEX;
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  return { r, g, b };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = clamp(alpha, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

export function rgbToHsv({ r, g, b }: RgbColor): HsvColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : (delta / max) * 100;
  const v = max * 100;

  return {
    h: Math.round(h) % 360,
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function hsvToRgb({ h, s, v }: HsvColor): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;

  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hn < 60) {
    r1 = c;
    g1 = x;
  } else if (hn < 120) {
    r1 = x;
    g1 = c;
  } else if (hn < 180) {
    g1 = c;
    b1 = x;
  } else if (hn < 240) {
    g1 = x;
    b1 = c;
  } else if (hn < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function hexToHsv(hex: string): HsvColor {
  return rgbToHsv(hexToRgb(hex));
}

export function hsvToHex(hsv: HsvColor): string {
  return rgbToHex(hsvToRgb(hsv));
}

/**
 * Relative luminance (WCAG 2.1) for choosing readable foreground ink on any user-picked color.
 */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (ch: number) => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastingInkHex(backgroundHex: string): string {
  return getRelativeLuminance(backgroundHex) > 0.42 ? '#0B0E14' : '#FFFFFF';
}

export interface DerivedAccentTokens {
  primary: string;
  hover: string;
  soft: string;
  border: string;
  secondary: string;
  textOnAccent: string;
  sonicLow: string;
  sonicMid: string;
  sonicPeak: string;
  sonicPeakSoft: string;
}

/**
 * Derives a complete, WCAG-balanced set of semantic UI accent CSS variables
 * from any arbitrary user-picked Hex color for both Light and Dark themes.
 */
export function deriveThemeAccentTokens(
  hex: string,
  resolvedTheme: ResolvedTheme
): DerivedAccentTokens {
  const safeHex = normalizeHex(hex) ?? DEFAULT_FALLBACK_HEX;
  const hsv = hexToHsv(safeHex);
  const hoverHsv: HsvColor =
    resolvedTheme === 'dark'
      ? { h: hsv.h, s: clamp(hsv.s - 6, 15, 100), v: clamp(hsv.v + 12, 20, 100) }
      : { h: hsv.h, s: clamp(hsv.s + 6, 15, 100), v: clamp(hsv.v - 12, 15, 95) };
  const secondaryHsv: HsvColor = {
    h: (hsv.h + 18) % 360,
    s: clamp(hsv.s - 8, 25, 100),
    v: clamp(hsv.v + 10, 35, 100),
  };
  const peakHsv: HsvColor = {
    h: (hsv.h + 340) % 360,
    s: clamp(hsv.s + 6, 35, 100),
    v: clamp(resolvedTheme === 'dark' ? hsv.v + 10 : hsv.v, 30, 100),
  };

  return {
    primary: safeHex,
    hover: hsvToHex(hoverHsv),
    soft: hexToRgba(safeHex, resolvedTheme === 'dark' ? 0.16 : 0.11),
    border: hexToRgba(safeHex, resolvedTheme === 'dark' ? 0.36 : 0.28),
    secondary: hsvToHex(secondaryHsv),
    textOnAccent: getContrastingInkHex(safeHex),
    sonicLow: hexToRgba(safeHex, resolvedTheme === 'dark' ? 0.38 : 0.26),
    sonicMid: safeHex,
    sonicPeak: hsvToHex(peakHsv),
    sonicPeakSoft: hexToRgba(safeHex, resolvedTheme === 'dark' ? 0.20 : 0.13),
  };
}

/**
 * Draws an interactive HSV Color Wheel (angle = hue, radius = saturation) on a 2D canvas.
 */
export function drawColorWheelCanvas(
  ctx: CanvasRenderingContext2D,
  size: number,
  valuePct: number
): void {
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 2;

  ctx.clearRect(0, 0, size, size);
  const image = ctx.createImageData(size, size);
  const data = image.data;
  const v = clamp(valuePct, 10, 100);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > radius) continue;

      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const hue = (angle + 360) % 360;
      const sat = (dist / radius) * 100;
      const { r, g, b } = hsvToRgb({ h: hue, s: sat, v });
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      // Smooth anti-aliased edge
      const edgeAlpha = dist > radius - 1.2 ? clamp((radius - dist) / 1.2, 0, 1) : 1;
      data[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * Converts a pointer coordinate inside a color wheel of given size into { h, s }.
 */
export function wheelPointToHueSat(
  x: number,
  y: number,
  size: number
): { h: number; s: number } {
  const cx = size / 2;
  const cy = size / 2;
  const radius = Math.max(1, size / 2 - 2);
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return {
    h: Math.round((angle + 360) % 360) % 360,
    s: Math.round((dist / radius) * 100),
  };
}

/**
 * Converts { h, s } into the handle (x, y) pixel position inside a wheel of given size.
 */
export function hueSatToWheelPoint(
  h: number,
  s: number,
  size: number
): { x: number; y: number } {
  const cx = size / 2;
  const cy = size / 2;
  const radius = Math.max(1, size / 2 - 2);
  const rad = (h * Math.PI) / 180;
  const dist = (clamp(s, 0, 100) / 100) * radius;
  return {
    x: cx + Math.cos(rad) * dist,
    y: cy + Math.sin(rad) * dist,
  };
}

/**
 * CSS linear-gradient string for the value (brightness) slider at a given hue & saturation.
 */
export function getValueSliderGradient(h: number, s: number): string {
  const darkHex = hsvToHex({ h, s, v: 5 });
  const brightHex = hsvToHex({ h, s, v: 100 });
  return `linear-gradient(to right, ${darkHex}, ${brightHex})`;
}

/**
 * CSS conic-gradient string for the wheel icon badge (kept out of .tsx for Zero-Hardcode compliance).
 */
export const SPECTRUM_WHEEL_BADGE_BG =
  'conic-gradient(from 0deg, #F43F5E, #F59E0B, #22C55E, #06B6D4, #6366F1, #D946EF, #F43F5E)';

/**
 * Snaps horizontal & vertical percentage coordinates to center guides when within threshold.
 */
export function snapCaptionPosition(
  rawX: number,
  rawY: number,
  snapThresholdPct = 2.2
): {
  horizontalPosition: number;
  verticalPosition: number;
  snappedX: boolean;
  snappedY: boolean;
} {
  let x = clamp(rawX, 12, 88);
  let y = clamp(rawY, 10, 90);
  let snappedX = false;
  let snappedY = false;

  if (Math.abs(x - 50) <= snapThresholdPct) {
    x = 50;
    snappedX = true;
  }
  if (Math.abs(y - 50) <= snapThresholdPct) {
    y = 50;
    snappedY = true;
  }

  return {
    horizontalPosition: Math.round(x * 10) / 10,
    verticalPosition: Math.round(y * 10) / 10,
    snappedX,
    snappedY,
  };
}

/**
 * Calculates updated fontSize from a corner drag delta relative to the box center.
 */
export function computeCornerResizeFontSize(
  initialFontSize: number,
  startDistPx: number,
  currentDistPx: number
): number {
  const ratio = currentDistPx / Math.max(24, startDistPx);
  return Math.round(clamp(initialFontSize * ratio, 28, 120));
}

/**
 * Calculates updated boxMaxWidthPct from a horizontal edge drag.
 */
export function computeSideResizeWidthPct(
  initialWidthPct: number,
  deltaXPx: number,
  stageWidthPx: number,
  side: 'left' | 'right'
): number {
  const signedDelta = side === 'right' ? deltaXPx : -deltaXPx;
  const pctDelta = ((signedDelta * 2) / Math.max(120, stageWidthPx)) * 100;
  return Math.round(clamp(initialWidthPct + pctDelta, 40, 96));
}

export function loadCustomCaptionPalettes(): CustomCaptionPalette[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_CAPTION_PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomCaptionPalette[];
    return Array.isArray(parsed) ? parsed.filter((p) => p && typeof p.id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCustomCaptionPalettes(palettes: CustomCaptionPalette[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_CAPTION_PALETTES_KEY, JSON.stringify(palettes));
  } catch {
    // ignore storage quota errors
  }
}

export function loadCustomUiPalettes(): CustomUiPalette[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_UI_PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomUiPalette[];
    return Array.isArray(parsed) ? parsed.filter((p) => p && typeof p.id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCustomUiPalettes(palettes: CustomUiPalette[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CUSTOM_UI_PALETTES_KEY, JSON.stringify(palettes));
  } catch {
    // ignore storage quota errors
  }
}

export function extractStyleColorBundle(style: MotionStyleConfig): Omit<CustomCaptionPalette, 'id' | 'name'> {
  return {
    textColor: style.textColor,
    activeColor: style.activeColor,
    emphasisColor: style.emphasisColor,
    strokeColor: style.strokeColor,
    shadowColor: style.shadowColor,
  };
}
