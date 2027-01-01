import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  sanitizeExportFilename,
  sanitizeSubfolderPath,
  type ExportConflictPolicy,
} from '../utils/exportPath';
import { resolveConfinedPath } from './security';

export interface OutputRootContext {
  userDataRoot: string;
  appRoot: string;
  isDesktop: boolean;
  platform?: NodeJS.Platform;
  homeDir?: string;
}

export interface SafeOutputResolution {
  targetDir: string;
  defaultOutputRoot: string;
  usedCustomDir: boolean;
  subfolder: string;
}

const FORBIDDEN_POSIX_PREFIXES = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib64',
  '/boot',
  '/dev',
  '/proc',
  '/sys',
  '/System',
  '/Library',
  '/Applications',
];

const FORBIDDEN_WIN_ROOTS = [
  '\\windows',
  '\\program files',
  '\\program files (x86)',
  '\\programdata',
  '\\$recycle.bin',
  '\\system volume information',
];

/**
 * Resolves the principled default user-visible output directory:
 * - On Desktop (Windows/macOS/Linux): `<Home>/Videos/KineticStudio` if `<Home>/Videos` exists,
 *   otherwise `<USER_DATA_ROOT>/output`.
 * - In Web/Dev server mode: `<USER_DATA_ROOT>/output`.
 */
export function resolveDefaultOutputRoot(ctx: OutputRootContext): string {
  const platform = ctx.platform ?? process.platform;
  const fallback = path.resolve(ctx.userDataRoot, 'output');
  if (!ctx.isDesktop) {
    return fallback;
  }

  const home = ctx.homeDir ?? os.homedir();
  if (home) {
    const videosFolder = path.join(home, platform === 'darwin' ? 'Movies' : 'Videos');
    if (fs.existsSync(videosFolder)) {
      return path.join(videosFolder, 'KineticStudio');
    }
  }
  return fallback;
}

/**
 * Returns true if `candidateDir` points to an OS system directory or protected application code directory.
 */
export function isForbiddenSystemDirectory(
  candidateDir: string,
  appRoot: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const isWinStyle = platform === 'win32' || /^[a-zA-Z]:[\\/]/.test(candidateDir);

  if (isWinStyle) {
    const winNorm = path.win32.resolve(candidateDir);
    const parsedWin = path.win32.parse(winNorm);
    if (winNorm === parsedWin.root) {
      return true;
    }
    const withoutDrive = winNorm.toLowerCase().replace(/^[a-z]:/, '');
    for (const prefix of FORBIDDEN_WIN_ROOTS) {
      if (withoutDrive === prefix || withoutDrive.startsWith(`${prefix}\\`)) {
        return true;
      }
    }
  } else {
    const normalized = path.resolve(candidateDir);
    const parsed = path.parse(normalized);
    if (normalized === parsed.root) {
      return true;
    }
    for (const prefix of FORBIDDEN_POSIX_PREFIXES) {
      if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
        return true;
      }
    }
  }

  const normalized = path.resolve(candidateDir);

  // Block writing inside internal application code/build directories (allow only appRoot/output)
  const resolvedApp = path.resolve(appRoot);
  const protectedAppDirs = [
    'src',
    'desktop',
    'scripts',
    'installer',
    'asr-engine',
    'motion-studio',
    'dist',
    'dist-server',
    'node_modules',
    'public',
    '.git',
    '.github',
  ];
  for (const sub of protectedAppDirs) {
    const blocked = path.join(resolvedApp, sub);
    if (normalized === blocked || normalized.startsWith(blocked + path.sep)) {
      return true;
    }
  }

  return false;
}

/**
 * Safely resolves the target output directory:
 * - Rejects null bytes, UNC network shares (`\\server\share`), `..` segments, and OS/app system dirs.
 * - In Web mode (`!isDesktop`): strictly confines writes inside `defaultOutputRoot` (supports subfolders).
 * - In Desktop mode (`isDesktop`): allows any user-chosen local absolute directory (outside system/app dirs)
 *   plus optional sanitized subfolder, verifying `realpathSync` against symlink escapes.
 */
export function resolveSafeOutputDirectory(params: {
  ctx: OutputRootContext;
  requestedDir?: string;
  subfolder?: string;
}): SafeOutputResolution {
  const platform = params.ctx.platform ?? process.platform;
  const defaultOutputRoot = resolveDefaultOutputRoot(params.ctx);
  const cleanSubfolder = sanitizeSubfolderPath(params.subfolder || '');
  const rawReqDir = String(params.requestedDir || '').trim();

  if (rawReqDir.includes('\0') || (params.subfolder || '').includes('\0')) {
    throw new Error('مسیر پوشه ذخیره نامعتبر است.');
  }

  // Reject UNC network paths (\\server\share or //server/share)
  if (/^(\\\\|\/\/)/.test(rawReqDir)) {
    throw new Error('ذخیره مستقیم در مسیرهای شبکه‌ای UNC مجاز نیست؛ لطفاً یک پوشه محلی انتخاب کنید.');
  }

  let baseDir = defaultOutputRoot;
  let usedCustomDir = false;

  if (rawReqDir) {
    // Reject explicit parent traversal in requestedDir
    const rawSegments = rawReqDir.split(/[\\/]+/);
    if (rawSegments.includes('..')) {
      throw new Error('استفاده از مسیر بازگشتی (..) در پوشه ذخیره مجاز نیست.');
    }

    const isAbs = path.isAbsolute(rawReqDir) || /^[a-zA-Z]:[\\/]/.test(rawReqDir);
    if (!params.ctx.isDesktop) {
      // In web/dev mode, only allow paths strictly confined inside defaultOutputRoot
      if (isAbs) {
        baseDir = resolveConfinedPath(defaultOutputRoot, rawReqDir);
      } else {
        baseDir = resolveConfinedPath(defaultOutputRoot, rawReqDir);
      }
      usedCustomDir = baseDir !== defaultOutputRoot;
    } else {
      // In Electron Desktop mode, allow user-chosen absolute local directories outside system/app dirs
      const candidate = isAbs
        ? path.resolve(rawReqDir)
        : resolveConfinedPath(defaultOutputRoot, rawReqDir);

      if (isForbiddenSystemDirectory(candidate, params.ctx.appRoot, platform)) {
        throw new Error('ذخیره در پوشه‌های سیستمی ویندوز یا کد برنامه مجاز نیست.');
      }

      // Check realpath when directory (or nearest existing ancestor) exists to block symlink escape into system dirs
      let probe = candidate;
      while (!fs.existsSync(probe)) {
        const parent = path.dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
      if (fs.existsSync(probe)) {
        const realProbe = fs.realpathSync(probe);
        if (isForbiddenSystemDirectory(realProbe, params.ctx.appRoot, platform)) {
          throw new Error('لینک نمادین به پوشه سیستمی مسدود شد.');
        }
      }

      baseDir = candidate;
      usedCustomDir = baseDir !== defaultOutputRoot;
    }
  }

  const targetDir = cleanSubfolder
    ? resolveConfinedPath(baseDir, cleanSubfolder)
    : baseDir;

  // Final guard against system directories after combining subfolder
  if (isForbiddenSystemDirectory(targetDir, params.ctx.appRoot, platform)) {
    throw new Error('مسیر نهایی ذخیره مجاز نیست.');
  }

  return {
    targetDir,
    defaultOutputRoot,
    usedCustomDir,
    subfolder: cleanSubfolder,
  };
}

/**
 * Resolves a final confined file path inside `targetDir` with collision-safe auto-numbering (`rename`)
 * or explicit overwrite (`overwrite`).
 */
export function resolveUniqueOutputFile(
  targetDir: string,
  rawFilename: string,
  extension: string,
  conflictPolicy: ExportConflictPolicy = 'rename'
): { filePath: string; fileName: string; renamedFromCollision: boolean } {
  const safeBase = sanitizeExportFilename(rawFilename, 'kinetic-video');
  const cleanExt = String(extension || 'mp4')
    .replace(/^\./, '')
    .toLowerCase();

  if (!/^[a-z0-9]+(\.[a-z0-9]+)?$/.test(cleanExt)) {
    throw new Error('پسوند فایل خروجی مجاز نیست.');
  }

  const firstName = `${safeBase}.${cleanExt}`;
  const firstPath = resolveConfinedPath(targetDir, firstName);

  if (conflictPolicy === 'overwrite' || !fs.existsSync(firstPath)) {
    return {
      filePath: firstPath,
      fileName: firstName,
      renamedFromCollision: false,
    };
  }

  for (let i = 1; i <= 999; i += 1) {
    const numberedName = `${safeBase} (${i}).${cleanExt}`;
    const numberedPath = resolveConfinedPath(targetDir, numberedName);
    if (!fs.existsSync(numberedPath)) {
      return {
        filePath: numberedPath,
        fileName: numberedName,
        renamedFromCollision: true,
      };
    }
  }

  const stampName = `${safeBase}-${Date.now()}.${cleanExt}`;
  return {
    filePath: resolveConfinedPath(targetDir, stampName),
    fileName: stampName,
    renamedFromCollision: true,
  };
}

/**
 * Lists clean, user-visible top-level subfolders inside `defaultOutputRoot`
 * (excluding hidden internal directories like `.jobs` and `.uploads`).
 */
export function listSavedOutputSubfolders(defaultOutputRoot: string): string[] {
  if (!fs.existsSync(defaultOutputRoot)) return [];
  try {
    return fs
      .readdirSync(defaultOutputRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, 'fa'))
      .slice(0, 24);
  } catch {
    return [];
  }
}

/**
 * Builds an RFC 5987 Content-Disposition header supporting both ASCII fallback and full UTF-8 Persian filenames.
 */
export function buildSafeContentDisposition(fileName: string): string {
  const safeBase = fileName.replace(/[\r\n"\\]/g, '_');
  const asciiFallback = safeBase.replace(/[^\x20-\x7E]/g, '_') || 'kinetic-export.mp4';
  const encoded = encodeURIComponent(safeBase);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
