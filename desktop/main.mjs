import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { resolveDesktopPaths } from './paths.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isPackaged = app.isPackaged;
const DESKTOP_PATHS = resolveDesktopPaths({
  isPackaged,
  resourcesPath: process.resourcesPath,
  repoRoot: path.resolve(__dirname, '..'),
});
const APP_ROOT = DESKTOP_PATHS.resourcesRoot;
const USER_DATA_ROOT = DESKTOP_PATHS.userDataRoot;

const SERVER_BUNDLE = path.join(DESKTOP_PATHS.distServerDir, 'server.mjs');
const SESSION_TOKEN = crypto.randomBytes(32).toString('hex');

let mainWindow = null;
let serverChild = null;
let activeOrigin = '';
let shuttingDown = false;

/**
 * Finds an unused ephemeral TCP port strictly bound to 127.0.0.1.
 */
function findFreeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

/**
 * Resolves isolated portable Node binary first (checking both writable USER_DATA_ROOT
 * and packaged resources APP_ROOT), falling back to system Node.
 */
function resolveNodeExecutable() {
  const candidates = [
    path.join(USER_DATA_ROOT, 'runtime', 'node', 'node.exe'),
    path.join(USER_DATA_ROOT, 'runtime', 'node', 'bin', 'node'),
    path.join(APP_ROOT, 'runtime', 'node', 'node.exe'),
    path.join(APP_ROOT, 'runtime', 'node', 'bin', 'node'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return process.platform === 'win32' ? 'node.exe' : 'node';
}

/**
 * Terminates a child process AND its entire process tree (`node`, `python`, `ffmpeg`, `chromium`)
 * so zero orphaned processes ever lock the 6GB RTX 4050 VRAM after window close.
 */
function killProcessTree(child) {
  if (!child || !child.pid) return;
  const pid = child.pid;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        timeout: 5000,
        shell: false,
      });
    } else {
      try {
        process.kill(-pid, 'SIGTERM');
      } catch {
        process.kill(pid, 'SIGTERM');
      }
    }
  } catch {
    // Process may have already exited
  }
}

async function waitForServerHealth(origin, token, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/api/health`, {
        headers: { 'X-Kinetic-Token': token },
      });
      if (res.ok) return true;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Timed out waiting for local Kinetic Studio backend on 127.0.0.1');
}

async function startProductionBackend() {
  if (!fs.existsSync(SERVER_BUNDLE)) {
    throw new Error(
      `Compiled production server bundle not found at ${SERVER_BUNDLE}. Run "npm run build:server" first.`
    );
  }

  fs.mkdirSync(DESKTOP_PATHS.userFontsDir, { recursive: true });
  fs.mkdirSync(DESKTOP_PATHS.runtimeDir, { recursive: true });
  fs.mkdirSync(DESKTOP_PATHS.outputDir, { recursive: true });
  fs.mkdirSync(DESKTOP_PATHS.reportsDir, { recursive: true });

  const port = await findFreeLoopbackPort();
  activeOrigin = `http://127.0.0.1:${port}`;
  const nodeBin = resolveNodeExecutable();

  serverChild = spawn(nodeBin, [SERVER_BUNDLE], {
    cwd: APP_ROOT,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      KINETIC_DESKTOP: '1',
      KINETIC_APP_ROOT: APP_ROOT,
      KINETIC_USER_DATA: USER_DATA_ROOT,
      KINETIC_TOKEN: SESSION_TOKEN,
      PORT: String(port),
    },
  });

  serverChild.stdout?.on('data', (chunk) => {
    process.stdout.write(`[backend] ${chunk}`);
  });
  serverChild.stderr?.on('data', (chunk) => {
    process.stderr.write(`[backend] ${chunk}`);
  });

  await waitForServerHealth(activeOrigin, SESSION_TOKEN);
  return activeOrigin;
}

function installStrictSessionSecurity(allowedOrigin) {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    `connect-src 'self' ${allowedOrigin}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = {
      ...details.responseHeaders,
      'Content-Security-Policy': [csp],
      'X-Content-Type-Options': ['nosniff'],
    };
    callback({ responseHeaders });
  });

  // Deny dangerous browser permissions by default
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
}

function registerSafeIpcHandlers() {
  ipcMain.on('kinetic:get-token', (event) => {
    const senderUrl = event.senderFrame?.url || '';
    if (activeOrigin && senderUrl.startsWith(activeOrigin)) {
      event.returnValue = SESSION_TOKEN;
    } else {
      event.returnValue = '';
    }
  });

  ipcMain.on('kinetic:get-version', (event) => {
    event.returnValue = app.getVersion();
  });

  ipcMain.handle('kinetic:open-external', async (event, rawUrl) => {
    const senderUrl = event.senderFrame?.url || '';
    if (!activeOrigin || !senderUrl.startsWith(activeOrigin)) return false;
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
      await shell.openExternal(parsed.toString());
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('kinetic:select-output-dir', async (event, defaultPath) => {
    const senderUrl = event.senderFrame?.url || '';
    if (!activeOrigin || !senderUrl.startsWith(activeOrigin)) {
      return { canceled: true, path: '' };
    }
    const safeDefault =
      typeof defaultPath === 'string' && defaultPath.trim() && fs.existsSync(defaultPath.trim())
        ? defaultPath.trim()
        : DESKTOP_PATHS.outputDir;

    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'انتخاب پوشه ذخیره خروجی',
      defaultPath: safeDefault,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths?.length) {
      return { canceled: true, path: '' };
    }
    return { canceled: false, path: result.filePaths[0] };
  });

  ipcMain.handle('kinetic:reveal-in-folder', async (event, targetPath) => {
    const senderUrl = event.senderFrame?.url || '';
    if (!activeOrigin || !senderUrl.startsWith(activeOrigin)) return false;
    if (typeof targetPath !== 'string' || !targetPath.trim() || targetPath.includes('\0')) {
      return false;
    }
    try {
      const resolved = path.resolve(targetPath.trim());
      if (!fs.existsSync(resolved)) return false;
      const realTarget = fs.realpathSync(resolved);
      const stat = fs.statSync(realTarget);
      if (stat.isDirectory()) {
        await shell.openPath(realTarget);
        return true;
      }
      const ext = path.extname(realTarget).toLowerCase();
      if (!['.mp4', '.mov', '.srt', '.ass', '.json'].includes(ext)) {
        return false;
      }
      shell.showItemInFolder(realTarget);
      return true;
    } catch {
      return false;
    }
  });
}

function createStudioWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#07080C',
    title: 'Kinetic Studio — Persian Motion Subtitles',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#07080C',
      symbolColor: '#F5F5F7',
      height: 36,
    },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
    },
  });

  // Prevent navigation to external origins inside the application window
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(activeOrigin)) {
      event.preventDefault();
    }
  });

  // Block popups / target=_blank inside Electron; only open safe HTTPS links externally
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === 'https:') {
        shell.openExternal(parsed.toString()).catch(() => undefined);
      }
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(url);
}

function cleanupAndExit() {
  if (shuttingDown) return;
  shuttingDown = true;
  killProcessTree(serverChild);
  serverChild = null;
}

app.on('before-quit', cleanupAndExit);
app.on('window-all-closed', () => {
  cleanupAndExit();
  app.quit();
});
process.on('SIGINT', () => {
  cleanupAndExit();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupAndExit();
  process.exit(0);
});

app.whenReady().then(async () => {
  try {
    const origin = await startProductionBackend();
    installStrictSessionSecurity(origin);
    registerSafeIpcHandlers();
    createStudioWindow(origin);
  } catch (err) {
    console.error('[desktop] Failed to boot Kinetic Studio:', err);
    cleanupAndExit();
    app.exit(1);
  }
});
