import jpeg from 'jpeg-js';

// Carátula con caracteres de cuadrante ANSI truecolor: cada celda codifica 2x2 píxeles con sólo dos colores
// (texto + fondo), eligiendo la partición que menos error da. Con celdas 1:2, cols = 2*rows queda cuadrada.
interface Img { width: number; height: number; data: Uint8Array | Buffer }
type RGB = readonly [number, number, number];

// máscara: bit0=sup-izq, bit1=sup-der, bit2=inf-izq, bit3=inf-der -> glifo
const GLYPH = [' ', '▘', '▝', '▀', '▖', '▌', '▞', '▛', '▗', '▚', '▐', '▜', '▄', '▙', '▟', '█'];

const MIN_ROWS = 6;
const CHROME_ROWS = 9; // pestañas, márgenes, barra, tiempos, volumen y ayuda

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

const cache = new Map<string, string[] | null>();

// Descarga (CDN público de Spotify, sin token) y decodifica. null si falla: la UI simplemente no muestra carátula.
export async function loadCover(url: string, cols: number, rows: number): Promise<string[] | null> {
  const key = `${url}|${cols}x${rows}`;
  if (cache.has(key)) return cache.get(key)!;
  let out: string[] | null = null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) out = toBlocks(jpeg.decode(Buffer.from(await res.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 64 }), cols, rows);
  } catch { /* sin carátula */ }
  if (cache.size > 20) cache.clear();
  cache.set(key, out);
  return out;
}

// Elige la imagen más pequeña con al menos `minWidth` px de ancho (Spotify ofrece 640/300/64).
export const pickImage = (images: { url: string; width: number | null }[] | undefined, minWidth = 150) =>
  [...(images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((i) => (i.width ?? 0) >= minWidth)?.url ?? images?.[images.length - 1]?.url;
