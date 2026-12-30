import path from 'node:path';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';

/**
 * Electron Fuses hardening hook executed by electron-builder (`afterPack`).
 * Permanently disables dangerous Node-level flags in the packaged KineticStudio.exe binary:
 * - RunAsNode: false
 * - EnableNodeOptionsEnvironmentVariable: false
 * - EnableNodeCliInspectArguments: false
 * - OnlyLoadAppFromAsar: true
 * - EnableCookieEncryption: true
 */
export default async function afterPackApplyFuses(context) {
  const ext = context.electronPlatformName === 'win32' ? '.exe' : '';
  const executableName = context.packager.appInfo.productFilename;
  const binaryPath = path.join(context.appOutDir, `${executableName}${ext}`);

  await flipFuses(binaryPath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  console.log(`[desktop:fuses] Applied hardened Electron Fuses to ${binaryPath}`);
}
