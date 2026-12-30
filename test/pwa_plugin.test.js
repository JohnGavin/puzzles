import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fillWorker, hashFiles, killSwitchOn, listFiles, manifestFor, precache, readIdentity, writeWorker } from '../tools/vite_pwa_plugin.mjs';

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'pwa-'));
  await mkdir(join(dir, 'assets'));
  await mkdir(join(dir, 'icons'));
  await writeFile(join(dir, 'index.html'), '<html></html>');
  await writeFile(join(dir, 'assets', 'app-1.js'), 'console.log(1)');
  await writeFile(join(dir, 'assets', 'app-1.css'), 'body{}');
  await writeFile(join(dir, 'icons', 'icon.png'), Buffer.from([1, 2, 3]));
  await writeFile(join(dir, 'sw.js'), 'old worker');
  return dir;
}

test('the list is every file except sw.js, sorted, with posix paths', async () => {
  const dir = await fixture();
  assert.deepEqual(await listFiles(dir), ['assets/app-1.css', 'assets/app-1.js', 'icons/icon.png', 'index.html']);
});

test('the hash is stable, and a changed byte, a rename or a new file changes it', async () => {
  const dir = await fixture();
  const a = await precache(dir);
  assert.equal(a.hash, (await precache(dir)).hash);
  assert.match(a.hash, /^[0-9a-f]{16}$/);
  // sw.js itself is not hashed
  await writeFile(join(dir, 'sw.js'), 'another worker');
  assert.equal((await precache(dir)).hash, a.hash);
  await writeFile(join(dir, 'assets', 'app-1.js'), 'console.log(2)');
  const b = await precache(dir);
  assert.notEqual(b.hash, a.hash);
  await writeFile(join(dir, 'extra.txt'), 'x');
  assert.notEqual((await precache(dir)).hash, b.hash);
  // the same bytes under another name hash differently
  const files = ['a.txt'];
  const one = await mkdtemp(join(tmpdir(), 'pwa-'));
  await writeFile(join(one, 'a.txt'), 'same');
  const h1 = await hashFiles(one, files);
  await writeFile(join(one, 'b.txt'), 'same');
  assert.notEqual(await hashFiles(one, ['b.txt']), h1);
});

test('the worker template is filled, and a missing placeholder is an error', async () => {
  const template = await readFile(new URL('../src/sw/sw.js', import.meta.url), 'utf8');
  const out = fillWorker(template, ['index.html', 'a b.js'], 'abc123');
  assert.match(out, /const HASH = "abc123";/);
  assert.match(out, /const FILES = \["index\.html","a b\.js"\];/);
  assert.doesNotMatch(out, /__HASH__|__FILES__/);
  assert.throws(() => fillWorker('const HASH = 1;', [], 'x'), /no placeholder/);
});

test('the identity comes from the source index.html and its absence is an error', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const id = readIdentity(html);
  assert.equal(id.name, 'Puzzles');
  assert.match(id.light, /^#[0-9a-f]{6}$/i);
  assert.match(id.dark, /^#[0-9a-f]{6}$/i);
  assert.notEqual(id.light, id.dark);
  assert.throws(() => readIdentity(html.replace(/<meta name="application-name"[^>]*>/, '')), /application-name/);
  assert.throws(() => readIdentity('<meta name="application-name" content="X" />'), /--bg/);
});

test('the manifest takes its name and colour from the identity', () => {
  const m = manifestFor({ name: 'Puzzles', light: '#f4f1ea', dark: '#16181c' });
  assert.equal(m.name, 'Puzzles');
  assert.equal(m.short_name, 'Puzzles');
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.equal(m.theme_color, '#f4f1ea');
  assert.equal(m.orientation, undefined);
  assert.deepEqual(m.icons.map((i) => i.sizes), ['192x192', '512x512', '512x512']);
});

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('the kill switch is on only for the exact value 1', () => {
  assert.equal(killSwitchOn({ PWA_KILL_SWITCH: '1' }), true);
  for (const v of [undefined, '', '0', 'true', 'yes', ' 1']) assert.equal(killSwitchOn({ PWA_KILL_SWITCH: v }), false, String(v));
});

test('kill mode writes the kill worker as dist/sw.js, with no placeholders and no file list', async () => {
  const dir = await fixture();
  const out = await writeWorker({ root: ROOT, outDir: dir, kill: true });
  assert.equal(out.kill, true);
  const written = await readFile(join(dir, 'sw.js'), 'utf8');
  assert.equal(written, await readFile(join(ROOT, 'src/sw/kill_sw.js'), 'utf8'));
  assert.match(written, /skipWaiting\(\)/);
  assert.match(written, /unregister\(\)/);
  assert.match(written, /caches\.delete/);
  assert.doesNotMatch(written, /__HASH__|__FILES__|const FILES/);
});

test('normal mode fills the normal worker, which has no skipWaiting', async () => {
  const dir = await fixture();
  const out = await writeWorker({ root: ROOT, outDir: dir, kill: false });
  assert.equal(out.kill, false);
  const written = await readFile(join(dir, 'sw.js'), 'utf8');
  assert.match(written, new RegExp(`const HASH = "${out.hash}";`));
  assert.doesNotMatch(written, /skipWaiting\(\)/);
  assert.doesNotMatch(written, /unregister\(\)/);
});
