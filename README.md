# spotify-cli

**Español** · [English](#english)

Mando a distancia de Spotify para el terminal: ves lo que suena (con carátula y letra sincronizada), recorres tu biblioteca, gestionas la cola y cambias de dispositivo sin salir de la consola. Hecho con TypeScript y React ([Ink](https://github.com/vadimdemedes/ink)).

> **No reproduce audio.** Controla un dispositivo de Spotify que ya tengas abierto (app de escritorio, móvil, altavoz...). Necesita una cuenta **Premium** y tu propio *Client ID* de Spotify (ver [Instalación](#instalación)).

![Terminal con spotify-cli en la pestaña Reproduciendo: carátula de un sol sobre el mar, título, barra de progreso en 1:23 de 3:34, letra sincronizada con una línea resaltada, cola «A continuación» y panel con álbum, artista y pista.](docs/captura.png)

<sub>Captura de la interfaz real con **datos de ejemplo** (canción, artista y letra inventados, carátula generada para la ocasión, API de Spotify simulada). No muestra ninguna cuenta ni biblioteca reales.</sub>

## Qué ofrece

- **Reproduciendo:** pista, artista, álbum, barra de progreso, volumen, *shuffle* y *repeat*. En pantallas anchas (110 columnas o más) añade **letra sincronizada**, la cola y un panel de información.
- **Carátula:** imagen real en Ghostty y Kitty; en el resto de terminales con color verdadero, dibujada con bloques ANSI.
- **Biblioteca:** playlists, álbumes, canciones que te gustan, cola e **historial** (recientes, más escuchadas y artistas top), con filtro de texto.
- **Dispositivos:** selector para transferir la reproducción.
- **Personalizable:** 5 temas de color y atajos de teclado configurables.

## Requisitos

- Node.js 20 o superior.
- Cuenta de Spotify Premium (según Spotify, la API de control de reproducción lo exige; el programa muestra un aviso claro si falta).
- Una aplicación registrada en [developer.spotify.com](https://developer.spotify.com/dashboard) con esta *Redirect URI*:

  ```
  http://127.0.0.1:8888/callback
  ```

- Opcional, para la carátula como imagen: [Ghostty](https://ghostty.org) o Kitty.

## Instalación

```sh
git clone https://github.com/Dunlag/spotify-cli.git
cd spotify-cli
npm install
export SPOTIFY_CLIENT_ID="tu-client-id"
```

El Client ID no es un secreto (el inicio de sesión usa PKCE, sin *client secret*), pero tampoco se guarda en el repositorio.

## Uso

```sh
npm start -- auth login    # abre el navegador y guarda la sesión
npm start                  # abre la interfaz
npm start -- auth logout   # borra la sesión
npm start -- config        # crea config.json si no existe y muestra su ruta
```

Para tener el comando `spotify-cli` en todo el sistema:

```sh
npm run build
npm link
```

### Atajos por defecto

| Tecla | Acción |
| --- | --- |
| `espacio` | Play / pausa |
| `n` / `p` | Pista siguiente / anterior |
| `←` / `→` | Retroceder / avanzar 5 s |
| `+` / `-` | Volumen ±5 |
| `s` | Shuffle |
| `l` | Repeat (off → lista → pista) |
| `tab` / `shift+tab` | Pestaña siguiente / anterior |
| `d` | Selector de dispositivo |
| `q` | Salir |

En las listas: `↑`/`↓` mover, `enter` abrir o reproducir, `r` reproducir entera, `a` añadir a la cola, `/` filtrar, `b` o `backspace` volver. En el Historial, `1`, `2` y `3` cambian entre recientes, más escuchadas y artistas top.

### Configuración

`spotify-cli config` crea el archivo con los valores por defecto y muestra dónde está (`~/.config/spotify-cli/config.json` en Linux y macOS; `%APPDATA%\spotify-cli\config.json` en Windows).

```json
{
  "theme": "purple",
  "colors": { "accent": "#ff8800" },
  "cover": "auto",
  "coverRows": 40,
  "keys": { "next": "j", "volUp": ["+", "="] }
}
```

| Clave | Valores |
| --- | --- |
| `theme` | `green` (por defecto), `purple`, `blue`, `amber`, `mono` |
| `colors` | Cambia `accent`, `accentBright`, `warn` o `error` con un nombre de color o un hex `#rrggbb` |
| `cover` | `auto` (por defecto), `image`, `blocks` u `off` |
| `panels` | `{ "lyrics": true, "queue": true, "info": true }`: paneles de «Reproduciendo» en pantalla ancha |
| `coverRows` | Alto máximo de la carátula en filas, de 6 a 40 |
| `keys` | Una tecla o lista de teclas por acción |

Un `config.json` inválido no rompe nada: se avisa por stderr de lo que se ignora y se usan los valores por defecto.

Variables de entorno: `SPOTIFY_CLIENT_ID` (obligatoria), `SPOTIFY_CLI_CONFIG` (ruta alternativa al `config.json`) y `SPOTIFY_CLI_KEYRING_SERVICE` (otro nombre para la entrada del llavero, útil en pruebas).

## Cómo funciona

- **Sesión:** flujo *Authorization Code* con PKCE. `auth login` abre un servidor HTTP temporal en `127.0.0.1:8888`, abre el navegador y espera la respuesta (2 minutos como máximo). El *refresh token* se guarda en el llavero del sistema con `@napi-rs/keyring`; el *access token* solo vive en memoria. Permisos pedidos: lectura y control de la reproducción, playlists privadas, biblioteca, historial reciente y artistas/pistas top.
- **Reproducción:** la interfaz consulta el estado del reproductor cada segundo y lo interpola en local para que la barra avance entre consultas. Las acciones se aplican primero en pantalla y luego se envían a la API.
- **API:** cliente propio sobre `fetch`, sin librería de Spotify. Respeta `Retry-After` en los 429 y traduce los errores habituales («no hay dispositivo activo», «requiere Premium», «sin autorización») a mensajes claros.
- **Carátula:** en Ghostty y Kitty se envía una vez como imagen con el protocolo gráfico de Kitty y se coloca con *placeholders* Unicode, de modo que Ink la trata como texto. En el resto se reduce y se dibuja con caracteres de cuadrante (cada celda representa 2×2 píxeles con dos colores). Dentro de tmux o screen `auto` usa bloques.
- **Letra:** se pide a [lrclib.net](https://lrclib.net) (gratis, sin clave) enviando título, artista, álbum y duración de la pista que suena. Se desactiva con `"panels": { "lyrics": false }`.

```
src/
  cli.tsx        Punto de entrada y subcomandos
  auth.ts        Login PKCE, llavero y renovación del token
  api.ts         Cliente de la Web API de Spotify
  player.ts      Endpoints de reproducción
  library.ts     Playlists, álbumes, Me gusta, cola y dispositivos
  cover.ts       Carátula: imagen Kitty o bloques ANSI
  lyrics.ts      Letra desde lrclib
  config.ts      Temas, atajos y carga del config.json
  ui/            Componentes Ink
test/            Pruebas con node:test
```

## Pruebas

```sh
npm test            # pruebas
npm run typecheck   # tipos
npm run build       # compila a dist/
```

`npm test` ejecuta 21 pruebas con `node:test` sobre el flujo PKCE (vector de la RFC 7636 y comprobación del `state`), el cliente de API (429 con `Retry-After`, 204, errores de dispositivo, Premium y autorización), la configuración, el dibujo de la carátula y el análisis de la letra. No llaman a Spotify.

## Limitaciones

- Hace falta un dispositivo de Spotify activo; si no hay ninguno, abre Spotify y elígelo con `d`.
- Spotify solo permite listar las pistas de playlists propias o colaborativas. Las demás se pueden reproducir enteras con `r`, pero no abrir.
- Las listas se cargan de 10 en 10, el máximo para una app en *Development Mode*.
- El puerto 8888 debe estar libre durante el inicio de sesión.
- No hay integración continua configurada en el repositorio.

## Licencia

[MIT](LICENSE).

---

## English

**[Español](#spotify-cli)** · English

A Spotify remote control for the terminal: see what is playing (with cover art and synced lyrics), browse your library, manage the queue and switch devices without leaving the console. Built with TypeScript and React ([Ink](https://github.com/vadimdemedes/ink)).

> **It does not play audio.** It controls a Spotify device you already have open (desktop app, phone, speaker...). It needs a **Premium** account and your own Spotify *Client ID* (see [Install](#install)).

![Terminal running spotify-cli on the Now Playing tab: cover art showing a sun over the sea, title, progress bar at 1:23 of 3:34, synced lyrics with one highlighted line, an "Up next" queue and a panel with album, artist and track.](docs/captura.png)

<sub>Screenshot of the real interface with **sample data** (made-up song, artist and lyrics, generated cover art, simulated Spotify API). It shows no real account or library.</sub>

### Features

- **Now Playing:** track, artist, album, progress bar, volume, shuffle and repeat. On wide screens (110 columns or more) it adds **synced lyrics**, the queue and an info panel.
- **Cover art:** a real image in Ghostty and Kitty; elsewhere with truecolor, drawn with ANSI blocks.
- **Library:** playlists, albums, liked songs, queue and **history** (recent, most played and top artists), with text filter.
- **Devices:** picker to transfer playback.
- **Customisable:** 5 colour themes and configurable key bindings.

### Requirements

- Node.js 20 or later.
- Spotify Premium account (Spotify's playback-control API requires it, per its documentation; the app shows a clear message if it is missing).
- An app registered at [developer.spotify.com](https://developer.spotify.com/dashboard) with this redirect URI: `http://127.0.0.1:8888/callback`
- Optional, for cover art as an image: [Ghostty](https://ghostty.org) or Kitty.

### Install

```sh
git clone https://github.com/Dunlag/spotify-cli.git
cd spotify-cli
npm install
export SPOTIFY_CLIENT_ID="your-client-id"
```

The Client ID is not a secret (sign-in uses PKCE, with no client secret), but it is not kept in the repository either.

### Usage

```sh
npm start -- auth login    # opens the browser and stores the session
npm start                  # opens the interface
npm start -- auth logout   # deletes the session
npm start -- config        # creates config.json if missing and prints its path
```

To get a `spotify-cli` command system-wide:

```sh
npm run build
npm link
```

Default keys: `space` play/pause, `n`/`p` next/previous track, `←`/`→` seek 5 s, `+`/`-` volume, `s` shuffle, `l` repeat, `tab`/`shift+tab` switch tab, `d` device picker, `q` quit. In lists: `↑`/`↓` move, `enter` open or play, `r` play all, `a` add to queue, `/` filter, `b` or `backspace` back. In History, `1`, `2` and `3` switch between recent, most played and top artists.

Configuration lives in `config.json` (`spotify-cli config` creates it and prints its path): `theme` (`green`, `purple`, `blue`, `amber`, `mono`), `colors`, `cover` (`auto`, `image`, `blocks`, `off`), `coverRows` (6 to 40), `panels` and `keys`. An invalid file never breaks the app: ignored values are reported on stderr and defaults are used. Environment variables: `SPOTIFY_CLIENT_ID` (required), `SPOTIFY_CLI_CONFIG` (alternative config path) and `SPOTIFY_CLI_KEYRING_SERVICE` (alternative keyring entry, handy for tests).

### How it works

- **Session:** Authorization Code flow with PKCE. `auth login` starts a temporary HTTP server on `127.0.0.1:8888`, opens the browser and waits for the callback (2 minutes at most). The refresh token is stored in the operating system keyring through `@napi-rs/keyring`; the access token lives only in memory.
- **Playback:** the UI polls the player state every second and interpolates it locally so the progress bar moves between polls. Actions are applied on screen first and then sent to the API.
- **API:** a small client on top of `fetch`, with no Spotify library. It honours `Retry-After` on 429 responses and turns common errors (no active device, Premium required, unauthorised) into clear messages.
- **Cover art:** in Ghostty and Kitty it is sent once as an image over the Kitty graphics protocol and placed with Unicode placeholders, so Ink treats it as text. Elsewhere it is downscaled and drawn with quadrant characters (each cell stands for 2×2 pixels in two colours). Inside tmux or screen `auto` uses blocks.
- **Lyrics:** fetched from [lrclib.net](https://lrclib.net) (free, no key), sending the title, artist, album and duration of the playing track. Disable with `"panels": { "lyrics": false }`.

### Tests

```sh
npm test            # tests
npm run typecheck   # types
npm run build       # compiles to dist/
```

`npm test` runs 21 `node:test` tests covering the PKCE flow (RFC 7636 vector and `state` check), the API client (429 with `Retry-After`, 204, device, Premium and authorisation errors), configuration, cover-art drawing and lyrics parsing. They never call Spotify.

### Limitations

- An active Spotify device is required; if there is none, open Spotify somewhere and pick it with `d`.
- Spotify only lets you list tracks of your own or collaborative playlists. Others can be played whole with `r`, but not opened.
- Lists load 10 items at a time, the maximum for an app in Development Mode.
- Port 8888 must be free while signing in.
- The repository has no continuous integration configured.

### Licence

[MIT](LICENSE).
