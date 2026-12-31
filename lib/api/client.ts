/** Shared typed API client and single source of truth for the Aileron backend URL. */

const DEFAULT_API_BASE = 'http://127.0.0.1:8000/api';

function resolveApiBase(): string {
  const raw = (process.env.NEXT_PUBLIC_API_BASE_URL || DEFAULT_API_BASE).trim();
  return raw.replace(/\/+$/, '');
}

export const API_BASE = resolveApiBase();

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalized}`;
}

/**
 * Align loopback hostnames (`localhost` -> `127.0.0.1`) so SameSite=Lax HttpOnly
 * session cookies and OAuth state cookies share one consistent site origin with FastAPI.
 */
export function normalizeLoopbackOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const apiHost = new URL(API_BASE).hostname;
    if (window.location.hostname === 'localhost' && apiHost === '127.0.0.1') {
      const target = `${window.location.protocol}//127.0.0.1${window.location.port ? `:${window.location.port}` : ''}${window.location.pathname}${window.location.search}${window.location.hash}`;
      console.info('[aileron-auth] Normalizing localhost -> 127.0.0.1 for cookie & OAuth parity');
      window.location.replace(target);
      return true;
    }
  } catch {
    // ignore malformed URL
  }
  return false;
}

export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const url = apiUrl(path);
  let res: Response;
  try {
    res = await fetch(url, {
      credentials: 'include',
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
  } catch (err: any) {
    throw new Error(
      `Cannot reach Aileron backend at ${API_BASE}. Make sure FastAPI is running on port 8000 (${err?.message || 'network error'}).`
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.text().catch(() => '');

  if (!res.ok) {
    if (res.status === 401) {
      console.warn(`[aileron-auth] 401 Unauthorized on ${path}`);
    }
    const detail =
      typeof data === 'object' && data !== null && 'detail' in data
        ? String((data as any).detail)
        : `Request failed (${res.status})`;
    throw new Error(detail);
  }
  return data as T;
}
