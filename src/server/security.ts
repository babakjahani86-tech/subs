import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const ALLOWED_VIDEO_EXTENSIONS = new Set(['mp4', 'mov', 'mkv', 'webm', 'm4v']);
export const ALLOWED_AUDIO_EXTENSIONS = new Set(['wav', 'mp3', 'm4a', 'ogg', 'flac', 'aac']);

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Constant-time verification of the 256-bit X-Kinetic-Token header.
 */
export function verifyApiToken(
  provided: string | string[] | undefined,
  expected: string
): boolean {
  if (!expected || expected.length < 32) return false;
  const raw = Array.isArray(provided) ? provided[0] : provided;
  if (!raw || typeof raw !== 'string') return false;
  const a = Buffer.from(raw.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Prevents DNS Rebinding and cross-network attacks by restricting Host headers
 * strictly to loopback addresses (or the configured preview APP_URL host when
 * not running inside the locked Electron desktop shell).
 */
export function isAllowedHostHeader(
  hostHeader: string | undefined,
  options: { desktopOnly?: boolean; appUrl?: string } = {}
): boolean {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  const normalized = hostHeader.trim().toLowerCase();

  // Strictly match loopback hostnames with optional port
  if (
    /^127\.0\.0\.1(:\d{1,5})?$/.test(normalized) ||
    /^localhost(:\d{1,5})?$/.test(normalized) ||
    /^\[::1\](:\d{1,5})?$/.test(normalized)
  ) {
    return true;
  }

  // In non-desktop hosted preview mode, allow the exact configured APP_URL host
  if (!options.desktopOnly && options.appUrl) {
    try {
      const expectedHost = new URL(options.appUrl).host.toLowerCase();
      if (expectedHost && normalized === expectedHost) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Validates Origin headers for strict same-origin / loopback CORS protection.
 */
export function isAllowedOriginHeader(
  originHeader: string | undefined,
  options: { desktopOnly?: boolean; appUrl?: string } = {}
): boolean {
  if (!originHeader) return true;
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return isAllowedHostHeader(parsed.host, options);
  } catch {
    return false;
  }
}

/**
 * Confines any untrusted relative or absolute path strictly inside `baseDir`.
 * Rejects null bytes, `..` traversal, and symlink escapes.
 */
export function resolveConfinedPath(baseDir: string, untrustedPath: string): string {
  if (!untrustedPath || typeof untrustedPath !== 'string' || untrustedPath.includes('\0')) {
    throw new Error('مسیر فایل نامعتبر است.');
  }

  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, untrustedPath);

  if (candidate !== resolvedBase && !candidate.startsWith(resolvedBase + path.sep)) {
    throw new Error('دسترسی به مسیر خارج از پوشه مجاز مسدود شد.');
  }

  // Defeat symlink escapes when target or parent already exists on disk
  if (fs.existsSync(resolvedBase)) {
    const realBase = fs.realpathSync(resolvedBase);
    if (fs.existsSync(candidate)) {
      const realCandidate = fs.realpathSync(candidate);
      if (realCandidate !== realBase && !realCandidate.startsWith(realBase + path.sep)) {
        throw new Error('لینک نمادین خارج از پوشه مجاز مسدود شد.');
      }
    }
  }

  return candidate;
}

/**
 * Allowlist check for uploaded media extensions (blocks executable/script files).
 */
export function isAllowedMediaExtension(
  ext: string | undefined,
  kind: 'video' | 'audio' | 'media' = 'media'
): boolean {
  if (!ext || typeof ext !== 'string') return false;
  const clean = ext.replace(/^\./, '').trim().toLowerCase();
  if (!/^[a-z0-9]{2,5}$/.test(clean)) return false;
  if (kind === 'video') return ALLOWED_VIDEO_EXTENSIONS.has(clean);
  if (kind === 'audio') return ALLOWED_AUDIO_EXTENSIONS.has(clean);
  return ALLOWED_VIDEO_EXTENSIONS.has(clean) || ALLOWED_AUDIO_EXTENSIONS.has(clean);
}

export interface MediaProbeResult {
  valid: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  durationSec: number;
  formatName: string;
  error?: string;
}

/**
 * Verifies an uploaded media file using `ffprobe` (shell: false) before processing.
 */
export async function verifyMediaWithFfprobe(
  filePath: string,
  ffprobeBin = process.env.FFPROBE_BIN?.trim() || 'ffprobe'
): Promise<MediaProbeResult> {
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      {
        timeout: 10_000,
        maxBuffer: 2 * 1024 * 1024,
        shell: false,
      }
    );

    const parsed = JSON.parse(stdout || '{}') as {
      format?: { duration?: string; format_name?: string };
      streams?: Array<{ codec_type?: string }>;
    };
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const hasVideo = streams.some((s) => s.codec_type === 'video');
    const hasAudio = streams.some((s) => s.codec_type === 'audio');
    const durationSec = Number.parseFloat(parsed.format?.duration || '0') || 0;
    const formatName = parsed.format?.format_name || '';

    if (!hasVideo && !hasAudio) {
      return {
        valid: false,
        hasVideo: false,
        hasAudio: false,
        durationSec: 0,
        formatName,
        error: 'فایل ارسال‌شده فاقد استریم معتبر صوتی یا ویدیویی است.',
      };
    }

    return {
      valid: true,
      hasVideo,
      hasAudio,
      durationSec,
      formatName,
    };
  } catch (err) {
    return {
      valid: false,
      hasVideo: false,
      hasAudio: false,
      durationSec: 0,
      formatName: '',
      error: err instanceof Error ? err.message : 'اعتبارسنجی فایل با ffprobe ناموفق بود.',
    };
  }
}

/**
 * Verifies SHA-256 hex digest of downloaded binary payloads before extraction/execution.
 */
export function verifySha256Buffer(data: Buffer, expectedSha256Hex: string): boolean {
  const cleanExpected = expectedSha256Hex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanExpected)) return false;
  const actual = crypto.createHash('sha256').update(data).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(cleanExpected, 'utf8'));
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '::1' || lower.endsWith('.local')) return true;

  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 0) return true;
  }
  if (ipType === 6) {
    if (lower === '::1' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

/**
 * Validates outbound download URLs (HTTPS only, blocks loopback/private SSRF targets,
 * and enforces optional official domain allowlist).
 */
export function validateHttpsDownloadUrl(
  rawUrl: string,
  allowedHosts?: string[]
): { ok: boolean; url?: URL; error?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'فقط آدرس‌های امن HTTPS برای دانلود مجاز هستند.' };
    }
    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return { ok: false, error: 'دانلود از آدرس‌های داخلی یا لوکال مسدود است.' };
    }
    if (allowedHosts && allowedHosts.length > 0) {
      const host = parsed.hostname.toLowerCase();
      const matched = allowedHosts.some(
        (allowed) => host === allowed.toLowerCase() || host.endsWith(`.${allowed.toLowerCase()}`)
      );
      if (!matched) {
        return { ok: false, error: `دامنه ${host} در فهرست رسمی مجاز نیست.` };
      }
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'فرمت آدرس دانلود نامعتبر است.' };
  }
}

/**
 * Builds strict Content-Security-Policy header for Electron desktop and production web builds.
 */
export function buildStrictCspHeader(options: { isProd: boolean; desktopMode: boolean }): string {
  const scriptSrc = options.isProd || options.desktopMode
    ? "'self'"
    : "'self' 'unsafe-inline' 'unsafe-eval'";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    options.desktopMode ? "frame-ancestors 'none'" : '',
  ]
    .filter(Boolean)
    .join('; ');
}
