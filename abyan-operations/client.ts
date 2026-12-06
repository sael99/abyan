import type { Account } from './model';

export type Client = <T>(path: string, method?: string, data?: unknown, headers?: Record<string, string>) => Promise<T>;

export function client(token?: string): Client {
  return async <T>(path: string, method = 'GET', data?: unknown, headers?: Record<string, string>) => {
    const res = await fetch(import.meta.env.BASE_URL + 'api' + path, {
      method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!res.ok) {
      const result = await res.json().catch(() => ({}));
      throw new Error(result.error || 'تعذر إتمام الطلب');
    }
    if (res.status === 204 || res.headers.get('Content-Length') === '0') return undefined as T;
    if (res.headers.get('Content-Type')?.includes('application/json')) return await res.json() as T;
    return await res.blob() as T;
  };
}

export type Session = { token: string; user: Account };
export const formatDate = (value: string) => new Intl.DateTimeFormat('ar', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Aden',
}).format(new Date(value));
