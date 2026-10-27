import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, SpotifyError } from '../src/api.ts';
import { challengeOf, buildAuthUrl, SCOPES } from '../src/auth.ts';
import { progressAt, fmt } from '../src/ui/usePlayback.ts';

const realFetch = globalThis.fetch;
const json = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers });

function stubFetch(...responses: Response[]) {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => { calls.push(String(url)); return responses.shift()!; }) as typeof fetch;
  return calls;
}
const api = (sleeps: number[] = []) => createApi(async () => 't', async (ms) => { sleeps.push(ms); });

test('PKCE: vector de RFC 7636', () => {
  assert.equal(challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('URL de autorización: S256, scopes mínimos, sin secret', () => {
  const u = new URL(buildAuthUrl('cid', 'ch', 'st'));
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('scope'), SCOPES.join(' '));
  assert.equal(u.searchParams.get('redirect_uri'), 'http://127.0.0.1:8888/callback');
  assert.ok(!u.search.includes('secret'));
});

test('429 respeta Retry-After y reintenta', async () => {
  const sleeps: number[] = [];
  const calls = stubFetch(json(429, {}, { 'Retry-After': '3' }), json(200, { ok: 1 }));
  assert.deepEqual(await api(sleeps)('/me/player'), { ok: 1 });
  assert.deepEqual(sleeps, [3000]);
  assert.equal(calls.length, 2);
});

test('429 con Retry-After largo: error inmediato y sin golpear la API mientras dure', async () => {
  const calls = stubFetch(json(429, {}, { 'Retry-After': '600' }));
  const a = api();
  await assert.rejects(a('/me/player'), (e: SpotifyError) => e.kind === 'RATE' && /600 s/.test(e.message));
  await assert.rejects(a('/me/player'), (e: SpotifyError) => e.kind === 'RATE');
  assert.equal(calls.length, 1); // la segunda ni siquiera hizo fetch
});

test('204 -> null (sin dispositivo en /me/player)', async () => {
  stubFetch(json(204));
  assert.equal(await api()('/me/player'), null);
});

test('NO_ACTIVE_DEVICE y PREMIUM_REQUIRED dan errores claros', async () => {
  stubFetch(json(404, { error: { status: 404, reason: 'NO_ACTIVE_DEVICE', message: 'x' } }));
  await assert.rejects(api()('/me/player/play', { method: 'PUT' }), (e: SpotifyError) => e.kind === 'NO_DEVICE');
  stubFetch(json(403, { error: { status: 403, reason: 'PREMIUM_REQUIRED', message: 'x' } }));
  await assert.rejects(api()('/me/player/play', { method: 'PUT' }), (e: SpotifyError) => e.kind === 'PREMIUM');
});

test('interpolación de progreso', () => {
  const pb = { is_playing: true, progress_ms: 10_000, item: { duration_ms: 12_000 } } as never;
  assert.equal(progressAt(pb, 1000, 2500), 11_500);
  assert.equal(progressAt(pb, 1000, 9000), 12_000); // tope = duración
  assert.equal(progressAt({ ...(pb as object), is_playing: false } as never, 0, 99_999), 10_000);
  assert.equal(fmt(65_000), '1:05');
});

test('callback: state correcto devuelve code; state erróneo rechaza', async () => {
  const { waitForCode } = await import('../src/auth.ts');
  const hit = (q: string) => realFetch(`http://127.0.0.1:8888/callback?${q}`);
  const ok = waitForCode('S');
  await new Promise((r) => setTimeout(r, 100));
  await hit('code=C&state=S');
  assert.equal(await ok, 'C');
  const bad = waitForCode('S');
  const rejected = assert.rejects(bad, /state/);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await hit('code=C&state=X')).status, 400);
  await rejected;
});

test('playBody: contexto vs pistas (máx. 100) y filtro', async () => {
  const { playBody } = await import('../src/library.ts');
  const { matches } = await import('../src/ui/List.tsx');
  const it = (n: number, kind: 'track' | 'context' = 'track') => ({ id: String(n), label: 'L' + n, sub: 'Sub', uri: 'u' + n, kind });
  assert.deepEqual(playBody(it(1, 'context'), [it(2)]), { context_uri: 'u1' });
  const body = playBody(it(0), Array.from({ length: 150 }, (_, i) => it(i + 1))) as { uris: string[] };
  assert.equal(body.uris.length, 100);
  assert.equal(body.uris[0], 'u0');
  assert.ok(matches(it(7), 'l7') && matches(it(7), 'SUB') && !matches(it(7), 'zzz'));
});

test('api: body JSON y query limit=10', async () => {
  const seen: { url: string; body?: unknown; ct?: string }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url: String(url), body: init.body, ct: (init.headers as Record<string, string>)['Content-Type'] });
    return json(204);
  }) as typeof fetch;
  await api()('/me/player', { method: 'PUT', body: { device_ids: ['d'], play: true } });
  assert.equal(seen[0]!.body, '{"device_ids":["d"],"play":true}');
  assert.equal(seen[0]!.ct, 'application/json');
  await api()('/me/tracks', { query: { limit: 10, offset: 20 } });
  assert.match(seen[1]!.url, /limit=10&offset=20/);
});

test('403 con mensaje propio de Spotify se muestra tal cual; sin mensaje o de token es AUTH', async () => {
  stubFetch(json(403, { error: { status: 403, message: 'Player command failed: Restriction violated' } }));
  await assert.rejects(api()('/me/player/next', { method: 'POST' }), (e: SpotifyError) => e.kind === 'OTHER' && /Restriction/.test(e.message));
  stubFetch(json(403, { error: { status: 403, message: 'Insufficient client scope' } }));
  await assert.rejects(api()('/me/player/next', { method: 'POST' }), (e: SpotifyError) => e.kind === 'AUTH');
});
