/**
 * Runtime server configuration for City Wreck 3D.
 * Supports localhost auto-detection, URL query overrides (?server=...),
 * and persistent custom server URL in localStorage.
 */

export const DEFAULT_SERVER_URL = 'wss://city-wreck-server.onrender.com';

const STORAGE_KEY = 'citywreck_custom_server';

/**
 * Resolves the WebSocket server URL to use for online matches.
 * Priority: ?server= query param > localStorage custom server > localhost dev > DEFAULT_SERVER_URL
 * @returns {string}
 */
export function resolveServerUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const qp = params.get('server');
    if (qp && /^wss?:\/\//i.test(qp.trim())) {
      return qp.trim().replace(/\/+$/, '');
    }
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && /^wss?:\/\//i.test(saved.trim())) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore storage / URL errors
  }

  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '') {
    return 'ws://localhost:3000';
  }
  return DEFAULT_SERVER_URL;
}

/**
 * Saves or clears a custom server URL in localStorage.
 * @param {string} url
 */
export function setCustomServerUrl(url) {
  try {
    const clean = String(url || '').trim().replace(/\/+$/, '');
    if (clean && /^wss?:\/\//i.test(clean)) {
      localStorage.setItem(STORAGE_KEY, clean);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Converts a ws:// or wss:// URL into its HTTP(S) /health endpoint URL.
 * @param {string} wsUrl
 * @returns {string}
 */
export function toHealthUrl(wsUrl) {
  return String(wsUrl)
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '') + '/health';
}
