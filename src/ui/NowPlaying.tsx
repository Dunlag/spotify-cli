import { memo, useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { Playback, Repeat } from '../player.js';
import { fmt, progressAt } from './usePlayback.js';
import { coverDims, coverKind, loadCover, pickImage } from '../cover.js';
import { useConfig } from './useConfig.js';

const REPEAT_LABEL: Record<Repeat, string> = { off: 'off', context: 'lista', track: 'canción' };

// Memo: sólo se repinta al cambiar de carátula, no en cada tick de 250 ms.
const Cover = memo(function Cover({ lines }: { lines: string[] }) {
  return <Box flexDirection="column">{lines.map((l, i) => <Text key={i}>{l}</Text>)}</Box>;
});

function useCover(url: string | undefined, dims: { cols: number; rows: number } | null, kind: 'image' | 'blocks') {
  const key = url && dims ? `${kind}|${url}|${dims.cols}x${dims.rows}` : undefined;
  const [state, setState] = useState<{ key?: string; lines: string[] | null }>({ lines: null });
  useEffect(() => {
    if (!key || !url || !dims) return;
    let live = true;
    loadCover(url, dims.cols, dims.rows, kind).then((lines) => live && setState({ key, lines }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return key && state.key === key ? state.lines : null; // nunca muestra la carátula de la canción anterior
}

export function NowPlaying({ pb, at, now, loaded, width, columns, rows }: { pb: Playback | null; at: number; now: number; loaded: boolean; width: number; columns: number; rows: number }) {
  const { theme, cover: coverMode, coverRows } = useConfig();
  const kind = coverKind(coverMode);
  const dims = kind !== 'off' ? coverDims(rows, columns, coverRows) : null;
  const cover = useCover(pickImage(pb?.item?.album?.images, kind === 'image' ? 300 : dims ? dims.cols * 4 : 150), dims, kind === 'image' ? 'image' : 'blocks');
  if (!pb) return loaded ? <Text color={theme.warn}>No hay dispositivo activo. Abre Spotify y dale a play (o pulsa d).</Text> : <Text dimColor>Conectando…</Text>;
  const item = pb.item;
  const dur = item?.duration_ms ?? 0;
  const pos = progressAt(pb, at, now);
  const [t0, t1] = [fmt(pos), fmt(dur)];
  const cardW = Math.min(width, (dims?.cols ?? 0) + 34); // se ajusta a la carátula en vez de ocupar todo el ancho
  const barW = Math.max(10, cardW - 4 - t0.length - t1.length - 6); // borde + padding + «▶ », espacios
  const knob = dur ? Math.min(barW - 1, Math.round((pos / dur) * (barW - 1))) : 0;
  const on = (v: boolean) => (v ? theme.accentBright : undefined);
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} width={cardW}>
      <Box>
        {cover && <Box marginRight={2}><Cover lines={cover} /></Box>}
        <Box flexDirection="column">
          <Text bold color={theme.accentBright} wrap="truncate-end">{item?.name ?? '—'}</Text>
          <Text wrap="truncate-end">{item?.artists?.map((a) => a.name).join(', ') ?? item?.show?.name ?? ''}</Text>
          <Text dimColor wrap="truncate-end">{item?.album?.name ?? ''}</Text>
        </Box>
      </Box>
      <Box marginTop={1}>
        <Text color={theme.accent}>{pb.is_playing ? '▶' : '⏸'} </Text>
        <Text>{t0} </Text>
        <Text color={theme.accentBright}>{'━'.repeat(knob)}●</Text>
        <Text color="gray">{'─'.repeat(barW - knob - 1)}</Text>
        <Text> {t1}</Text>
      </Box>
      <Text dimColor wrap="truncate-end">
        ♪ <Text color={theme.accent}>{pb.device.volume_percent ?? '—'}%</Text>  ·  <Text color={on(pb.shuffle_state)}>⇄ {pb.shuffle_state ? 'on' : 'off'}</Text>  ·  <Text color={on(pb.repeat_state !== 'off')}>↻ {REPEAT_LABEL[pb.repeat_state]}</Text>  ·  {pb.device.name}
      </Text>
    </Box>
  );
}
