import { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import { getQueue } from '../library.js';
import type { Item } from '../library.js';
import { Row } from './List.js';
import { useConfig } from './useConfig.js';

export function Queue({ active }: { active: boolean }) {
  const { theme } = useConfig();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const tick = () => getQueue().then((q) => { setItems(q); setError(null); }, (e: Error) => setError(e.message));
    tick();
    const t = setInterval(tick, 3000);
    return () => clearInterval(t);
  }, [active]);

  return (
    <Box flexDirection="column">
      {items?.length === 0 && <Text dimColor>La cola está vacía. Añade con «a» desde «Me gusta».</Text>}
      {items?.slice(0, 15).map((i, n) => <Row key={`${i.id}-${n}`} item={i} selected={false} />)}
      {items && items.length > 15 && <Text dimColor>… y {items.length - 15} más</Text>}
      {!items && !error && <Text dimColor>Cargando…</Text>}
      {error && <Text color={theme.error}>{error}</Text>}
    </Box>
  );
}
