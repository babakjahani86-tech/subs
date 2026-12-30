import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import type { CustomFontEntry, CustomFontFormat } from '../types/subtitle';
import { resolveConfinedPath } from './security';

export const MAX_CUSTOM_FONT_BYTES = 15 * 1024 * 1024; // 15 MB hard cap
export const CUSTOM_FONT_ID_REGEX = /^font_[a-f0-9]{12}$/;

const REGISTRY_FILENAME = 'registry.json';

const MIME_BY_FORMAT: Record<CustomFontFormat, string> = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff2: 'font/woff2',
};

export class FontRegistryError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'FontRegistryError';
    this.statusCode = statusCode;
  }
}

/**
 * Resolves the persistent user-fonts directory:
 * - Desktop / packaged mode: `%LOCALAPPDATA%\KineticStudio\user-fonts` (or `KINETIC_USER_DATA/user-fonts`)
 * - Local dev / standalone mode: `<appRoot>/user-fonts`
 */
export function resolveUserFontsDir(appRoot: string): string {
  const explicit = process.env.KINETIC_USER_DATA?.trim();
  if (explicit) {
    return path.resolve(explicit, 'user-fonts');
  }
  if (process.env.KINETIC_DESKTOP === '1' && process.env.LOCALAPPDATA) {
    return path.resolve(process.env.LOCALAPPDATA, 'KineticStudio', 'user-fonts');
  }
  return path.resolve(appRoot, 'user-fonts');
}

/**
 * Inspects real binary Magic Bytes to classify valid font containers.
 * Rejects renamed executables (MZ/ELF), ZIPs, SVGs, HTML, and scripts.
 */
export function detectFontFormatByMagicBytes(buf: Buffer): CustomFontFormat | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const b0 = buf[0];
  const b1 = buf[1];
  const b2 = buf[2];
  const b3 = buf[3];

  // TrueType: 00 01 00 00  OR  'true' (74 72 75 65)
  if (
    (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) ||
    (b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65)
  ) {
    return 'ttf';
  }
  // OpenType CFF: 'OTTO' (4F 54 54 4F)
  if (b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f) {
    return 'otf';
  }
  // WOFF2: 'wOF2' (77 4F 46 32)
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x32) {
    return 'woff2';
  }
  return null;
}

/**
 * Strips ASS/CSS control characters, newlines, quotes, and delimiters so a malicious
 * font name inside an uploaded SFNT `name` table can never inject CSS or ASS directives.
 */
export function sanitizeFontFamilyName(raw: string | null | undefined, fallback = 'CustomFont'): string {
  const clean = String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[,;{}'"\\<>`()[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

  if (clean.length > 0) return clean;
  const safeFallback = String(fallback || 'CustomFont')
    .replace(/\.[^.]+$/, '')
    .replace(/[\u0000-\u001F\u007F,;{}'"\\<>`()[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

  return safeFallback.length > 0 ? safeFallback : 'CustomFont';
}

function decodeUtf16Be(slice: Buffer): string {
  const chars: string[] = [];
  const limit = slice.length - (slice.length % 2);
  for (let i = 0; i < limit; i += 2) {
    const code = slice.readUInt16BE(i);
    if (code !== 0) chars.push(String.fromCharCode(code));
  }
  return chars.join('');
}

/**
 * Pure binary SFNT (`ttf`/`otf`) `name` table parser.
 * Extracts Typographic Family Name (nameID 16) or Font Family Name (nameID 1)
 * with full bounds checks so corrupted/crafted font files never throw or over-read.
 */
export function extractSfntFontFamily(buf: Buffer): string | null {
  const fmt = detectFontFormatByMagicBytes(buf);
  if (fmt !== 'ttf' && fmt !== 'otf') return null;
  if (buf.length < 12) return null;

  const numTables = buf.readUInt16BE(4);
  if (numTables === 0 || numTables > 128) return null;
  if (12 + numTables * 16 > buf.length) return null;

  let nameTableOffset = 0;
  let nameTableLength = 0;
  for (let i = 0; i < numTables; i++) {
    const recOffset = 12 + i * 16;
    const tag = buf.subarray(recOffset, recOffset + 4).toString('ascii');
    if (tag === 'name') {
      nameTableOffset = buf.readUInt32BE(recOffset + 8);
      nameTableLength = buf.readUInt32BE(recOffset + 12);
      break;
    }
  }

  if (
    nameTableOffset === 0 ||
    nameTableLength < 6 ||
    nameTableOffset + nameTableLength > buf.length
  ) {
    return null;
  }

  const count = buf.readUInt16BE(nameTableOffset + 2);
  const stringStorageOffset = buf.readUInt16BE(nameTableOffset + 4);
  const storageBase = nameTableOffset + stringStorageOffset;
  if (storageBase >= buf.length) return null;

  let preferredTypographic: string | null = null; // nameID 16
  let fallbackFamily: string | null = null; // nameID 1

  const maxRecords = Math.min(count, 256);
  for (let i = 0; i < maxRecords; i++) {
    const rOff = nameTableOffset + 6 + i * 12;
    if (rOff + 12 > nameTableOffset + nameTableLength) break;

    const platformID = buf.readUInt16BE(rOff);
    const nameID = buf.readUInt16BE(rOff + 6);
    if (nameID !== 1 && nameID !== 16) continue;

    const length = buf.readUInt16BE(rOff + 8);
    const offset = buf.readUInt16BE(rOff + 10);
    const strStart = storageBase + offset;
    const strEnd = strStart + length;
    if (length === 0 || strEnd > buf.length || strEnd > nameTableOffset + nameTableLength) {
      continue;
    }

    const rawSlice = buf.subarray(strStart, strEnd);
    let decoded = '';
    if (platformID === 3 || platformID === 0) {
      decoded = decodeUtf16Be(rawSlice);
    } else if (platformID === 1) {
      decoded = rawSlice.toString('latin1');
    } else {
      continue;
    }

    const cleaned = sanitizeFontFamilyName(decoded, '');
    if (!cleaned || cleaned === 'CustomFont') continue;

    if (nameID === 16) {
      preferredTypographic = cleaned;
      if (platformID === 3) break;
    } else if (nameID === 1 && !fallbackFamily) {
      fallbackFamily = cleaned;
    }
  }

  return preferredTypographic || fallbackFamily;
}

function readRegistryFile(fontsDir: string): CustomFontEntry[] {
  const regPath = resolveConfinedPath(fontsDir, REGISTRY_FILENAME);
  if (!fs.existsSync(regPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(regPath, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomFontEntry =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            CUSTOM_FONT_ID_REGEX.test(item.id) &&
            typeof item.storedFilename === 'string' &&
            typeof item.fontFamily === 'string'
        )
    );
  } catch {
    return [];
  }
}

function writeRegistryFile(fontsDir: string, entries: CustomFontEntry[]): void {
  fs.mkdirSync(fontsDir, { recursive: true });
  const regPath = resolveConfinedPath(fontsDir, REGISTRY_FILENAME);
  const tmpPath = resolveConfinedPath(fontsDir, `${REGISTRY_FILENAME}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(entries, null, 2), 'utf8');
  fs.renameSync(tmpPath, regPath);
}

export function listCustomFonts(fontsDir: string): CustomFontEntry[] {
  if (!fs.existsSync(fontsDir)) return [];
  const entries = readRegistryFile(fontsDir);
  return entries.filter((entry) => {
    try {
      const target = resolveConfinedPath(fontsDir, entry.storedFilename);
      return fs.existsSync(target);
    } catch {
      return false;
    }
  });
}

export function registerCustomFontFromBuffer(
  fontsDir: string,
  buffer: Buffer,
  originalFilename: string
): CustomFontEntry {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new FontRegistryError(400, 'فایل فونت خالی است.');
  }
  if (buffer.length > MAX_CUSTOM_FONT_BYTES) {
    throw new FontRegistryError(413, 'حجم فونت نباید بیشتر از ۱۵ مگابایت باشد.');
  }

  const format = detectFontFormatByMagicBytes(buffer);
  if (!format) {
    throw new FontRegistryError(
      400,
      'ساختار باینری فایل معتبر نیست. فقط فونت‌های واقعی .ttf، .otf و .woff2 مجاز هستند.'
    );
  }

  const safeOriginal = path.basename(String(originalFilename || `custom.${format}`)).slice(0, 120);
  const extractedFamily = format === 'woff2' ? null : extractSfntFontFamily(buffer);
  const fontFamily = sanitizeFontFamilyName(extractedFamily, safeOriginal);

  fs.mkdirSync(fontsDir, { recursive: true });
  const id = `font_${crypto.randomBytes(6).toString('hex')}`;
  const storedFilename = `${id}.${format}`;
  const targetPath = resolveConfinedPath(fontsDir, storedFilename);
  fs.writeFileSync(targetPath, buffer);

  const entry: CustomFontEntry = {
    id,
    fontFamily,
    displayName: fontFamily,
    originalFilename: safeOriginal,
    storedFilename,
    format,
    sizeBytes: buffer.length,
    uploadedAt: new Date().toISOString(),
    ffmpegSupported: format === 'ttf' || format === 'otf',
  };

  const current = listCustomFonts(fontsDir);
  writeRegistryFile(fontsDir, [entry, ...current]);
  return entry;
}

/**
 * Streams an incoming HTTP request body directly to a confined temporary file on disk
 * with a strict 15MB ceiling (no unbounded RAM buffering), validates Magic Bytes,
 * extracts the real SFNT font family, and registers the font atomically.
 */
export async function registerCustomFontFromStream(
  fontsDir: string,
  stream: Readable,
  originalFilename: string
): Promise<CustomFontEntry> {
  fs.mkdirSync(fontsDir, { recursive: true });
  const tmpName = `upload_${crypto.randomBytes(8).toString('hex')}.tmp`;
  const tmpPath = resolveConfinedPath(fontsDir, tmpName);

  let totalBytes = 0;
  let exceededLimit = false;

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      const ws = fs.createWriteStream(tmpPath, { flags: 'wx' });

      const fail = (err: Error) => {
        ws.destroy();
        rejectPromise(err);
      };

      stream.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_CUSTOM_FONT_BYTES) {
          exceededLimit = true;
          stream.destroy();
          ws.destroy();
          rejectPromise(
            new FontRegistryError(413, 'حجم فونت نباید بیشتر از ۱۵ مگابایت باشد.')
          );
          return;
        }
        if (!ws.write(chunk)) {
          stream.pause();
          ws.once('drain', () => stream.resume());
        }
      });

      stream.on('end', () => {
        if (!exceededLimit) {
          ws.end();
        }
      });

      stream.on('error', (err) => fail(err));
      ws.on('error', (err) => fail(err));
      ws.on('finish', () => resolvePromise());
    });

    if (totalBytes === 0) {
      throw new FontRegistryError(400, 'فایل فونت خالی است.');
    }

    const buffer = fs.readFileSync(tmpPath);
    const format = detectFontFormatByMagicBytes(buffer);
    if (!format) {
      throw new FontRegistryError(
        400,
        'ساختار باینری فایل معتبر نیست. فقط فونت‌های واقعی .ttf، .otf و .woff2 مجاز هستند.'
      );
    }

    const safeOriginal = path.basename(String(originalFilename || `custom.${format}`)).slice(0, 120);
    const extractedFamily = format === 'woff2' ? null : extractSfntFontFamily(buffer);
    const fontFamily = sanitizeFontFamilyName(extractedFamily, safeOriginal);

    const id = `font_${crypto.randomBytes(6).toString('hex')}`;
    const storedFilename = `${id}.${format}`;
    const finalPath = resolveConfinedPath(fontsDir, storedFilename);
    fs.renameSync(tmpPath, finalPath);

    const entry: CustomFontEntry = {
      id,
      fontFamily,
      displayName: fontFamily,
      originalFilename: safeOriginal,
      storedFilename,
      format,
      sizeBytes: totalBytes,
      uploadedAt: new Date().toISOString(),
      ffmpegSupported: format === 'ttf' || format === 'otf',
    };

    const current = listCustomFonts(fontsDir);
    writeRegistryFile(fontsDir, [entry, ...current]);
    return entry;
  } finally {
    if (fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
    }
  }
}

export function getCustomFontFile(
  fontsDir: string,
  fontId: string
): { entry: CustomFontEntry; filePath: string; mimeType: string } | null {
  if (!CUSTOM_FONT_ID_REGEX.test(fontId)) return null;
  const entries = listCustomFonts(fontsDir);
  const entry = entries.find((item) => item.id === fontId);
  if (!entry) return null;

  const filePath = resolveConfinedPath(fontsDir, entry.storedFilename);
  if (!fs.existsSync(filePath)) return null;

  return {
    entry,
    filePath,
    mimeType: MIME_BY_FORMAT[entry.format] || 'application/octet-stream',
  };
}

export function deleteCustomFont(fontsDir: string, fontId: string): boolean {
  if (!CUSTOM_FONT_ID_REGEX.test(fontId)) {
    throw new FontRegistryError(400, 'شناسه فونت معتبر نیست.');
  }
  const current = listCustomFonts(fontsDir);
  const target = current.find((item) => item.id === fontId);
  if (!target) return false;

  const filePath = resolveConfinedPath(fontsDir, target.storedFilename);
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
  const next = current.filter((item) => item.id !== fontId);
  writeRegistryFile(fontsDir, next);
  return true;
}
