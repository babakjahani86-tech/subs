/**
 * Pure, cross-platform filename and save-folder sanitization & preview utilities
 * for Kinetic Studio (Windows 11 + macOS + Linux + Web).
 */

export type ExportConflictPolicy = 'rename' | 'overwrite';

export interface ExportDestinationPreferences {
  customDir: string;
  subfolder: string;
  conflictPolicy: ExportConflictPolicy;
  includeSubtitles: boolean;
}

export const EXPORT_PREFS_STORAGE_KEY = 'kinetic-studio-export-prefs-v1';

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

const KNOWN_EXPORT_EXTENSIONS = /\.(mp4|mov|mkv|webm|srt|ass|vtt|captions\.json|json)$/i;

/**
 * Sanitizes a user-provided export filename (without extension).
 * Preserves Persian/Arabic letters, ZWNJ (\u200C), English letters, digits, spaces, hyphens, and underscores.
 * Strips path separators, Windows-forbidden characters, control chars, and reserved device names.
 */
export function sanitizeExportFilename(rawName: string, fallback = 'kinetic-video'): string {
  const withoutExt = String(rawName || '')
    .trim()
    .replace(KNOWN_EXPORT_EXTENSIONS, '');

  const cleaned = withoutExt
    // Strip control chars and null bytes
    .replace(/[\u0000-\u001F\u007F]/g, '')
    // Replace path separators and Windows-forbidden filename characters with a single dash
    .replace(/[<>:"/\\|?*]+/g, '-')
    // Collapse consecutive dots (prevent ".." sequences)
    .replace(/\.{2,}/g, '.')
    // Collapse whitespace and repeated dashes
    .replace(/\s+/g, ' ')
    .replace(/-{2,}/g, '-')
    // Strip leading/trailing dots, dashes, and whitespace (Windows forbids trailing dots/spaces)
    .replace(/^[\s.-]+|[\s.-]+$/g, '')
    .slice(0, 80)
    .replace(/[\s.-]+$/g, '');

  if (!cleaned) return fallback;

  const baseUpper = cleaned.split('.')[0]?.toUpperCase() || '';
  if (WINDOWS_RESERVED_NAMES.has(baseUpper)) {
    return `${cleaned}-video`;
  }

  return cleaned;
}

/**
 * Sanitizes a relative subfolder path (e.g. "Reels/2026" or "پروژه-اول").
 * Rejects any traversal segments (".", ".."), drive prefixes, or forbidden characters.
 */
export function sanitizeSubfolderPath(rawSubfolder: string): string {
  const normalized = String(rawSubfolder || '')
    .trim()
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\\/g, '/')
    // Strip Windows drive prefix if accidentally typed inside subfolder box
    .replace(/^[a-zA-Z]:/, '');

  if (!normalized) return '';

  const segments = normalized
    .split('/')
    .map((rawSeg) => rawSeg.trim())
    .filter((rawSeg) => {
      if (!rawSeg || rawSeg === '.' || rawSeg === '..' || rawSeg.startsWith('.')) return false;
      return true;
    })
    .map((rawSeg) =>
      rawSeg
        .replace(/[<>:"|?*]+/g, '')
        .replace(/^[\s.]+|[\s.]+$/g, '')
        .slice(0, 48)
    )
    .filter((seg) => {
      if (!seg || seg === '.' || seg === '..') return false;
      if (WINDOWS_RESERVED_NAMES.has(seg.toUpperCase())) return false;
      return true;
    })
    .slice(0, 4);

  return segments.join('/');
}

/**
 * Generates a sensible default filename from the project title or uploaded video name.
 */
export function buildDefaultExportFilename(title: string, videoFileName?: string | null): string {
  if (videoFileName && videoFileName.trim()) {
    const base = sanitizeExportFilename(videoFileName, '');
    if (base && base !== 'kinetic-video') {
      return `${base}-subtitled`;
    }
  }
  const fromTitle = sanitizeExportFilename(title, '');
  if (fromTitle && fromTitle !== 'پروژه-جدید' && fromTitle !== 'پروژه جدید') {
    return fromTitle;
  }
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  return `kinetic-${stamp}`;
}

/**
 * Formats a clean, platform-aware preview string of the final file destination.
 */
export function buildExportPreviewPath(params: {
  baseDir: string;
  subfolder?: string;
  filename: string;
  extension?: string;
}): string {
  const cleanBase = String(params.baseDir || 'output').replace(/[\\/]+$/, '');
  const useBackslash = /^[a-zA-Z]:\\/.test(cleanBase) || cleanBase.includes('\\');
  const sep = useBackslash ? '\\' : '/';
  const safeSub = sanitizeSubfolderPath(params.subfolder || '');
  const safeName = sanitizeExportFilename(params.filename, 'kinetic-video');
  const cleanExt = String(params.extension || 'mp4')
    .replace(/^\./, '')
    .toLowerCase();

  const parts = [cleanBase];
  if (safeSub) {
    parts.push(...safeSub.split('/'));
  }
  parts.push(`${safeName}.${cleanExt}`);
  return parts.join(sep);
}

/**
 * Loads saved export destination preferences from localStorage safely.
 */
export function loadExportDestinationPreferences(): ExportDestinationPreferences {
  const defaults: ExportDestinationPreferences = {
    customDir: '',
    subfolder: '',
    conflictPolicy: 'rename',
    includeSubtitles: false,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(EXPORT_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ExportDestinationPreferences>;
    return {
      customDir: typeof parsed.customDir === 'string' ? parsed.customDir.slice(0, 320) : '',
      subfolder: typeof parsed.subfolder === 'string' ? sanitizeSubfolderPath(parsed.subfolder) : '',
      conflictPolicy: parsed.conflictPolicy === 'overwrite' ? 'overwrite' : 'rename',
      includeSubtitles: Boolean(parsed.includeSubtitles),
    };
  } catch {
    return defaults;
  }
}

export function saveExportDestinationPreferences(prefs: ExportDestinationPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      EXPORT_PREFS_STORAGE_KEY,
      JSON.stringify({
        customDir: prefs.customDir.slice(0, 320),
        subfolder: sanitizeSubfolderPath(prefs.subfolder),
        conflictPolicy: prefs.conflictPolicy === 'overwrite' ? 'overwrite' : 'rename',
        includeSubtitles: Boolean(prefs.includeSubtitles),
      })
    );
  } catch {
    // Ignore quota or storage restriction errors
  }
}
