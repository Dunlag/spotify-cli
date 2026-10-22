import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { parseConfig, matchKey, defaults, keyLabel } from '../src/config.ts';
import { toBlocks, toSixel, pickImage, coverDims } from '../src/cover.ts';

const k = (o: Record<string, boolean> = {}) =>
  ({ return: false, escape: false, tab: false, shift: false, backspace: false, delete: false, leftArrow: false, rightArrow: false, upArrow: false, downArrow: false, ...o });

test('config: JSON roto o inválido cae a defaults con aviso, sin lanzar', () => {
  const r = parseConfig('{nope');
  assert.deepEqual(r.config, defaults());
  assert.equal(r.warnings.length, 1);
  assert.equal(parseConfig('[]').warnings.length, 1);
});

test('config: tema, colores, cover y keybinds válidos; los inválidos se ignoran con aviso', () => {
  const r = parseConfig(JSON.stringify({
    theme: 'purple', colors: { accent: '#ff00aa', nope: 'x' }, cover: 'off',
    keys: { next: 'j', volUp: ['up', '+'], bogus: 'x', quit: 'quit-demasiado-largo' },
  }));
  assert.equal(r.config.themeName, 'purple');
  assert.equal(r.config.theme.accent, '#ff00aa');
  assert.equal(r.config.theme.accentBright, 'magentaBright'); // lo no tocado se conserva
  assert.equal(r.config.cover, 'off');
  assert.equal(r.config.keys.next, 'j');
  assert.deepEqual(r.config.keys.volUp, ['up', '+']);
  assert.equal(r.config.keys.quit, defaults().keys.quit); // inválida -> defecto
  assert.equal(r.warnings.length, 3); // colors.nope, keys.bogus, keys.quit
  assert.equal(parseConfig('{"theme":"zzz"}').config.themeName, 'green');
});

test('matchKey: nombres especiales, caracteres y arrays', () => {
  assert.ok(matchKey('space', ' ', k()));
  assert.ok(matchKey('left', '', k({ leftArrow: true })));
  assert.ok(matchKey('tab', '', k({ tab: true })) && !matchKey('tab', '', k({ tab: true, shift: true })));
  assert.ok(matchKey('shift+tab', '', k({ tab: true, shift: true })));
  assert.ok(matchKey(['b', 'backspace'], '', k({ delete: true })));
  assert.ok(matchKey(['+', '='], '=', k()) && !matchKey(['+', '='], '-', k()));
  assert.equal(keyLabel(['space', 'x']), 'espacio');
});

test('cover: cuadrantes — rows x cols celdas, color correcto y glifo parcial en celdas mixtas', () => {
  const ESC = '[';
  const w = 96, data = Buffer.alloc(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data.set(y < w / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * w + x) * 4);
  const lines = toBlocks({ width: w, height: w, data }, 32, 16);
  assert.equal(lines.length, 16);
  assert.equal(lines[0]!.split(ESC).filter((s) => s.startsWith('38;2')).length, 32);
  assert.ok(lines[0]!.startsWith(ESC + '38;2;255;0;0;48;2;255;0;0m')); // fila superior toda roja
  assert.ok(lines[15]!.startsWith(ESC + '38;2;0;0;255;48;2;0;0;255m'));
  // celda con sup-izq blanco y el resto negro => glifo ▘ con colores exactos
  const d = Buffer.alloc(2 * 2 * 4, 0); d.set([255, 255, 255, 255], 0);
  for (let i = 1; i < 4; i++) d.set([0, 0, 0, 255], i * 4);
  assert.equal(toBlocks({ width: 2, height: 2, data: d }, 1, 1)[0], ESC + '38;2;255;255;255;48;2;0;0;0m▘' + ESC + '0m');
  // decodificación real de un JPEG
  const dec = jpeg.decode(jpeg.encode({ width: w, height: w, data }, 90).data, { useTArray: true });
  assert.equal(toBlocks(dec, 24, 12).length, 12);
});

test('cover: coverDims se adapta al terminal y pickImage elige por ancho mínimo', () => {
  assert.deepEqual(coverDims(40, 120, 16), { rows: 16, cols: 32 });
  assert.deepEqual(coverDims(21, 100, 16), { rows: 12, cols: 24 }); // terminal de 21 filas
  assert.equal(coverDims(12, 100, 16), null); // no cabe
  assert.deepEqual(coverDims(40, 60, 16), { rows: 10, cols: 20 }); // se reduce por el ancho
  assert.equal(coverDims(40, 50, 16), null); // demasiado estrecho
  const imgs = [{ url: 'a', width: 640 }, { url: 'b', width: 300 }, { url: 'c', width: 64 }];
  assert.equal(pickImage(imgs), 'b');
  assert.equal(pickImage(imgs, 400), 'a');
  assert.equal(pickImage(undefined), undefined);
});

test('config: cover sixel y cellPx', () => {
  const r = parseConfig(JSON.stringify({ cover: 'sixel', cellPx: [9, 19] }));
  assert.equal(r.config.cover, 'sixel');
  assert.deepEqual(r.config.cellPx, [9, 19]);
  assert.equal(r.warnings.length, 0);
  const bad = parseConfig(JSON.stringify({ cover: 'kitty', cellPx: [9] }));
  assert.equal(bad.config.cover, 'blocks');
  assert.deepEqual(bad.config.cellPx, defaults().cellPx);
  assert.equal(bad.warnings.length, 2);
});

test('cover: sixel — cabecera, tamaño, colores exactos en los extremos y terminador', () => {
  const ESC = String.fromCharCode(27);
  const w = 12, data = Buffer.alloc(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data.set(y < w / 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * w + x) * 4);
  const s = toSixel({ width: w, height: w, data }, 20, 12);
  assert.ok(s.startsWith(ESC + 'P0;1;0q"1;1;20;12'));
  assert.ok(s.endsWith(ESC + '\\'));
  const colors = s.match(/#\d+;2;[\d;]+/g)!;
  assert.deepEqual(colors.map((c) => c.split(';2;')[1]).sort(), ['0;0;100', '100;0;0']); // rojo y azul puros, sin dither
  assert.equal((s.match(/-/g) ?? []).length, 2); // 12 filas = 2 bandas de 6
  assert.ok(s.includes('!20~')); // banda entera de un color con RLE
});
