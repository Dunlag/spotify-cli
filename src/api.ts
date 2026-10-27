import { getAccessToken, invalidateToken } from './auth.js';

export type ApiErrorKind = 'NO_DEVICE' | 'PREMIUM' | 'AUTH' | 'RATE' | 'OTHER';
export class SpotifyError extends Error {
  constructor(public kind: ApiErrorKind, message: string, public status = 0) { super(message); }
}

const BASE = 'https://api.spotify.com/v1';
const MAX_429_RETRIES = 3;
const MAX_SLEEP_S = 5; // esperas más largas se devuelven como error en vez de congelar la UI
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Opts = { method?: string; query?: Record<string, string | number | boolean>; body?: unknown };

export function createApi(getToken = getAccessToken, sleep = wait, now = Date.now) {
  let blockedUntil = 0; // tras un 429 largo no se golpea la API hasta que pase Retry-After
  const rateError = () => new SpotifyError('RATE', `Límite de peticiones de Spotify (429): reintenta en ${Math.ceil((blockedUntil - now()) / 1000)} s.`, 429);
  return async function api<T>(path: string, { method = 'GET', query, body }: Opts = {}): Promise<T | null> {
    const qs = query ? `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}` : '';
    if (now() < blockedUntil) throw rateError();
    let retried401 = false;
    for (let attempt = 0; ; ) {
      const headers: Record<string, string> = { Authorization: `Bearer ${await getToken()}` };
      if (body) headers['Content-Type'] = 'application/json';
      const res = await fetch(BASE + path + qs, { method, headers, body: body ? JSON.stringify(body) : undefined });
      if (res.status === 429) {
        const secs = Number(res.headers.get('Retry-After')) || 1;
        if (secs > MAX_SLEEP_S || attempt >= MAX_429_RETRIES) { blockedUntil = now() + secs * 1000; throw rateError(); }
        attempt++;
        await sleep(secs * 1000);
        continue;
      }
      if (res.status === 401 && !retried401) { retried401 = true; invalidateToken(); continue; }
      if (res.status === 204) return null;
      if (res.ok) return (await res.json().catch(() => null)) as T | null;
      const err = ((await res.json().catch(() => ({}))) as { error?: { message?: string; reason?: string } }).error;
      if (err?.reason === 'NO_ACTIVE_DEVICE')
        throw new SpotifyError('NO_DEVICE', 'No hay dispositivo activo. Abre Spotify (u otro dispositivo Connect) y dale a play.', res.status);
      if (err?.reason === 'PREMIUM_REQUIRED' || (res.status === 403 && /premium/i.test(err?.message ?? '')))
        throw new SpotifyError('PREMIUM', 'Esta acción requiere una cuenta Spotify Premium.', res.status);
      // un 403 con otro mensaje (p. ej. «Restriction violated») es de Spotify, no de la sesión: se muestra tal cual
      if (res.status === 401 || (res.status === 403 && (!err?.message || /scope|token|authori/i.test(err.message))))
        throw new SpotifyError('AUTH', 'Sin autorización. Ejecuta: spotify-cli auth login', res.status);
      throw new SpotifyError('OTHER', err?.message ?? `Error de Spotify (${res.status}).`, res.status);
    }
  };
}

export const api = createApi();
