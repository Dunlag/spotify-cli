import { memo, useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { Playback, Repeat } from '../player.js';
import { fmt, progressAt } from './usePlayback.js';
import { coverDims, loadCover, pickImage } from '../cover.js';
import { useConfig } from './useConfig.js';

const REPEAT_LABEL: Record<Repeat, string> = { off: 'off', context: 'lista', track: 'canción' };

// Memo: sólo se repinta al cambiar de carátula, no en cada tick de 250 ms.
const Cover = memo(function Cover({ lines }: { lines: string[] }) {
  return <Box flexDirection="column">{lines.map((l, i) => <Text key={i}>{l}</Text>)}</Box>;
});

function useCover(url: string | undefined, dims: { cols: number; rows: number } | null) {
  const key = url && dims ? `${url}|${dims.cols}x${dims.rows}` : undefined;
  const [state, setState] = useState<{ key?: string; lines: string[] | null }>({ lines: null });
  useEffect(() => {
    if (!key || !url || !dims) return;
    let live = true;
    loadCover(url, dims.cols, dims.rows).then((lines) => live && setState({ key, lines }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return key && state.key === key ? state.lines : null; // nunca muestra la carátula de la canción anterior
}

export function NowPlaying({ pb, at, now, loaded, width, columns, rows }: { pb: Playback | null; at: number; now: number; loaded: boolean; width: number; columns: number; rows: number }) {
  const { theme, cover: coverMode, coverRows } = useConfig();
  const dims = coverMode === 'blocks' ? coverDims(rows, columns, coverRows) : null;
  const cover = useCover(pickImage(pb?.item?.album?.images, dims ? dims.cols * 4 : 150), dims);
  if (!pb) return loaded ? <Text color={theme.warn}>No hay dispositivo activo. Abre Spotify y dale a play (o pulsa d).</Text> : <Text dimColor>Conectando…</Text>;
  const item = pb.item;
  const dur = item?.duration_ms ?? 0;
  const pos = progressAt(pb, at, now);
  const filled = dur ? Math.round((pos / dur) * width) : 0;
  return (
    <Box flexDirection="column">
      <Box>
        {cover && <Box marginRight={2}><Cover lines={cover} /></Box>}
        <Box flexDirection="column" justifyContent="center">
          <Text bold>{item?.name ?? '—'}</Text>
          <Text>{item?.artists?.map((a) => a.name).join(', ') ?? item?.show?.name ?? ''}</Text>
          <Text dimColor>{item?.album?.name ?? ''}</Text>
        </Box>
      </Box>
      <Box marginTop={1}>
        <Text color={theme.accentBright}>{'█'.repeat(filled)}</Text>
        <Text color="gray">{'▒'.repeat(width - filled)}</Text>
      </Box>
      <Text>{fmt(pos)} / {fmt(dur)}  {pb.is_playing ? '▶' : '⏸'}</Text>
      <Text>
        Vol {pb.device.volume_percent ?? '—'}%  ·  Shuffle {pb.shuffle_state ? 'on' : 'off'}  ·  Repeat {REPEAT_LABEL[pb.repeat_state]}  ·  {pb.device.name}
      </Text>
    </Box>
  );
}
