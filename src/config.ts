import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export interface Theme { accent: string; accentBright: string; warn: string; error: string }
// Colores: nombres de chalk («green», «magentaBright»…) o hex «#rrggbb».
export const THEMES: Record<string, Theme> = {
  green: { accent: 'green', accentBright: 'greenBright', warn: 'yellow', error: 'red' },
  purple: { accent: 'magenta', accentBright: 'magentaBright', warn: 'yellow', error: 'red' },
  blue: { accent: 'blue', accentBright: 'cyanBright', warn: 'yellow', error: 'red' },
  amber: { accent: 'yellow', accentBright: 'yellowBright', warn: 'cyan', error: 'red' },
  mono: { accent: 'white', accentBright: 'whiteBright', warn: 'white', error: 'red' },
};

// Teclas: un carácter («n»), o uno de space/enter/esc/tab/shift+tab/backspace/left/right/up/down. Puede ser un array.
// ↑/↓ y enter en las listas no son configurables.
export const DEFAULT_KEYS = {
  playPause: 'space', next: 'n', prev: 'p', seekFwd: 'right', seekBack: 'left',
  volUp: ['+', '='], volDown: '-', shuffle: 's', repeat: 'l',
  devices: 'd', quit: 'q', nextTab: 'tab', prevTab: 'shift+tab',
  filter: '/', addQueue: 'a', playAll: 'r', back: ['b', 'backspace'],
} as const;
export type Action = keyof typeof DEFAULT_KEYS;
export type KeySpec = string | readonly string[];

export interface Config { theme: Theme; themeName: string; cover: 'blocks' | 'sixel' | 'off'; coverRows: number; cellPx: [number, number]; keys: Record<Action, KeySpec> }

export const defaults = (): Config => ({ theme: { ...THEMES.green! }, themeName: 'green', cover: 'blocks', coverRows: 16, cellPx: [10, 20], keys: { ...DEFAULT_KEYS } });

export function configPath() {
  if (process.env.SPOTIFY_CLI_CONFIG) return process.env.SPOTIFY_CLI_CONFIG;
  const base = process.platform === 'win32'
    ? process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
    : process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
  return join(base, 'spotify-cli', 'config.json');
}

const NAMED = new Set(['space', 'enter', 'esc', 'tab', 'shift+tab', 'backspace', 'left', 'right', 'up', 'down']);
const validSpec = (s: unknown): s is string => typeof s === 'string' && (s.length === 1 || NAMED.has(s));

// Nunca lanza: un config roto produce avisos y cae a los valores por defecto.
export function parseConfig(text: string): { config: Config; warnings: string[] } {
  const config = defaults();
  const warnings: string[] = [];
  let raw: any;
  try { raw = JSON.parse(text); } catch { return { config, warnings: ['config.json no es JSON válido; uso los valores por defecto.'] }; }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { config, warnings: ['config.json debe ser un objeto.'] };

  if (raw.theme !== undefined) {
    if (typeof raw.theme === 'string' && THEMES[raw.theme]) { config.theme = { ...THEMES[raw.theme]! }; config.themeName = raw.theme; }
    else warnings.push(`theme «${String(raw.theme)}» desconocido (${Object.keys(THEMES).join(', ')}).`);
  }
  if (raw.colors !== undefined) {
    for (const [k, v] of Object.entries(raw.colors ?? {})) {
      if (k in config.theme && typeof v === 'string') (config.theme as any)[k] = v;
      else warnings.push(`colors.${k} ignorado.`);
    }
  }
  if (raw.cover !== undefined) {
    if (raw.cover === 'blocks' || raw.cover === 'sixel' || raw.cover === 'off') config.cover = raw.cover;
    else warnings.push('cover debe ser «blocks», «sixel» u «off».');
  }
  if (raw.coverRows !== undefined) {
    if (Number.isInteger(raw.coverRows) && raw.coverRows >= 6 && raw.coverRows <= 40) config.coverRows = raw.coverRows;
    else warnings.push('coverRows debe ser un entero entre 6 y 40 (alto máximo de la carátula en filas).');
  }
  if (raw.cellPx !== undefined) {
    const ok = Array.isArray(raw.cellPx) && raw.cellPx.length === 2 && raw.cellPx.every((n: unknown) => Number.isInteger(n) && (n as number) >= 4 && (n as number) <= 64);
    if (ok) config.cellPx = [raw.cellPx[0], raw.cellPx[1]];
    else warnings.push('cellPx debe ser [ancho, alto] en píxeles de una celda, enteros entre 4 y 64.');
  }
  for (const [action, spec] of Object.entries(raw.keys ?? {})) {
    const list = Array.isArray(spec) ? spec : [spec];
    if (!(action in DEFAULT_KEYS)) warnings.push(`keys.${action}: acción desconocida.`);
    else if (!list.length || !list.every(validSpec)) warnings.push(`keys.${action}: tecla no válida.`);
    else config.keys[action as Action] = spec as KeySpec;
  }
  return { config, warnings };
}

export function loadConfig() {
  const p = configPath();
  return existsSync(p) ? parseConfig(readFileSync(p, 'utf8')) : { config: defaults(), warnings: [] as string[] };
}

export function initConfig() {
  const p = configPath();
  if (!existsSync(p)) {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify({ theme: 'green', cover: 'blocks', coverRows: 16, keys: DEFAULT_KEYS }, null, 2) + '\n');
  }
  return p;
}

type InkKey = { return: boolean; escape: boolean; tab: boolean; shift: boolean; backspace: boolean; delete: boolean;
  leftArrow: boolean; rightArrow: boolean; upArrow: boolean; downArrow: boolean };

export function matchKey(spec: KeySpec, input: string, key: InkKey): boolean {
  return (typeof spec === 'string' ? [spec] : spec).some((s) => {
    switch (s) {
      case 'space': return input === ' ';
      case 'enter': return key.return;
      case 'esc': return key.escape;
      case 'tab': return key.tab && !key.shift;
      case 'shift+tab': return key.tab && key.shift;
      case 'backspace': return key.backspace || key.delete;
      case 'left': return key.leftArrow;
      case 'right': return key.rightArrow;
      case 'up': return key.upArrow;
      case 'down': return key.downArrow;
      default: return input === s;
    }
  });
}

export const keyLabel = (spec: KeySpec) => {
  const s = typeof spec === 'string' ? spec : spec[0]!;
  return ({ space: 'espacio', left: '←', right: '→', up: '↑', down: '↓', backspace: '⌫', 'shift+tab': '⇧tab' } as Record<string, string>)[s] ?? s;
};
