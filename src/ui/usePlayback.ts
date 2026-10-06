import { useCallback, useEffect, useRef, useState } from 'react';
import * as sp from '../player.js';
import type { Playback } from '../player.js';

export const fmt = (ms: number) => {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Interpolación local entre polls: avanza con el reloj mientras suena.
export const progressAt = (pb: Playback, fetchedAt: number, now: number) => {
  const base = pb.progress_ms ?? 0;
  const p = pb.is_playing ? base + (now - fetchedAt) : base;
  return Math.min(p, pb.item?.duration_ms ?? p);
};

export function usePlayback() {
  const [state, setState] = useState<{ pb: Playback | null; at: number }>({ pb: null, at: 0 });
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return; // sin polls solapados (429 puede tardar)
    busy.current = true;
    try {
      setState({ pb: await sp.getPlayback(), at: Date.now() });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 1000);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [refresh]);

  // Actualización optimista + comando + resync.
  const act = async (patch: Partial<Playback> | ((p: Playback) => Partial<Playback>), call: () => Promise<unknown>) => {
    const { pb, at } = state;
    if (!pb) return;
    const t = Date.now();
    const cur = { ...pb, progress_ms: progressAt(pb, at, t) };
    setState({ pb: { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch) }, at: t });
    try { await call(); setError(null); } catch (e) { setError((e as Error).message); }
    setTimeout(refresh, 400);
  };

  return { pb: state.pb, at: state.at, now, error, loaded, act, refresh };
}
