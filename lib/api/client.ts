import { ApiError, ErrorBody } from './types';

const STATE_CHANGING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

// D008 (Option B): Browser calls same-origin /api/* via Next.js rewrite with httpOnly cookie + CSRF header.
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  let url = normalizedPath;

  if (typeof window === 'undefined') {
    const baseUrl = process.env.API_ORIGIN || process.env.NEXT_PUBLIC_API_URL;
    if (!baseUrl) {
      throw new Error('API_ORIGIN or NEXT_PUBLIC_API_URL is not configured.');
    }
    url = `${baseUrl.replace(/\/+$/, '')}${normalizedPath}`;
  }

  const method = (init?.method ?? 'GET').toUpperCase();
  const headers = new Headers(init?.headers);
  if (
    !headers.has('Content-Type') &&
    init?.body !== undefined &&
    !(typeof FormData !== 'undefined' && init.body instanceof FormData)
  ) {
    headers.set('Content-Type', 'application/json');
  }
  if (STATE_CHANGING_METHODS.has(method) && !headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'KnowSpace');
  }

  const res = await fetch(url, {
    ...init,
    method,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  if (!res.ok) {
    const errBody = parsed as Partial<ErrorBody> | undefined;
    const code = errBody?.error?.code ?? 'API_ERROR';
    const message = errBody?.error?.message ?? (res.statusText || 'Request failed');
    throw new ApiError(res.status, code, message);
  }

  return parsed as T;
}
