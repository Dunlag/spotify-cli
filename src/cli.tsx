#!/usr/bin/env node
import { render } from 'ink';
import { getAccessToken, login, logout } from './auth.js';
import { App } from './ui/App.js';
import { ConfigContext } from './ui/useConfig.js';
import { configPath, initConfig, loadConfig } from './config.js';

const [cmd, sub] = process.argv.slice(2);

async function main() {
  if (cmd === 'auth' && sub === 'login') {
    console.log('Abriendo el navegador para autorizar…');
    await login();
    console.log('Sesión iniciada.');
  } else if (cmd === 'auth' && sub === 'logout') {
    console.log(logout() ? 'Sesión cerrada (token borrado del keyring).' : 'No había sesión guardada.');
  } else if (cmd === 'config') {
    console.log(`Config: ${initConfig()}`);
  } else if (cmd) {
    console.log('Uso: spotify-cli [auth login | auth logout | config]');
  } else {
    if (!process.stdin.isTTY) throw new Error('Se necesita un terminal interactivo (TTY).');
    await getAccessToken(); // falla pronto con mensaje claro si no hay sesión
    const { config, warnings } = loadConfig();
    for (const w of warnings) console.error(`Config (${configPath()}): ${w}`);
    // Sixel necesita posiciones de pantalla fijas y que Ink no reescriba las líneas de la imagen.
    const sixel = config.cover === 'sixel';
    await render(<ConfigContext.Provider value={config}><App /></ConfigContext.Provider>, { alternateScreen: sixel, incrementalRendering: sixel }).waitUntilExit();
  }
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
