import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentLine, parseLrc } from '../src/lyrics.ts';
import { parseConfig } from '../src/config.ts';

test('lyrics: parseLrc ignora metadatos, ordena y convierte a ms', () => {
  const l = parseLrc('[ar:X]\n[00:10.50] b\n[00:01.00] a\n[01:02.25]\nbasura');
  assert.deepEqual(l, [{ t: 1000, line: 'a' }, { t: 10500, line: 'b' }, { t: 62250, line: '' }]);
});

test('lyrics: currentLine en los bordes', () => {
  const l = [{ t: 1000 }, { t: 5000 }, { t: 9000 }];
  assert.equal(currentLine(l, 0), -1);
  assert.equal(currentLine(l, 1000), 0);
  assert.equal(currentLine(l, 8999), 1);
  assert.equal(currentLine(l, 99999), 2);
  assert.equal(currentLine([], 5), -1);
});

test('config: panels válidos se aplican y los inválidos avisan', () => {
  const r = parseConfig('{"panels":{"lyrics":false,"nope":true,"queue":"x"}}');
  assert.equal(r.config.panels.lyrics, false);
  assert.equal(r.config.panels.queue, true);
  assert.equal(r.warnings.length, 2);
});
