import fetch, { type RequestInit } from 'node-fetch';
import { getBaseUrl, getToken } from './config.js';

export class HttpError extends Error {
  status: number;
  bodyText?: string;

  constructor(message: string, status: number, bodyText?: string) {
    super(message);
    this.status = status;
    this.bodyText = bodyText;
  }
}

export type ApiRequestOptions = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  rawBody?: string;
};

export async function apiRequest(path: string, opts: ApiRequestOptions = {}): Promise<unknown> {
  const baseUrl = getBaseUrl().replace(/\/$/, '');
  const url = path.startsWith('http') ? path : `${baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;

  const token = getToken();
  const headers: Record<string, string> = {
    'accept': 'application/json',
    ...(opts.body ? { 'content-type': 'application/json' } : {}),
    ...(opts.headers ?? {})
  };

  if (token) {
    headers['authorization'] = `Bearer ${token}`;
  }

  const init: RequestInit = {
    method: opts.method ?? 'GET',
    headers,
    body: opts.rawBody ?? (opts.body ? JSON.stringify(opts.body) : undefined)
  };

  const debug = !!process.env.CB_DEBUG;
  if (debug) {
    // Note: never log full token
    const auth = headers['authorization'];
    const safeAuth = auth ? auth.replace(/Bearer\s+(.{4}).+/, 'Bearer $1…') : undefined;
    // eslint-disable-next-line no-console
    console.error(`[cb] ${init.method} ${url} auth=${safeAuth ?? 'none'}`);
  }

  const res = await fetch(url, init);
  const text = await res.text();

  if (!res.ok) {
    throw new HttpError(`Request failed: ${res.status} ${res.statusText}`, res.status, text);
  }

  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
