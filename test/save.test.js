import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_VERSION,
  SHOWN_LIMIT,
  SETTINGS_KEY,
  DEFAULT_SETTINGS,
  levelKey,
  canonicalBridges,
  serialiseSettings,
  readSettings,
  serialiseLevel,
  readLevel,
} from '../src/core/save.js';
import { P } from './helpers/bridges_fixtures.js';

const LEVEL = { size: 5, difficulty: 'easy' };
// Corners of a square: islands 0 1 / 2 3. Eligible pairs: 0-1, 0-2, 1-3, 2-3.
const SQUARE = P(5, 5, [[0, 0, 2], [2, 0, 2], [0, 2, 2], [2, 2, 2]]);
const BRIDGES = [{ a: 0, b: 1, count: 1 }, { a: 2, b: 3, count: 2 }];

test('settings: grid and circles are off by default', () => {
  assert.equal(DEFAULT_SETTINGS.grid, false);
  assert.equal(DEFAULT_SETTINGS.circles, false);
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
});

test('settings round-trip, each toggle on its own', () => {
  for (const s of [
    { grid: true, circles: false, size: 9, difficulty: 'hard' },
    { grid: false, circles: true, size: 11, difficulty: 'medium' },
  ]) {
    assert.deepEqual(readSettings(serialiseSettings(s)), s);
  }
});

test('settings: corrupt or old text gives defaults, a bad field takes only its own default', () => {
  for (const text of ['{nope', '', 'null', '[]', '7', '{"v":1,"grid":true}', undefined, 3]) {
    assert.deepEqual(readSettings(text), DEFAULT_SETTINGS, String(text));
  }
  const mixed = JSON.stringify({ v: SAVE_VERSION, grid: 'yes', circles: true, size: 6, difficulty: 'evil' });
  assert.deepEqual(readSettings(mixed), { ...DEFAULT_SETTINGS, circles: true });
});

test('storage keys carry the version and differ per level', () => {
  assert.equal(SETTINGS_KEY, `puzzles.bridges.v${SAVE_VERSION}.settings`);
  assert.equal(levelKey(LEVEL), `puzzles.bridges.v${SAVE_VERSION}.level.5.easy`);
  assert.notEqual(levelKey(LEVEL), levelKey({ size: 5, difficulty: 'hard' }));
});

test('canonicalBridges: endpoint order fixed, sorted, zero counts dropped', () => {
  const out = canonicalBridges([{ a: 3, b: 2, count: 2 }, { a: 1, b: 0, count: 1 }, { a: 0, b: 2, count: 0 }]);
  assert.deepEqual(out, BRIDGES);
});

test('level round trip keeps puzzle, bridges and the shown list', () => {
  const text = serialiseLevel(LEVEL, { puzzle: SQUARE, bridges: BRIDGES, shown: ['a', 'b'] });
  const back = readLevel(text, LEVEL);
  assert.equal(back.ok, true);
  assert.deepEqual(back.puzzle, SQUARE);
  assert.deepEqual(back.bridges, BRIDGES);
  assert.deepEqual(back.shown, ['a', 'b']);
  assert.equal(back.bridgesLost, false);
});

test('the shown list is capped, newest kept', () => {
  const shown = Array.from({ length: SHOWN_LIMIT + 5 }, (_, i) => `s${i}`);
  const back = readLevel(serialiseLevel(LEVEL, { puzzle: SQUARE, bridges: [], shown }), LEVEL);
  assert.equal(back.shown.length, SHOWN_LIMIT);
  assert.equal(back.shown.at(-1), `s${SHOWN_LIMIT + 4}`);
});

test('a record from before the pool (with `recent`, no `shown`) still loads', () => {
  const old = JSON.stringify({ v: 2, size: 5, difficulty: 'easy', puzzle: SQUARE, bridges: [[0, 1, 1]], recent: ['x'] });
  const back = readLevel(old, LEVEL);
  assert.equal(back.ok, true);
  assert.deepEqual(back.bridges, [{ a: 0, b: 1, count: 1 }]);
  assert.deepEqual(back.shown, []);
});

const good = JSON.parse(serialiseLevel(LEVEL, { puzzle: SQUARE, bridges: BRIDGES }));
const rejected = {
  'not JSON': ['{nope', 'not-an-object'],
  'JSON null': ['null', 'not-an-object'],
  'JSON array': ['[]', 'not-an-object'],
  'version 1 data': ['{"v":1,"id":"bridges-01","islands":4,"bridges":[]}', 'wrong-version'],
  'other level': [JSON.stringify({ ...good, difficulty: 'hard' }), 'wrong-level'],
  'no puzzle': [JSON.stringify({ ...good, puzzle: null }), 'bad-puzzle'],
  'wrong board size': [JSON.stringify({ ...good, puzzle: { ...SQUARE, width: 7 } }), 'bad-puzzle'],
  'island off the board': [JSON.stringify({ ...good, puzzle: { ...SQUARE, islands: [{ x: 9, y: 0, n: 1 }] } }), 'bad-puzzle'],
  'islands not objects': [JSON.stringify({ ...good, puzzle: { ...SQUARE, islands: [null, 1] } }), 'bad-puzzle'],
  'far too many islands': [JSON.stringify({ ...good, puzzle: { ...SQUARE, islands: Array(5000).fill(null) } }), 'bad-puzzle'],
};
for (const [name, [text, reason]] of Object.entries(rejected)) {
  test(`corrupt level record rejected without throwing: ${name}`, () => {
    assert.deepEqual(readLevel(text, LEVEL), { ok: false, reason });
  });
}

const lost = {
  'not an array': 'x',
  'wrong length': [[0, 1]],
  'count 3': [[0, 1, 3]],
  'non-integer': [[0, 1.5, 1]],
  'index out of range': [[0, 9, 1]],
  'a >= b': [[1, 0, 1]],
  'duplicate pair': [[0, 1, 1], [0, 1, 2]],
  'diagonal pair': [[0, 3, 1]],
  'null entry': [null],
};
for (const [name, bridges] of Object.entries(lost)) {
  test(`bad bridges keep the puzzle and empty the board: ${name}`, () => {
    const back = readLevel(JSON.stringify({ ...good, bridges }), LEVEL);
    assert.equal(back.ok, true);
    assert.equal(back.bridgesLost, true);
    assert.deepEqual(back.bridges, []);
  });
}
