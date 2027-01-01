/**
 * Authenticated local API client for Kinetic Persian Studio.
 * Automatically attaches the per-session 256-bit `X-Kinetic-Token` header
 * (provided either via the Electron preload bridge or same-origin HTML meta tag).
 */

declare global {
  interface Window {
    kineticDesktop?: {
      isDesktop: boolean;
      platform: string;
      getApiToken: () => string;
      getAppVersion: () => string;
      openExternalSafe: (url: string) => Promise<boolean>;
      selectOutputDirectory?: (defaultPath?: string) => Promise<{ canceled: boolean; path: string }>;
      revealInFolder?: (targetPath: string) => Promise<boolean>;
    };
  }
}

let cachedToken: string | null = null;

export function getKineticApiToken(): string {
  if (cachedToken) return cachedToken;

  if (typeof window !== 'undefined' && window.kineticDesktop?.getApiToken) {
    const desktopToken = window.kineticDesktop.getApiToken();
    if (desktopToken) {
      cachedToken = desktopToken;
      return cachedToken;
    }
  }

  if (typeof document !== 'undefined') {
    const meta = document.querySelector('meta[name="kinetic-api-token"]');
    const content = meta?.getAttribute('content')?.trim() || '';
    if (content && content !== '__KINETIC_API_TOKEN__') {
      cachedToken = content;
      return cachedToken;
    }
  }

  return '';
}

export function isDesktopApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.kineticDesktop?.isDesktop);
}

export async function apiFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const token = getKineticApiToken();
  if (token) {
    headers.set('X-Kinetic-Token', token);
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: 'same-origin',
  });
}
