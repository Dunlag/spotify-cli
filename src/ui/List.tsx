import { useEffect, useRef, useState } from 'react';
import { Box, Text, useInput, useWindowSize } from 'ink';
import type { Item, Loader } from '../library.js';
import { useConfig } from './useConfig.js';

const CHROME = 12; // pestañas, avisos, pie de la lista y ayuda

export const matches = (i: Item, q: string) => `${i.label} ${i.sub}`.toLowerCase().includes(q.toLowerCase());

export function Row({ item, selected }: { item: Item; selected: boolean }) {
  const { theme } = useConfig();
  return (
    <Box>
      <Text color={selected ? theme.accentBright : undefined} bold={selected} wrap="truncate-end">
        <Text color={theme.accent}>{selected ? '▍' : ' '}</Text> {item.label}
        <Text dimColor>{item.sub ? `  ${item.sub}` : ''}</Text>
      </Text>
    </Box>
  );
}

interface Props {
  load: Loader;
  active: boolean;
  blocked: boolean; // otro overlay (dispositivos) tiene el teclado
  onEditing: (e: boolean) => void;
  onEnter: (item: Item, rest: Item[]) => void;
  onAdd?: (item: Item) => void;
  onPlayAll?: (item: Item) => void; // «r»: reproducir el contexto entero
}

// Lista paginada (limit<=10) con carga perezosa al acercarse al final y filtro con "/".
export function List({ load, active, blocked, onEditing, onEnter, onAdd, onPlayAll }: Props) {
  const { theme, is } = useConfig();
  const ROWS = Math.max(5, useWindowSize().rows - CHROME); // llena la pantalla
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const loading = useRef(false);

  const visible = filter ? items.filter((i) => matches(i, filter)) : items;
  const done = total !== null && offset.current >= total;

  const more = async () => {
    if (loading.current || done) return;
    loading.current = true;
    try {
      const p = await load(offset.current);
      offset.current += Math.max(p.count, 1);
      setTotal(p.total);
      setItems((prev) => [...prev, ...p.items]);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setTotal(offset.current); // no reintentar en bucle
    } finally {
      loading.current = false;
    }
  };

  // Carga la primera página al activarse y sigue cargando si el cursor está cerca del final
  // (con filtro, hasta llenar la pantalla; ponytail: filtro sólo sobre lo cargado).
  useEffect(() => {
    if (!active) return;
    const need = filter ? visible.length < ROWS : visible.length - cursor <= 3;
    if (total === null || need) void more();
  });

  const setEdit = (e: boolean) => { setEditing(e); onEditing(e); };

  useInput((input, key) => {
    if (editing) {
      if (key.return) setEdit(false);
      else if (key.escape) { setFilter(''); setEdit(false); setCursor(0); }
      else if (key.backspace || key.delete) { setFilter((f) => f.slice(0, -1)); setCursor(0); }
      else if (input && !key.ctrl && !key.meta && !key.tab) { setFilter((f) => f + input); setCursor(0); }
      return;
    }
    if (key.upArrow) setCursor((c) => Math.max(0, c - 1));
    else if (key.downArrow) setCursor((c) => Math.min(visible.length - 1, c + 1));
    else if (is('filter', input, key)) setEdit(true);
    else if (key.escape && filter) { setFilter(''); setCursor(0); }
    else if (key.return && visible[cursor]) onEnter(visible[cursor]!, visible.slice(cursor + 1));
    else if (is('playAll', input, key) && visible[cursor]) onPlayAll?.(visible[cursor]!);
    else if (is('addQueue', input, key) && visible[cursor]?.kind === 'track') onAdd?.(visible[cursor]!);
  }, { isActive: active && !blocked });

  const start = Math.max(0, Math.min(cursor - Math.floor(ROWS / 2), visible.length - ROWS));
  return (
    <Box flexDirection="column">
      {(editing || filter) && <Text color={theme.warn}>/{filter}{editing ? '█' : ''}</Text>}
      {visible.slice(start, start + ROWS).map((i, n) => <Row key={`${i.id}-${start + n}`} item={i} selected={start + n === cursor} />)}
      {total === 0 && !error && <Text dimColor>Vacío.</Text>}
      {total !== null && total > 0 && visible.length === 0 && done && <Text dimColor>Sin resultados.</Text>}
      <Text dimColor>{visible.length}{filter ? ` filtrados de ${items.length}` : ''} · {items.length}/{total ?? '…'} cargados</Text>
      {error && <Text color={theme.error}>{error}</Text>}
    </Box>
  );
}
