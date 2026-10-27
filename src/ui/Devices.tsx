import { useEffect, useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { getDevices, transferTo } from '../library.js';
import type { Device } from '../library.js';
import { useConfig } from './useConfig.js';

export function Devices({ onClose, onDone }: { onClose: () => void; onDone: (msg: string, bad?: boolean) => void }) {
  const { theme, is } = useConfig();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [cursor, setCursor] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDevices().then(setDevices, (e: Error) => setError(e.message));
  }, []);

  useInput((input, key) => {
    if (key.escape || is('devices', input, key) || is('quit', input, key)) onClose();
    else if (key.upArrow) setCursor((c) => Math.max(0, c - 1));
    else if (key.downArrow) setCursor((c) => Math.min((devices?.length ?? 1) - 1, c + 1));
    else if (key.return && devices?.[cursor]) {
      const d = devices[cursor]!;
      transferTo(d.id).then(() => onDone(`Reproduciendo en ${d.name}`), (e: Error) => onDone(e.message, true));
      onClose();
    }
  });

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.accent} paddingX={1}>
      <Text bold>Dispositivos</Text>
      {!devices && !error && <Text dimColor>Buscando…</Text>}
      {devices?.length === 0 && <Text color={theme.warn}>No hay dispositivos. Abre Spotify en algún aparato.</Text>}
      {devices?.map((d, n) => (
        <Text key={d.id} color={n === cursor ? theme.accentBright : undefined} bold={n === cursor}>
          <Text color={theme.accent}>{n === cursor ? "▍" : " "}</Text> {d.name} <Text dimColor>({d.type}){d.is_active ? ' · activo' : ''}</Text>
        </Text>
      ))}
      {error && <Text color={theme.error}>{error}</Text>}
      <Text dimColor>↑/↓ elegir · enter transferir · esc cerrar</Text>
    </Box>
  );
}
