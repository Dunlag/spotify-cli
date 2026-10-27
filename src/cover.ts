import { deflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';

// Carátula con caracteres de cuadrante ANSI truecolor: cada celda codifica 2x2 píxeles con sólo dos colores
// (texto + fondo), eligiendo la partición que menos error da. Con celdas 1:2, cols = 2*rows queda cuadrada.
interface Img { width: number; height: number; data: Uint8Array | Buffer }
type RGB = readonly [number, number, number];

// máscara: bit0=sup-izq, bit1=sup-der, bit2=inf-izq, bit3=inf-der -> glifo
const GLYPH = [' ', '▘', '▝', '▀', '▖', '▌', '▞', '▛', '▗', '▚', '▐', '▜', '▄', '▙', '▟', '█'];

const MIN_ROWS = 6;
const CHROME_ROWS = 12; // pestañas, márgenes, barra, tiempos, volumen y ayuda

// Filas/columnas de la carátula según el terminal; null si no cabe.
export function coverDims(termRows: number, termCols: number, maxRows: number) {
  const rows = Math.min(maxRows, termRows - CHROME_ROWS, Math.floor((termCols - 40) / 2));
  return rows >= MIN_ROWS ? { rows, cols: rows * 2 } : null;
}

export function toBlocks({ width, height, data }: Img, cols: number, rows: number): string[] {
  const W = cols * 2, H = rows * 2;
  // Promedio por cajas a W x H píxeles.
  const px: RGB[] = new Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor((x * width) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / W));
    const y0 = Math.floor((y * height) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / H));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * width + xx) * 4;
      r += data[i]!; g += data[i + 1]!; b += data[i + 2]!; n++;
    }
    px[y * W + x] = [r / n, g / n, b / n];
  }
  const mean = (cs: RGB[]): RGB => cs.length ? [0, 1, 2].map((k) => cs.reduce((s, c) => s + c[k]!, 0) / cs.length) as unknown as RGB : [0, 0, 0];
  const err = (cs: RGB[], m: RGB) => cs.reduce((s, c) => s + (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2, 0);
  const rgb = (c: RGB) => c.map(Math.round).join(';');

  const lines: string[] = [];
  for (let row = 0; row < rows; row++) {
    let line = '';
    for (let col = 0; col < cols; col++) {
      const p = [px[row * 2 * W + col * 2]!, px[row * 2 * W + col * 2 + 1]!, px[(row * 2 + 1) * W + col * 2]!, px[(row * 2 + 1) * W + col * 2 + 1]!];
      let best = 0, bestErr = Infinity, bestFg: RGB = p[0]!, bestBg: RGB = p[0]!;
      for (let m = 0; m < 16; m++) {
        const fg = p.filter((_, i) => m & (1 << i)), bg = p.filter((_, i) => !(m & (1 << i)));
        const mf = mean(fg), mb = mean(bg);
        const e = err(fg, mf) + err(bg, mb);
        if (e < bestErr - 1e-9) { best = m; bestErr = e; bestFg = fg.length ? mf : mb; bestBg = bg.length ? mb : mf; }
      }
      line += `\x1b[38;2;${rgb(bestFg)};48;2;${rgb(bestBg)}m${GLYPH[best]}`;
    }
    lines.push(line + '\x1b[0m');
  }
  return lines;
}

// --- Protocolo gráfico de Kitty (Ghostty, Kitty) con placeholders Unicode ---
// La imagen se transmite una vez fuera de Ink y en el árbol sólo hay texto (U+10EEEE + diacríticos de fila/columna,
// con el id de imagen en el color de primer plano), así que Ink puede mover y repintar la carátula como cualquier texto.
// Primeras 80 entradas de rowcolumn-diacritics.txt de Kitty (cols = 2*rows <= 80).
const DIACRITICS = [0x305, 0x30D, 0x30E, 0x310, 0x312, 0x33D, 0x33E, 0x33F, 0x346, 0x34A, 0x34B, 0x34C, 0x350, 0x351, 0x352, 0x357, 0x35B, 0x363, 0x364, 0x365, 0x366, 0x367, 0x368, 0x369, 0x36A, 0x36B, 0x36C, 0x36D, 0x36E, 0x36F, 0x483, 0x484, 0x485, 0x486, 0x487, 0x592, 0x593, 0x594, 0x595, 0x597, 0x598, 0x599, 0x59C, 0x59D, 0x59E, 0x59F, 0x5A0, 0x5A1, 0x5A8, 0x5A9, 0x5AB, 0x5AC, 0x5AF, 0x5C4, 0x610, 0x611, 0x612, 0x613, 0x614, 0x615, 0x616, 0x617, 0x657, 0x658, 0x659, 0x65A, 0x65B, 0x65D, 0x65E, 0x6D6, 0x6D7, 0x6D8, 0x6D9, 0x6DA, 0x6DB, 0x6DC, 0x6DF].map((c) => String.fromCodePoint(c));
const IMG_PX = 640;

export type CoverKind = 'image' | 'blocks' | 'off';

// Ghostty/Kitty hablan el protocolo; tmux/screen no lo dejan pasar sin configuración extra.
export const supportsKitty = (env: NodeJS.ProcessEnv = process.env) =>
  !env.TMUX && !env.STY && (env.TERM_PROGRAM === 'ghostty' || /ghostty|kitty/.test(env.TERM ?? '') || !!env.KITTY_WINDOW_ID);

export const coverKind = (mode: 'auto' | CoverKind, env?: NodeJS.ProcessEnv): CoverKind =>
  mode === 'auto' ? (supportsKitty(env) ? 'image' : 'blocks') : mode;

// RGBA escalado por promedio de cajas a w x h.
function scaleRGBA({ width, height, data }: Img, w: number, h: number): Buffer {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor((x * width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w));
    const y0 = Math.floor((y * height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * width + xx) * 4;
      r += data[i]!; g += data[i + 1]!; b += data[i + 2]!; n++;
    }
    out.set([r / n, g / n, b / n, 255], (y * w + x) * 4);
  }
  return out;
}

// Secuencias APC que transmiten la imagen (RGBA + zlib, en trozos de 4096) con colocación virtual cols x rows.
export function kittyTransmit(rgba: Buffer, px: number, id: number, cols: number, rows: number): string {
  const b64 = deflateSync(rgba).toString('base64');
  let out = '';
  for (let i = 0; i < b64.length; i += 4096) {
    const more = i + 4096 < b64.length ? 1 : 0;
    const head = i === 0 ? `a=T,U=1,f=32,s=${px},v=${px},o=z,i=${id},c=${cols},r=${rows},q=2,` : 'q=2,';
    out += `\x1b_G${head}m=${more};${b64.slice(i, i + 4096)}\x1b\\`;
  }
  return out;
}

export function placeholderLines(id: number, cols: number, rows: number): string[] {
  const fg = `\x1b[38;2;${(id >> 16) & 255};${(id >> 8) & 255};${id & 255}m`;
  return Array.from({ length: rows }, (_, r) =>
    fg + Array.from({ length: cols }, (_, c) => `\u{10EEEE}${DIACRITICS[r]}${DIACRITICS[c]}`).join('') + '\x1b[39m');
}

// Borra todas las imágenes de Kitty de este terminal (al salir).
export const kittyClear = () => process.stdout.write('\x1b_Ga=d,d=A,q=2\x1b\\');

let nextId = 100;
const cache = new Map<string, string[] | null>();

// Descarga (CDN público de Spotify, sin token) y decodifica. null si falla: la UI simplemente no muestra carátula.
export async function loadCover(url: string, cols: number, rows: number, kind: Exclude<CoverKind, 'off'> = 'blocks'): Promise<string[] | null> {
  const key = `${kind}|${url}|${cols}x${rows}`;
  if (cache.has(key)) return cache.get(key)!;
  let out: string[] | null = null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const img = jpeg.decode(Buffer.from(await res.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 64 });
      if (kind === 'blocks') out = toBlocks(img, cols, rows);
      else {
        const id = nextId++;
        process.stdout.write(kittyTransmit(scaleRGBA(img, IMG_PX, IMG_PX), IMG_PX, id, cols, rows));
        out = placeholderLines(id, cols, rows);
      }
    }
  } catch { /* sin carátula */ }
  if (cache.size > 20) cache.clear(); // las imágenes ya transmitidas siguen en el terminal; sólo se pierde la reutilización
  cache.set(key, out);
  return out;
}

// Elige la imagen más pequeña con al menos `minWidth` px de ancho (Spotify ofrece 640/300/64).
export const pickImage = (images: { url: string; width: number | null }[] | undefined, minWidth = 150) =>
  [...(images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((i) => (i.width ?? 0) >= minWidth)?.url ?? images?.[images.length - 1]?.url;
