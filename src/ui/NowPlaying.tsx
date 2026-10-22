import { memo, useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import type { Playback, Repeat } from '../player.js';
import { fmt, progressAt } from './usePlayback.js';
import { coverDims, loadCover, pickImage, type CoverData } from '../cover.js';
import { useConfig } from './useConfig.js';

const REPEAT_LABEL: Record<Repeat, string> = { off: 'off', context: 'lista', track: 'canción' };

// Memo: sólo se repinta al cambiar de carátula, no en cada tick de 250 ms.
const Cover = memo(function Cover({ lines }: { lines: string[] }) {
  return <Box flexDirection="column">{lines.map((l, i) => <Text key={i}>{l}</Text>)}</Box>;
});

// Sixel va fuera de Ink: Ink deja un hueco vacío y aquí se pinta la imagen encima, en posición absoluta.
// Con alternateScreen + incrementalRendering (cli.tsx) Ink no reescribe las líneas que no cambian, así que basta con
// repintar cuando cambia algo de esas filas (canción, pestaña, tamaño).
// ponytail: posición fija según el layout de App (fila 1 pestañas, margen, y paddingX=1); si cambia App, cambia esto.
const SIXEL_AT = { row: 3, col: 2 };
function useSixel(sixel: string | null, visible: boolean, redrawKey: string) {
  useEffect(() => {
    if (!sixel || !visible) return;
    // Espera a que Ink vuelque el frame (va limitado a maxFps) para no quedar debajo.
    const t = setTimeout(() => process.stdout.write(`\x1b7\x1b[${SIXEL_AT.row};${SIXEL_AT.col}H${sixel}\x1b8`), 60);
    return () => clearTimeout(t);
  }, [sixel, visible, redrawKey]);
}

function useCover(url: string | undefined, dims: { cols: number; rows: number } | null, mode: 'blocks' | 'sixel', cellPx: [number, number]) {
  const key = url && dims ? `${url}|${dims.cols}x${dims.rows}|${mode}` : undefined;
  const [state, setState] = useState<{ key?: string; lines: CoverData | null }>({ lines: null });
  useEffect(() => {
    if (!key || !url || !dims) return;
    let live = true;
    loadCover(url, dims.cols, dims.rows, mode, cellPx).then((lines) => live && setState({ key, lines }));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return key && state.key === key ? state.lines : null; // nunca muestra la carátula de la canción anterior
}

export function NowPlaying({ pb, at, now, loaded, width, columns, rows, visible }: { pb: Playback | null; at: number; now: number; loaded: boolean; width: number; columns: number; rows: number; visible: boolean }) {
  const { theme, cover: coverMode, coverRows, cellPx } = useConfig();
  const dims = coverMode !== 'off' ? coverDims(rows, columns, coverRows) : null;
  const mode = coverMode === 'sixel' ? 'sixel' : 'blocks';
  const cover = useCover(pickImage(pb?.item?.album?.images, dims ? (mode === 'sixel' ? dims.cols * cellPx[0] : dims.cols * 4) : 150), dims, mode, cellPx);
  const sixel = typeof cover === 'string' ? cover : null;
  useSixel(sixel, visible && !!pb, `${pb?.item?.name}|${pb?.item?.album?.name}|${columns}x${rows}`);
  if (!pb) return loaded ? <Text color={theme.warn}>No hay dispositivo activo. Abre Spotify y dale a play (o pulsa d).</Text> : <Text dimColor>Conectando…</Text>;
  const item = pb.item;
  const dur = item?.duration_ms ?? 0;
  const pos = progressAt(pb, at, now);
  const filled = dur ? Math.round((pos / dur) * width) : 0;
  return (
    <Box flexDirection="column">
      <Box>
        {Array.isArray(cover) && <Box marginRight={2}><Cover lines={cover} /></Box>}
        {sixel && dims && <Box width={dims.cols} height={dims.rows} marginRight={2} flexShrink={0} />}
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
