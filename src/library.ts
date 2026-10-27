import { api, SpotifyError } from './api.js';
import { play } from './player.js';

export interface Item { id: string; label: string; sub: string; uri: string; kind: 'context' | 'track' }
// count = elementos crudos de la página (para avanzar el offset aunque se descarten nulos)
export interface Page { items: Item[]; total: number; count: number }
export type Loader = (offset: number) => Promise<Page>;
export interface Device { id: string; name: string; type: string; is_active: boolean; volume_percent: number | null }

const LIMIT = 10; // Development Mode: limit <= 10
const names = (a?: { name: string }[]) => a?.map((x) => x.name).join(', ') ?? '';

/* eslint-disable @typescript-eslint/no-explicit-any */
const track = (t: any): Item | null =>
  t?.uri ? { id: t.id ?? t.uri, label: t.name, sub: [names(t.artists), t.album?.name].filter(Boolean).join(' · '), uri: t.uri, kind: 'track' } : null;
const context = (c: any, sub: string): Item | null =>
  c?.uri ? { id: c.id ?? c.uri, label: c.name, sub, uri: c.uri, kind: 'context' } : null;

async function paged(path: string, offset: number, map: (x: any) => Item | null): Promise<Page> {
  const r = await api<{ items: any[]; total: number }>(path, { query: { limit: LIMIT, offset } });
  const raw = r?.items ?? [];
  return { items: raw.map(map).filter((i): i is Item => !!i), total: r?.total ?? 0, count: raw.length };
}

export const loadPlaylists: Loader = (o) => paged('/me/playlists', o, (p) => context(p, p?.owner?.display_name ?? ''));
export const loadAlbums: Loader = (o) => paged('/me/albums', o, (x) => context(x?.album, names(x?.album?.artists)));
export const loadLiked: Loader = (o) => paged('/me/tracks', o, (x) => track(x?.track));

// Pistas de una playlist (/items, sólo propias o colaborativas desde feb-2026) o de un álbum.
export const loadTracksOf = (ctx: Item): Loader => async (offset) => {
  if (!ctx.uri.startsWith('spotify:playlist:')) return paged(`/albums/${ctx.id}/tracks`, offset, track);
  const noAccess = new Error('Spotify sólo deja ver las pistas de playlists propias o colaborativas. Pulsa b para volver y r para reproducirla entera.');
  try {
    const r = await api<{ items?: any[]; total?: number }>(`/playlists/${ctx.id}/items`, { query: { limit: LIMIT, offset } });
    if (!r || r.total === undefined) throw noAccess;
    const raw = r.items ?? [];
    return { items: raw.map((x) => track(x?.item ?? x?.track)).filter((i): i is Item => !!i), total: r.total, count: raw.length };
  } catch (e) {
    throw e instanceof SpotifyError && e.status === 403 ? noAccess : e;
  }
};

const artist = (a: any): Item | null => (a?.uri ? { id: a.id ?? a.uri, label: a.name, sub: '', uri: a.uri, kind: 'context' } : null);
// La API pagina con cursores (sin offset ni total): sólo se muestran las últimas LIMIT.
export const loadRecent: Loader = async (o) => {
  if (o > 0) return { items: [], total: o, count: 0 };
  const raw = (await api<{ items: any[] }>('/me/player/recently-played', { query: { limit: LIMIT } }))?.items ?? [];
  return { items: raw.map((x) => track(x?.track)).filter((i): i is Item => !!i), total: raw.length, count: raw.length };
};
export const loadTopTracks: Loader = (o) => paged('/me/top/tracks', o, track);
export const loadTopArtists: Loader = (o) => paged('/me/top/artists', o, artist);

export async function getQueue(): Promise<Item[]> {
  const r = await api<{ queue?: any[] }>('/me/player/queue');
  return (r?.queue ?? []).map(track).filter((i): i is Item => !!i);
}
export const addToQueue = (uri: string) => api('/me/player/queue', { method: 'POST', query: { uri } });

export async function getDevices(): Promise<Device[]> {
  return (await api<{ devices: Device[] }>('/me/player/devices'))?.devices ?? [];
}
export const transferTo = (id: string) => api('/me/player', { method: 'PUT', body: { device_ids: [id], play: true } });

// Contexto (playlist/álbum) o pista; las pistas siguen con las siguientes de la lista (máx. 100 uris).
export const playBody = (item: Item, rest: Item[]) =>
  item.kind === 'context' ? { context_uri: item.uri } : { uris: [item.uri, ...rest.map((i) => i.uri)].slice(0, 100) };
export const playItem = (item: Item, rest: Item[]) => play(playBody(item, rest));
// Pista dentro de su playlist/álbum: sigue sonando el resto del contexto (sin el tope de 100 uris).
export const playInContext = (ctx: Item, t: Item) => play({ context_uri: ctx.uri, offset: { uri: t.uri } });
