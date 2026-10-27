import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { Entry } from '@napi-rs/keyring';

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
export const REDIRECT_URI = 'http://127.0.0.1:8888/callback';
export const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'user-library-read',
  'user-read-recently-played',
  'user-top-read',
];

// SPOTIFY_CLI_KEYRING_SERVICE permite que pruebas automáticas usen otra entrada y no pisen la sesión real.
const entry = () => new Entry(process.env.SPOTIFY_CLI_KEYRING_SERVICE ?? 'spotify-cli', 'refresh-token');

// El client ID no es secreto (PKCE, sin client secret); se lee de env.
const clientId = () => {
  const id = process.env.SPOTIFY_CLIENT_ID;
  if (!id) throw new Error('Falta SPOTIFY_CLIENT_ID (el Client ID de tu app en developer.spotify.com).');
  return id;
};

export const challengeOf = (verifier: string) =>
  createHash('sha256').update(verifier).digest('base64url');

export function buildAuthUrl(id: string, challenge: string, state: string) {
  const p = new URLSearchParams({
    client_id: id,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES.join(' '),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
  });
  return `https://accounts.spotify.com/authorize?${p}`;
}

function openBrowser(url: string) {
  // rundll32 evita el problema de `&` en cmd /c start
  const [cmd, args] =
    process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  spawn(cmd as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

// Sólo propaga el código de error de Spotify, nunca el cuerpo de la respuesta.
async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), ...params }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string; refresh_token?: string; expires_in?: number; error?: string;
  };
  if (!res.ok || !json.access_token) throw new Error(`Spotify rechazó la autenticación (${json.error ?? res.status}).`);
  return { access_token: json.access_token, expires_in: json.expires_in ?? 3600, refresh_token: json.refresh_token };
}

export function waitForCode(state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? '/', REDIRECT_URI);
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const err = u.searchParams.get('error');
      const code = u.searchParams.get('code');
      const ok = !err && !!code && u.searchParams.get('state') === state;
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
      res.end(ok ? '<h2>Listo. Puedes cerrar esta pestaña.</h2>' : '<h2>Error de autenticación.</h2>');
      clearTimeout(timer);
      server.close();
      if (ok) resolve(code!);
      else reject(new Error(err ? `Autorización denegada (${err}).` : 'Respuesta inválida (state no coincide).'));
    });
    const timer = setTimeout(() => { server.close(); reject(new Error('Tiempo de espera agotado (2 min).')); }, 120_000);
    server.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(new Error(e.code === 'EADDRINUSE' ? 'El puerto 8888 está ocupado.' : e.message));
    });
    server.listen(8888, '127.0.0.1');
  });
}

let cache: { token: string; exp: number } | null = null;
export const invalidateToken = () => { cache = null; };

export async function login() {
  const verifier = randomBytes(64).toString('base64url');
  const state = randomBytes(16).toString('base64url');
  const codeP = waitForCode(state); // escuchar antes de abrir el navegador
  openBrowser(buildAuthUrl(clientId(), challengeOf(verifier), state));
  const code = await codeP;
  const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, code_verifier: verifier });
  if (!t.refresh_token) throw new Error('Spotify no devolvió refresh token.');
  entry().setPassword(t.refresh_token);
  cache = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
}

export const logout = () => entry().deletePassword();

export async function getAccessToken(): Promise<string> {
  if (cache && cache.exp - 30_000 > Date.now()) return cache.token;
  const refresh = entry().getPassword();
  if (!refresh) throw new Error('No has iniciado sesión. Ejecuta: spotify-cli auth login');
  const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh }).catch((e: Error) => {
    throw new Error(`${e.message} Si persiste, ejecuta: spotify-cli auth login`);
  });
  if (t.refresh_token) entry().setPassword(t.refresh_token); // Spotify puede rotarlo
  cache = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return cache.token;
}
