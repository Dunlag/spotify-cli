# spotify-cli

**English** · [Español](#español)

Spotify remote control for the terminal: a TUI built with [Ink](https://github.com/vadimdemedes/ink) (React) that shows what's playing, cover art included (a real image in Ghostty/Kitty, ANSI truecolor blocks elsewhere), and lets you browse your library, manage the queue and switch devices without leaving the console. It doesn't play audio itself: it drives a Spotify Connect device you already have open. Sign-in uses OAuth PKCE with your own Client ID (`SPOTIFY_CLIENT_ID`), and the refresh token lives in the system keyring.

License: MIT.

## Español

Control remoto de Spotify para el terminal. Una TUI hecha con [Ink](https://github.com/vadimdemedes/ink) (React) que muestra lo que está sonando, con carátula incluida, y permite navegar tu biblioteca, gestionar la cola y cambiar de dispositivo sin salir de la consola.

No reproduce audio por sí mismo: maneja la reproducción de un dispositivo Spotify Connect que ya tengas abierto (la app de escritorio, el móvil, un altavoz…).

## Qué tiene

- **Reproduciendo**: pista, artista, álbum, barra de progreso, volumen y carátula como imagen real en Ghostty/Kitty (o dibujada con bloques ANSI truecolor en otros terminales).
- En pantalla ancha, junto a la tarjeta: **letra sincronizada**, **A continuación** (cola) e **Info** del álbum.
- **Historial**: recientes, pistas más escuchadas y artistas top (teclas `1`/`2`/`3`).
- **Playlists** y **Álbumes**: tus listas guardadas; se pueden abrir para ver sus pistas o reproducir enteras.
- **Me gusta**: tus canciones guardadas.
- **Cola**: lo que viene a continuación.
- **Dispositivos**: selector para transferir la reproducción a otro dispositivo.
- Filtro de texto en las listas, añadir a la cola, shuffle, repeat, seek y volumen.
- Temas de color y atajos de teclado configurables.

## Requisitos

- Node.js 20 o superior.
- Cuenta de Spotify **Premium** (la API de control de reproducción lo exige).
- Una app registrada en [developer.spotify.com](https://developer.spotify.com/dashboard) con esta Redirect URI:

  ```
  http://127.0.0.1:8888/callback
  ```

- Para la carátula como imagen: [Ghostty](https://ghostty.org) o Kitty (protocolo gráfico de Kitty). En cualquier otro terminal con truecolor se dibuja con bloques.

## Instalación

```sh
git clone https://github.com/Dunlag/spotify-cli.git
cd spotify-cli
npm install
```

Define el Client ID de tu app como variable de entorno. No es un secreto (el login usa PKCE, sin client secret), pero tampoco va en el repo:

```sh
export SPOTIFY_CLIENT_ID="tu-client-id"
```

## Uso

```sh
npm start -- auth login    # abre el navegador y guarda la sesión
npm start                  # abre la TUI
npm start -- auth logout   # borra la sesión
npm start -- config        # crea el config.json si no existe y muestra su ruta
```

Para tenerlo como comando `spotify-cli`:

```sh
npm run build
npm link
```

### Atajos por defecto

| Tecla | Acción |
|---|---|
| `espacio` | Play / pausa |
| `n` / `p` | Pista siguiente / anterior |
| `←` / `→` | Retroceder / avanzar 5 s |
| `+` / `-` | Volumen ±5 |
| `s` | Shuffle |
| `l` | Repeat (off → contexto → pista) |
| `tab` / `shift+tab` | Pestaña siguiente / anterior |
| `d` | Selector de dispositivo |
| `q` | Salir |

En las listas:

| Tecla | Acción |
|---|---|
| `↑` / `↓` | Mover la selección |
| `enter` | Abrir la playlist o álbum, o reproducir la pista |
| `r` | Reproducir entera la playlist o álbum seleccionado |
| `a` | Añadir la pista a la cola |
| `/` | Filtrar |
| `b` / `backspace` | Volver |

## Configuración

`spotify-cli config` crea el archivo con los valores por defecto y muestra dónde está:

- Linux / macOS: `$XDG_CONFIG_HOME/spotify-cli/config.json` (o `~/.config/spotify-cli/config.json`)
- Windows: `%APPDATA%\spotify-cli\config.json`

```json
{
  "theme": "purple",
  "colors": { "accent": "#ff8800" },
  "cover": "auto",
  "coverRows": 40,
  "keys": {
    "next": "j",
    "volUp": ["+", "="]
  }
}
```

| Clave | Valores |
|---|---|
| `theme` | `green` (por defecto), `purple`, `blue`, `amber`, `mono` |
| `colors` | Sobrescribe `accent`, `accentBright`, `warn` o `error` del tema con un nombre de color de chalk o un hex `#rrggbb` |
| `cover` | `auto` (por defecto: imagen en Ghostty/Kitty, bloques en el resto), `image`, `blocks` u `off` |
| `panels` | `{ "lyrics": true, "queue": true, "info": true }`: paneles de la pestaña «Reproduciendo» en pantalla ancha (≥110 columnas) |
| `coverRows` | Alto máximo de la carátula en filas, entre 6 y 40 |
| `keys` | Una tecla o lista de teclas por acción: un carácter, o `space`, `enter`, `esc`, `tab`, `shift+tab`, `backspace`, `left`, `right`, `up`, `down` |

Las acciones configurables son `playPause`, `next`, `prev`, `seekFwd`, `seekBack`, `volUp`, `volDown`, `shuffle`, `repeat`, `devices`, `quit`, `nextTab`, `prevTab`, `filter`, `addQueue`, `playAll` y `back`. `↑`/`↓` y `enter` en las listas son fijas.

Un config inválido no rompe nada: se avisa por stderr de lo que se ignora y se usan los valores por defecto.

### Variables de entorno

| Variable | Para qué |
|---|---|
| `SPOTIFY_CLIENT_ID` | Client ID de tu app de Spotify. Obligatoria. |
| `SPOTIFY_CLI_CONFIG` | Ruta alternativa al `config.json`. |
| `SPOTIFY_CLI_KEYRING_SERVICE` | Nombre alternativo de la entrada del keyring, para que las pruebas no pisen la sesión real. |

## Cómo funciona

**Autenticación.** `auth login` usa el flujo Authorization Code con PKCE: levanta un servidor HTTP temporal en `127.0.0.1:8888`, abre el navegador en la página de autorización de Spotify y espera el callback (2 minutos como máximo). El refresh token se guarda en el almacén de credenciales del sistema operativo (Credential Manager en Windows, Keychain en macOS, Secret Service en Linux) mediante `@napi-rs/keyring`; nunca se escribe en disco en claro. El access token vive sólo en memoria y se renueva solo.

Los permisos que se piden son `user-read-playback-state`, `user-modify-playback-state`, `user-read-currently-playing`, `playlist-read-private`, `user-library-read`, `user-read-recently-played` y `user-top-read`. Si ya tenías sesión de antes, repite `auth login` para el Historial.

**Letra.** Se pide a [lrclib.net](https://lrclib.net) (gratis, sin clave) enviándole título, artista, álbum y duración de la pista que suena. Para desactivarlo: `"panels": { "lyrics": false }`.

**Reproducción.** La TUI consulta el estado del reproductor a la Web API de Spotify y lo interpola localmente para que la barra de progreso avance entre consultas. Las acciones se aplican primero en pantalla y luego se envían a la API.

**Carátula.** Se descarga el JPEG del álbum. En Ghostty/Kitty se transmite una sola vez como imagen real con el protocolo gráfico de Kitty y se coloca con *placeholders Unicode* (`U+10EEEE`), de modo que Ink la trata como texto y la repinta sin problemas; al salir se borra. En el resto de terminales se reduce y se dibuja con caracteres de cuadrante (`▘▝▀▖▌…`): cada celda representa 2×2 píxeles con dos colores. Dentro de tmux/screen `auto` usa bloques. Si el terminal es demasiado pequeño, no se muestra.

### Estructura

```
src/
  cli.tsx        Punto de entrada y subcomandos
  auth.ts        Login PKCE, keyring y renovación del token
  api.ts         Cliente de la Web API de Spotify
  player.ts      Endpoints de reproducción
  library.ts     Playlists, álbumes, Me gusta, cola y dispositivos
  cover.ts       Carátula: imagen Kitty o bloques ANSI
  config.ts      Temas, atajos y carga del config.json
  ui/            Componentes Ink (App, NowPlaying, List, Queue, Devices)
test/            Pruebas con node:test
```

## Limitaciones

- Hace falta un dispositivo Spotify activo; si no hay ninguno, abre Spotify en algún sitio y elige el dispositivo con `d`.
- Spotify sólo deja listar las pistas de playlists propias o colaborativas. Las demás se pueden reproducir enteras con `r`, pero no abrir.
- Las listas se cargan de 10 en 10, que es el máximo que permite una app de Spotify en Development Mode.
- El puerto 8888 debe estar libre durante el login.

## Desarrollo

```sh
npm test            # pruebas
npm run typecheck   # tipos
npm run build       # compila a dist/
```
