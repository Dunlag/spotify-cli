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

// Promedio por cajas a W x H píxeles.
function resample({ width, height, data }: Img, W: number, H: number): RGB[] {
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
  return px;
}

export function toBlocks(img: Img, cols: number, rows: number): string[] {
  const W = cols * 2;
  const px = resample(img, W, rows * 2);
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

// Sixel: paleta fija 6x7x6 (252 colores) con dithering Floyd–Steinberg, en bandas de 6 filas con RLE.
// ponytail: paleta fija, no adaptada a la imagen; median-cut si se nota banding en degradados.
const LV = [6, 7, 6] as const;
const quant = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.round((v / 255) * (n - 1))));
const level = (q: number, n: number) => (q * 255) / (n - 1);

export function toSixel(img: Img, W: number, H: number): string {
  const px = Float32Array.from(resample(img, W, H).flat()); // r,g,b por píxel
  const idx = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    let ci = 0;
    for (let k = 0; k < 3; k++) {
      const v = px[p * 3 + k]!, q = quant(v, LV[k]!), e = v - level(q, LV[k]!);
      ci = ci * LV[k]! + q;
      if (x + 1 < W) px[(p + 1) * 3 + k]! += e * 7 / 16;
      if (y + 1 < H) {
        if (x > 0) px[(p + W - 1) * 3 + k]! += e * 3 / 16;
        px[(p + W) * 3 + k]! += e * 5 / 16;
        if (x + 1 < W) px[(p + W + 1) * 3 + k]! += e / 16;
      }
    }
    idx[p] = ci;
  }
  let out = `\x1bP0;1;0q"1;1;${W};${H}`;
  const used = new Set(idx);
  for (const i of used) {
    const r = Math.floor(i / (LV[1] * LV[2])), g = Math.floor(i / LV[2]) % LV[1], b = i % LV[2];
    out += `#${i};2;${[[r, 0], [g, 1], [b, 2]].map(([q, k]) => Math.round((q! / (LV[k!]! - 1)) * 100)).join(';')}`;
  }
  for (let y0 = 0; y0 < H; y0 += 6) {
    const bands = new Map<number, Uint8Array>(); // color -> bits por columna
    for (let dy = 0; dy < 6 && y0 + dy < H; dy++) for (let x = 0; x < W; x++) {
      const c = idx[(y0 + dy) * W + x]!;
      let bits = bands.get(c);
      if (!bits) bands.set(c, bits = new Uint8Array(W));
      bits[x]! |= 1 << dy;
    }
    const parts: string[] = [];
    for (const [c, bits] of bands) {
      let s = `#${c}`;
      for (let x = 0; x < W;) {
        let n = 1;
        while (x + n < W && bits[x + n] === bits[x]) n++;
        const ch = String.fromCharCode(63 + bits[x]!);
        s += n > 3 ? `!${n}${ch}` : ch.repeat(n);
        x += n;
      }
      parts.push(s);
    }
    out += parts.join('$') + '-';
  }
  return out + '\x1b\\';
}

export type CoverMode = 'blocks' | 'sixel';
export type CoverData = string[] | string; // líneas de bloques, o una cadena Sixel
const cache = new Map<string, CoverData | null>();

// Descarga (CDN público de Spotify, sin token) y decodifica. null si falla: la UI simplemente no muestra carátula.
// cellPx sólo se usa en modo sixel: tamaño de una celda en píxeles.
export async function loadCover(url: string, cols: number, rows: number, mode: CoverMode = 'blocks', cellPx: readonly [number, number] = [10, 20]): Promise<CoverData | null> {
  const key = `${url}|${cols}x${rows}|${mode}|${cellPx}`;
  if (cache.has(key)) return cache.get(key)!;
  let out: CoverData | null = null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const img = jpeg.decode(Buffer.from(await res.arrayBuffer()), { useTArray: true, maxMemoryUsageInMB: 64 });
      out = mode === 'sixel' ? toSixel(img, cols * cellPx[0], rows * cellPx[1]) : toBlocks(img, cols, rows);
    }
  } catch { /* sin carátula */ }
  if (cache.size > 20) cache.clear();
  cache.set(key, out);
  return out;
}

// Elige la imagen más pequeña con al menos `minWidth` px de ancho (Spotify ofrece 640/300/64).
export const pickImage = (images: { url: string; width: number | null }[] | undefined, minWidth = 150) =>
  [...(images ?? [])].sort((a, b) => (a.width ?? 0) - (b.width ?? 0)).find((i) => (i.width ?? 0) >= minWidth)?.url ?? images?.[images.length - 1]?.url;
