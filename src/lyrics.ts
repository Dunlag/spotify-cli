// Letra desde lrclib.net (gratis, sin clave). Se envían título, artista, álbum y duración a ese servicio.
export interface Lyrics { synced: { t: number; line: string }[] | null; plain: string | null }

// «[mm:ss.xx] texto» -> [{ t: ms, line }]; ignora etiquetas de metadatos ([ar:…]) y ordena por tiempo.
export function parseLrc(lrc: string): { t: number; line: string }[] {
  const out: { t: number; line: string }[] = [];
  for (const row of lrc.split('\n')) {
    const m = /^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/.exec(row.trim());
    if (m) out.push({ t: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), line: m[3]! });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Índice de la línea que suena en `posMs` (-1 antes de la primera).
export function currentLine(lines: { t: number }[], posMs: number): number {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.t <= posMs) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

const cache = new Map<string, Lyrics | null>();

// null si no hay letra o falla la red: el panel sólo dice «Sin letra».
export async function loadLyrics(artist: string, track: string, album: string, durationMs: number): Promise<Lyrics | null> {
  const key = `${artist}|${track}|${album}|${durationMs}`;
  if (cache.has(key)) return cache.get(key)!;
  let out: Lyrics | null = null;
  try {
    const q = new URLSearchParams({ artist_name: artist, track_name: track, album_name: album, duration: String(Math.round(durationMs / 1000)) });
    const res = await fetch(`https://lrclib.net/api/get?${q}`, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const j = (await res.json()) as { syncedLyrics?: string | null; plainLyrics?: string | null };
      const synced = j.syncedLyrics ? parseLrc(j.syncedLyrics) : null;
      if (synced?.length || j.plainLyrics) out = { synced: synced?.length ? synced : null, plain: j.plainLyrics ?? null };
    }
  } catch { /* sin letra */ }
  if (cache.size > 50) cache.clear();
  cache.set(key, out);
  return out;
}
