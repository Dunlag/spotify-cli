import { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput, useWindowSize } from 'ink';
import * as sp from '../player.js';
import * as lib from '../library.js';
import type { Item } from '../library.js';
import { keyLabel } from '../config.js';
import { NowPlaying } from './NowPlaying.js';
import { List } from './List.js';
import { Queue } from './Queue.js';
import { Devices } from './Devices.js';
import { progressAt, usePlayback } from './usePlayback.js';
import { useConfig } from './useConfig.js';

const TABS = ['Reproduciendo', 'Playlists', 'Álbumes', 'Me gusta', 'Cola', 'Historial'];
const HIST = [['Recientes', lib.loadRecent], ['Más escuchadas', lib.loadTopTracks], ['Artistas top', lib.loadTopArtists]] as const;
const REPEAT_NEXT = { off: 'context', context: 'track', track: 'off' } as const;

export function App() {
  const { exit } = useApp();
  const { columns, rows } = useWindowSize(); // se repinta al redimensionar
  const { theme, keys, is } = useConfig();
  const P = usePlayback();
  const [tab, setTab] = useState(0);
  const [editing, setEditing] = useState(false);
  const [hist, setHist] = useState(0);
  const [devices, setDevices] = useState(false);
  const [drill, setDrill] = useState<{ item: Item; tab: number } | null>(null); // playlist/álbum abierto
  const inDrill = drill?.tab === tab;
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  // goNow: tras reproducir con éxito, salta a la pestaña «Reproduciendo»
  const run = async (call: () => Promise<unknown>, ok: string, goNow = false) => {
    try { await call(); setNotice({ text: ok }); if (goNow) setTab(0); } catch (e) { setNotice({ text: (e as Error).message, bad: true }); }
    setTimeout(P.refresh, 500);
  };
  const playLiked = (item: Item, rest: Item[]) => run(() => lib.playItem(item, rest), `▶ ${item.label}`, true);
  const playAll = (item: Item) => run(() => lib.playItem(item, []), `▶ ${item.label}`, true);
  const onAdd = (item: Item) => run(() => lib.addToQueue(item.uri), `+ en cola: ${item.label}`);

  useInput((input, key) => {
    if (is('quit', input, key)) return exit();
    if (is('nextTab', input, key)) return setTab((t) => (t + 1) % TABS.length);
    if (is('prevTab', input, key)) return setTab((t) => (t + TABS.length - 1) % TABS.length);
    if (is('devices', input, key)) return setDevices(true);
    if (inDrill && is('back', input, key)) return setDrill(null);
    if (tab === 5 && /^[1-3]$/.test(input)) return setHist(Number(input) - 1);
    const { pb, at, act } = P;
    if (!pb) return;
    const pos = progressAt(pb, at, Date.now());
    const vol = pb.device.volume_percent ?? 0;
    if (is('playPause', input, key)) act({ is_playing: !pb.is_playing }, pb.is_playing ? sp.pause : sp.play);
    else if (is('next', input, key)) act({}, sp.next);
    else if (is('prev', input, key)) act({}, sp.previous);
    else if (is('seekFwd', input, key)) act({ progress_ms: pos + 5000 }, () => sp.seek(pos + 5000));
    else if (is('seekBack', input, key)) act({ progress_ms: Math.max(0, pos - 5000) }, () => sp.seek(pos - 5000));
    else if (is('volUp', input, key)) act((p) => ({ device: { ...p.device, volume_percent: Math.min(100, vol + 5) } }), () => sp.setVolume(vol + 5));
    else if (is('volDown', input, key)) act((p) => ({ device: { ...p.device, volume_percent: Math.max(0, vol - 5) } }), () => sp.setVolume(vol - 5));
    else if (is('shuffle', input, key)) act({ shuffle_state: !pb.shuffle_state }, () => sp.setShuffle(!pb.shuffle_state));
    else if (is('repeat', input, key)) act({ repeat_state: REPEAT_NEXT[pb.repeat_state] }, () => sp.setRepeat(REPEAT_NEXT[pb.repeat_state]));
  }, { isActive: !editing && !devices });

  const L = (a: keyof typeof keys) => keyLabel(keys[a]);
  const hint = `${L('playPause')} play/pausa · ${L('next')}/${L('prev')} pista · ${L('seekBack')}/${L('seekFwd')} ±5s · ${L('volUp')}/${L('volDown')} vol · ${L('shuffle')} shuffle · ${L('repeat')} repeat\n${L('nextTab')} pestaña · ${L('devices')} dispositivo · ${L('quit')} salir`;
  const listHint = inDrill ? `↑/↓ mover · enter reproducir desde aquí · ${L('filter')} filtrar · ${L('addQueue')} cola · ${L('back')} volver`
    : tab === 5 ? `1/2/3 recientes · más escuchadas · artistas top · ↑/↓ mover · enter reproducir · ${L('filter')} filtrar${hist < 2 ? ` · ${L('addQueue')} cola` : ''}`
    : tab === 3 ? `↑/↓ mover · enter reproducir · ${L('filter')} filtrar · ${L('addQueue')} cola`
    : `↑/↓ mover · enter abrir · ${L('playAll')} reproducir todo · ${L('filter')} filtrar`;

  const drillLoader = drill ? lib.loadTracksOf(drill.item) : null;

  const width = Math.max(20, columns - 2);
  const item = P.pb?.item;
  const err = notice?.bad ? notice.text : P.error;
  const lists = [lib.loadPlaylists, lib.loadAlbums, lib.loadLiked];
  const show = (i: number) => (tab === i && !devices && !(inDrill && i >= 1 && i <= 3) ? 'flex' : 'none');

  return (
    <Box flexDirection="column" paddingX={1} width={columns} height={rows}>
      <Box>
        <Text bold color={theme.accent}>♫ </Text>
        {TABS.map((t, i) => (
          <Text key={t} bold={i === tab} inverse={i === tab} color={i === tab ? theme.accent : undefined} dimColor={i !== tab}>{` ${t} `}</Text>
        ))}
      </Box>
      {tab !== 0 && item && <Text dimColor wrap="truncate-end">{P.pb?.is_playing ? '▶' : '⏸'} {item.name} — {item.artists?.map((a) => a.name).join(', ')}</Text>}
      <Box flexDirection="column" marginTop={1} flexGrow={1}>
        <Box display={show(0)}><NowPlaying pb={P.pb} at={P.at} now={P.now} loaded={P.loaded} active={tab === 0} width={width} columns={columns} rows={rows} /></Box>
        {lists.map((load, i) => (
          <Box key={i} display={show(i + 1)}>
            <List load={load} active={tab === i + 1 && !inDrill} blocked={devices} onEditing={setEditing} onAdd={i === 2 ? onAdd : undefined}
              onEnter={i === 2 ? playLiked : (it) => setDrill({ item: it, tab: i + 1 })} onPlayAll={i === 2 ? undefined : playAll} />
          </Box>
        ))}
        {drill && drillLoader && (
          <Box key={drill.item.id} display={inDrill && !devices ? 'flex' : 'none'} flexDirection="column">
            <Text bold color={theme.accent}>‹ {drill.item.label}</Text>
            <List load={drillLoader} active={inDrill} blocked={devices} onEditing={setEditing} onAdd={onAdd}
              onEnter={(t) => run(() => lib.playInContext(drill.item, t), `▶ ${t.label}`, true)} />
          </Box>
        )}
        <Box display={show(4)}><Queue active={tab === 4 && !devices} /></Box>
        <Box display={show(5)} flexDirection="column">
          <Text bold color={theme.accent}>{HIST.map(([n], i) => `${i + 1} ${n}`).join('   ')}  <Text dimColor>({HIST[hist]![0]})</Text></Text>
          <List key={hist} load={HIST[hist]![1]} active={tab === 5 && !devices} blocked={devices} onEditing={setEditing}
            onAdd={hist < 2 ? onAdd : undefined} onEnter={hist < 2 ? playLiked : (it) => playAll(it)} />
        </Box>
        {devices && <Devices onClose={() => setDevices(false)} onDone={(text, bad) => { setNotice({ text, bad }); setTimeout(P.refresh, 800); }} />}
      </Box>
      {notice && !notice.bad && <Text color={theme.accent}>{notice.text}</Text>}
      {err && <Text color={theme.error}>{err}</Text>}
      <Box marginTop={1}>
        <Text dimColor>
          {tab >= 1 && tab <= 3 || tab === 5 ? `${listHint}\n` : ''}
          {hint}
        </Text>
      </Box>
    </Box>
  );
}
