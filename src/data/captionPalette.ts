export interface CaptionSwatch {
  id: 'cobalt' | 'amber' | 'peak' | 'mid' | 'lemon';
  label: string;
  /** Semantic CSS variable for UI swatches (Zero-Hardcode rule in TSX) */
  cssVar: string;
  /** Resolved hex strictly for 2D Canvas / Remotion / ASS subtitle output */
  canvasHex: string;
}

export const CAPTION_SWATCHES: CaptionSwatch[] = [
  { id: 'cobalt', label: 'آبی صوتی', cssVar: 'var(--swatch-cobalt)', canvasHex: '#2B5BFF' },
  { id: 'amber', label: 'کهربایی', cssVar: 'var(--swatch-amber)', canvasHex: '#F59E0B' },
  { id: 'peak', label: 'مرجانی پیک', cssVar: 'var(--swatch-peak)', canvasHex: '#FF4D2E' },
  { id: 'mid', label: 'سبزآبی آکوستیک', cssVar: 'var(--swatch-mid)', canvasHex: '#00A896' },
  { id: 'lemon', label: 'زرد استودیو', cssVar: 'var(--swatch-lemon)', canvasHex: '#EAB308' },
];
