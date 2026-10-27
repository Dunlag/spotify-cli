import { memo, useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { Playback, Repeat } from '../player.js';
import { fmt, progressAt } from './usePlayback.js';
import { coverDims, coverKind, loadCover, pickImage } from '../cover.js';
import { useConfig } from './useConfig.js';
import { InfoPanel, LyricsPanel, QueuePanel } from './Panels.js';

const WIDE = 110; // columnas a partir de las que se usan dos columnas
const CHROME = 7; // pestañas, márgenes y ayuda alrededor de la pestaña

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

export function NowPlaying({ pb, at, now, loaded, active, width: fullW, columns, rows }: { pb: Playback | null; at: number; now: number; loaded: boolean; active: boolean; width: number; columns: number; rows: number }) {
  const { theme, cover: coverMode, coverRows, panels } = useConfig();
  const wide = columns >= WIDE;
  const width = wide ? Math.floor(fullW * 0.55) : fullW; // ancho de la tarjeta
  const rightW = fullW - width - 1;
  const kind = coverKind(coverMode);
  const dims = kind !== 'off' ? coverDims(rows, wide ? width + 10 : columns, coverRows) : null;
  const cover = useCover(pickImage(pb?.item?.album?.images, kind === 'image' ? 600 : dims ? dims.cols * 4 : 150), dims, kind === 'image' ? 'image' : 'blocks');
  if (!pb) return loaded ? <Text color={theme.warn}>No hay dispositivo activo. Abre Spotify y dale a play (o pulsa d).</Text> : <Text dimColor>Conectando…</Text>;
  const item = pb.item;
  const dur = item?.duration_ms ?? 0;
  const pos = progressAt(pb, at, now);
  const [t0, t1] = [fmt(pos), fmt(dur)];
  const barW = Math.max(10, width - 4 - t0.length - t1.length - 6); // borde + padding + «▶ », espacios
  const knob = dur ? Math.min(barW - 1, Math.round((pos / dur) * (barW - 1))) : 0;
  const on = (v: boolean) => (v ? theme.accentBright : undefined);
  const card = (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1} width={width}>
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
  const h = rows - CHROME; // alto disponible para la pestaña
  const cardH = (dims?.rows ?? 3) + 5;
  const queueH = Math.min(9, Math.max(0, h - 6));
  if (!item) return card;
  if (!wide) { // una columna: tarjeta y, si sobra alto, la cola
    const spare = h - cardH;
    return <Box flexDirection="column">{card}{panels.queue && spare >= 6 && <QueuePanel trackId={item.id} active={active} width={width} height={Math.min(9, spare)} />}</Box>;
  }
  const lyricsH = h - (panels.queue ? queueH : 0);
  return (
    <Box height={h}>
      <Box flexDirection="column" width={width}>
        {card}
        {panels.info && h - cardH >= 5 && <InfoPanel item={item} width={width} height={Math.min(5, h - cardH)} />}
      </Box>
      {(panels.lyrics || panels.queue) && (
        <Box flexDirection="column" marginLeft={1} width={rightW}>
          {panels.lyrics && lyricsH >= 6 && <LyricsPanel item={item} pb={pb} at={at} now={now} active={active} width={rightW} height={lyricsH} />}
          {panels.queue && queueH >= 5 && <QueuePanel trackId={item.id} active={active} width={rightW} height={queueH} />}
        </Box>
      )}
    </Box>
  );
}
