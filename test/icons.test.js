import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ICON_DIR, ICONS, checkIcons, render } from '../tools/make_icons.mjs';
import { decodePng, encodePng } from '../tools/png.mjs';

test('the committed icons match the drawing, pixel for pixel', async () => {
  assert.deepEqual(await checkIcons(), []);
});

test('the PNG writer and reader round-trip', () => {
  const px = render({ size: 32, maskable: false });
  const back = decodePng(encodePng(32, 32, px));
  assert.equal(back.width, 32);
  assert.equal(back.height, 32);
  assert.ok(back.data.equals(px));
});

test('the maskable icon keeps its art inside the safe zone and is full bleed', () => {
  const size = 192;
  const px = render({ size, maskable: true });
  const at = (x, y) => px.subarray((y * size + x) * 4, (y * size + x) * 4 + 4);
  assert.equal(at(0, 0)[3], 255, 'corner is opaque');
  const ground = [...at(0, 0)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) <= size * 0.4) continue;
      assert.deepEqual([...at(x, y)], ground, `(${x}, ${y}) outside the safe zone is plain ground`);
    }
  }
});

test('the check goes red when one pixel of a file changes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'icons-'));
  for (const icon of ICONS) await writeFile(join(dir, icon.file), await readFile(new URL(icon.file, `file://${ICON_DIR}`)));
  assert.deepEqual(await checkIcons(dir), []);
  const first = ICONS[0];
  const file = decodePng(await readFile(join(dir, first.file)));
  file.data[(100 * first.size + 100) * 4] ^= 1;
  await writeFile(join(dir, first.file), encodePng(first.size, first.size, file.data));
  const problems = await checkIcons(dir);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /icon-192\.png: pixels differ .* pixel \(100, 100\)/);
});
