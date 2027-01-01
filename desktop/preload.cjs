'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Frozen minimal desktop API exposed to renderer (zero Node.js / fs / child_process access)
contextBridge.exposeInMainWorld(
  'kineticDesktop',
  Object.freeze({
    isDesktop: true,
    platform: process.platform,
    getApiToken: () => ipcRenderer.sendSync('kinetic:get-token') || '',
    getAppVersion: () => ipcRenderer.sendSync('kinetic:get-version') || '1.0.0',
    openExternalSafe: (url) => ipcRenderer.invoke('kinetic:open-external', url),
    selectOutputDirectory: (defaultPath) =>
      ipcRenderer.invoke('kinetic:select-output-dir', defaultPath),
    revealInFolder: (targetPath) => ipcRenderer.invoke('kinetic:reveal-in-folder', targetPath),
  })
);
