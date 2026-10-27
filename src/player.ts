import { api } from './api.js';

export type Repeat = 'off' | 'context' | 'track';
export interface Playback {
  is_playing: boolean;
  progress_ms: number | null;
  shuffle_state: boolean;
  repeat_state: Repeat;
  device: { id: string | null; name: string; volume_percent: number | null; supports_volume?: boolean };
  item: { id?: string; name: string; duration_ms: number; track_number?: number; explicit?: boolean; artists?: { name: string }[]; album?: { name: string; release_date?: string; total_tracks?: number; images?: { url: string; width: number | null }[] }; show?: { name: string } } | null;
}

export const getPlayback = () => api<Playback>('/me/player');
export const play = (body?: object) => api('/me/player/play', { method: 'PUT', body });
export const pause = () => api('/me/player/pause', { method: 'PUT' });
export const next = () => api('/me/player/next', { method: 'POST' });
export const previous = () => api('/me/player/previous', { method: 'POST' });
export const seek = (ms: number) => api('/me/player/seek', { method: 'PUT', query: { position_ms: Math.max(0, Math.round(ms)) } });
export const setVolume = (p: number) => api('/me/player/volume', { method: 'PUT', query: { volume_percent: Math.min(100, Math.max(0, Math.round(p))) } });
export const setShuffle = (on: boolean) => api('/me/player/shuffle', { method: 'PUT', query: { state: on } });
export const setRepeat = (s: Repeat) => api('/me/player/repeat', { method: 'PUT', query: { state: s } });
