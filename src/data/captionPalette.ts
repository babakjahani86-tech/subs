export interface CaptionSwatch {
  id: 'rose' | 'berry' | 'magenta' | 'amber' | 'lemon';
  label: string;
  /** Semantic CSS variable for UI swatches (Zero-Hardcode rule in TSX) */
  cssVar: string;
  /** Resolved hex strictly for 2D Canvas / Remotion / ASS subtitle output */
  canvasHex: string;
}

export const CAPTION_SWATCHES: CaptionSwatch[] = [
  { id: 'rose', label: 'صورتی رز', cssVar: 'var(--swatch-rose)', canvasHex: '#F472B6' },
  { id: 'berry', label: 'رزِ بری', cssVar: 'var(--swatch-berry)', canvasHex: '#E11D74' },
  { id: 'magenta', label: 'مگنتا', cssVar: 'var(--swatch-magenta)', canvasHex: '#E879F9' },
  { id: 'amber', label: 'کهربایی', cssVar: 'var(--swatch-amber)', canvasHex: '#F59E0B' },
  { id: 'lemon', label: 'زرد استودیو', cssVar: 'var(--swatch-lemon)', canvasHex: '#FDE047' },
];
