import { ApiError, ErrorBody } from './types';

// TODO(verify): auth and cookie handling depend on D008 in docs/DECISIONS.md.
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl) {
    throw new Error('NEXT_PUBLIC_API_URL is not configured.');
  }

  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${normalizedBase}${normalizedPath}`;

  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...init,
    headers,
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
