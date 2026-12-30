import os from 'node:os';
import path from 'node:path';

/**
 * Central Windows 11 & `OnlyLoadAppFromAsar: true` path resolver.
 *
 * Guarantees ZERO executable scripts (`asr-engine/`, `motion-studio/`, `dist-server/`,
 * `scripts/`, `desktop/provisioner.mjs`) and ZERO writable directories (`user-fonts/`,
 * `runtime/`, `output/`, `input/`, `reports/`) ever resolve inside `app.asar`.
 *
 * - Packaged `.exe` mode (`isPackaged: true`):
 *   - `resourcesRoot` -> `<process.resourcesPath>/app` (electron-builder `extraResources`)
 *   - `userDataRoot`  -> `%LOCALAPPDATA%\KineticStudio` (or `KINETIC_USER_DATA` / platform userData)
 * - Development mode (`isPackaged: false`):
 *   - Both `resourcesRoot` and `userDataRoot` resolve to the repository root.
 */
export function resolveDesktopPaths({
  isPackaged = false,
  resourcesPath = process.resourcesPath || '',
  repoRoot = process.cwd(),
  localAppData = process.env.LOCALAPPDATA || '',
  explicitUserData = process.env.KINETIC_USER_DATA || '',
  platform = process.platform,
  homeDir = os.homedir(),
} = {}) {
  const resourcesRoot = isPackaged
    ? path.join(resourcesPath, 'app')
    : path.resolve(repoRoot);

  let userDataRoot;
  if (explicitUserData && explicitUserData.trim()) {
    userDataRoot = path.resolve(explicitUserData.trim());
  } else if (isPackaged) {
    if (platform === 'win32' && localAppData) {
      userDataRoot = path.join(localAppData, 'KineticStudio');
    } else if (platform === 'win32') {
      userDataRoot = path.join(homeDir, 'AppData', 'Local', 'KineticStudio');
    } else {
      userDataRoot = path.join(homeDir, '.kinetic-studio');
    }
  } else {
    userDataRoot = path.resolve(repoRoot);
  }

  return {
    resourcesRoot,
    userDataRoot,
    asrEngineDir: path.join(resourcesRoot, 'asr-engine'),
    motionStudioDir: path.join(resourcesRoot, 'motion-studio'),
    distServerDir: path.join(resourcesRoot, 'dist-server'),
    distWebDir: path.join(resourcesRoot, 'dist'),
    publicFontsDir: path.join(resourcesRoot, 'public', 'fonts'),
    scriptsDir: path.join(resourcesRoot, 'scripts'),
    provisionerScript: path.join(resourcesRoot, 'desktop', 'provisioner.mjs'),
    runtimeManifest: path.join(resourcesRoot, 'desktop', 'runtime-manifest.json'),
    selfAuditScript: path.join(resourcesRoot, 'scripts', 'self-audit.mjs'),
    userFontsDir: path.join(userDataRoot, 'user-fonts'),
    runtimeDir: path.join(userDataRoot, 'runtime'),
    outputDir: path.join(userDataRoot, 'output'),
    inputDir: path.join(userDataRoot, 'input'),
    reportsDir: path.join(userDataRoot, 'reports'),
  };
}

/**
 * Convenience resolver matching the `getAppPath(kind, ...segments)` contract.
 */
export function getAppPath(kind, options = {}, ...segments) {
  const paths = resolveDesktopPaths(options);
  const baseMap = {
    resources: paths.resourcesRoot,
    userData: paths.userDataRoot,
    'asr-engine': paths.asrEngineDir,
    'motion-studio': paths.motionStudioDir,
    'dist-server': paths.distServerDir,
    dist: paths.distWebDir,
    'public-fonts': paths.publicFontsDir,
    scripts: paths.scriptsDir,
    'user-fonts': paths.userFontsDir,
    runtime: paths.runtimeDir,
    output: paths.outputDir,
    input: paths.inputDir,
    reports: paths.reportsDir,
  };
  const base = baseMap[kind] ?? paths.resourcesRoot;
  return segments.length > 0 ? path.join(base, ...segments) : base;
}
