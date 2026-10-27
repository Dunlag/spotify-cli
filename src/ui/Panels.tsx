import { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { Playback } from '../player.js';
import { getQueue } from '../library.js';
import type { Item } from '../library.js';
import { currentLine, loadLyrics } from '../lyrics.js';
import type { Lyrics } from '../lyrics.js';
import { progressAt } from './usePlayback.js';
import { Row } from './List.js';
import { useConfig } from './useConfig.js';

type PbItem = NonNullable<Playback['item']>;

function Panel({ title, width, height, children }: { title: string; width?: number | string; height?: number; children: React.ReactNode }) {
  const { theme } = useConfig();
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} width={width} height={height} overflow="hidden">
      <Text bold color={theme.accent}>{title}</Text>
      {children}
    </Box>
  );
}

// «Álbum · año», pista n/N y artistas; sólo con datos que ya trae el estado del reproductor.
export function InfoPanel({ item, width, height }: { item: PbItem; width?: number | string; height?: number }) {
  const year = item.album?.release_date?.slice(0, 4);
  const rows: [string, string][] = [
    ['Álbum', [item.album?.name, year].filter(Boolean).join(' · ')],
    ['Artista', item.artists?.map((a) => a.name).join(', ') ?? item.show?.name ?? ''],
    ['Pista', item.track_number && item.album?.total_tracks ? `${item.track_number} de ${item.album.total_tracks}${item.explicit ? ' · explícita' : ''}` : ''],
  ];
  return (
    <Panel title="Info" width={width} height={height}>
      {rows.filter(([, v]) => v).map(([k, v]) => <Text key={k} wrap="truncate-end"><Text dimColor>{k.padEnd(8)}</Text>{v}</Text>)}
    </Panel>
  );
}

// Se recarga sólo al cambiar de pista (no en cada tick) para no gastar peticiones.
export function QueuePanel({ trackId, active, width, height }: { trackId?: string; active: boolean; width?: number | string; height: number }) {
  const { theme } = useConfig();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    getQueue().then((q) => live && (setItems(q), setError(null)), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [trackId, active]);
  return (
    <Panel title="A continuación" width={width} height={height}>
      {items?.slice(0, height - 3).map((i, n) => <Row key={`${i.id}-${n}`} item={i} selected={false} />)}
      {items?.length === 0 && <Text dimColor>La cola está vacía.</Text>}
      {!items && !error && <Text dimColor>Cargando…</Text>}
      {error && <Text color={theme.error} wrap="truncate-end">{error}</Text>}
    </Panel>
  );
}

export function LyricsPanel({ item, pb, at, now, active, width, height }: { item: PbItem; pb: Playback; at: number; now: number; active: boolean; width?: number | string; height: number }) {
  const { theme } = useConfig();
  const [state, setState] = useState<{ id?: string; lyrics: Lyrics | null }>({ lyrics: null });
  const artist = item.artists?.[0]?.name ?? '';
  useEffect(() => {
    if (!active || !item.id || item.show) return;
    let live = true;
    loadLyrics(artist, item.name, item.album?.name ?? '', item.duration_ms).then((lyrics) => live && setState({ id: item.id, lyrics }));
    return () => { live = false; };
  }, [item.id, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const lyrics = state.id === item.id ? state.lyrics : null; // nunca la letra de la canción anterior
  const inner = height - 3;
  let body: React.ReactNode;
  if (state.id !== item.id) body = <Text dimColor>Buscando letra…</Text>;
  else if (lyrics?.synced) {
    const cur = currentLine(lyrics.synced, progressAt(pb, at, now) + 300); // +300 ms: se ilumina un pelín antes
    const start = Math.max(0, Math.min(cur - Math.floor(inner / 2), lyrics.synced.length - inner));
    body = lyrics.synced.slice(start, start + inner).map((l, n) => (
      <Text key={start + n} wrap="truncate-end" bold={start + n === cur} color={start + n === cur ? theme.accentBright : undefined} dimColor={start + n !== cur}>{l.line || ' '}</Text>
    ));
  } else if (lyrics?.plain) body = <Text wrap="truncate-end" dimColor>{lyrics.plain.split('\n').slice(0, inner).join('\n')}</Text>;
  else body = <Text dimColor>Sin letra para esta canción.</Text>;
  return <Panel title="Letra" width={width} height={height}>{body}</Panel>;
}
