import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_KEY,
  DEFAULT_SETTINGS,
  EMPTY_STATE,
  levelKey,
  serialiseSettings,
  readSettings,
  serialiseLevel,
  readLevel,
} from '../src/core/pearls/save.js';
import * as bridgesSave from '../src/core/save.js';
import { puzzleOf } from './helpers/pearls_fixtures.js';

const LEVEL = { size: 5, difficulty: 'expert' };
const PUZZLE = puzzleOf(5, 5, [[0, 0, 'b'], [2, 4, 'w']]);
const STATE = { lines: ['0,0|1,0', '0,0|0,1'], marks: ['1,1|2,1'] };

test('settings: grid off by default, expert allowed, bad fields take their default', () => {
  assert.equal(DEFAULT_SETTINGS.grid, false);
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
  const s = { grid: true, size: 11, difficulty: 'expert' };
  assert.deepEqual(readSettings(serialiseSettings(s)), s);
  assert.deepEqual(readSettings('{"v":1,"grid":true,"size":6,"difficulty":"x"}'), { ...DEFAULT_SETTINGS, grid: true });
});

test('Pearls keys never collide with the Bridges ones', () => {
  assert.notEqual(SETTINGS_KEY, bridgesSave.SETTINGS_KEY);
  assert.notEqual(levelKey({ size: 5, difficulty: 'easy' }), bridgesSave.levelKey({ size: 5, difficulty: 'easy' }));
});

test('level round trip keeps the puzzle, lines, marks and what was shown', () => {
  const r = readLevel(serialiseLevel(LEVEL, { puzzle: PUZZLE, state: STATE, shown: ['a'] }), LEVEL);
  assert.equal(r.ok, true);
  assert.deepEqual(r.puzzle, PUZZLE);
  assert.deepEqual(r.state, { lines: ['0,0|0,1', '0,0|1,0'], marks: ['1,1|2,1'] });
  assert.deepEqual(r.shown, ['a']);
  assert.equal(r.stateLost, false);
});

test('a bad edge list keeps the puzzle and drops the lines', () => {
  const good = JSON.parse(serialiseLevel(LEVEL, { puzzle: PUZZLE, state: STATE }));
  for (const bad of [
    { lines: ['0,0|2,0'] }, // not neighbours
    { lines: ['1,0|0,0'] }, // not the canonical id
    { lines: ['1,1|2,1'] }, // also marked
    { marks: ['1,1|2,1', '1,1|2,1'] },
    { lines: [7] },
    { lines: 'x' },
  ]) {
    const r = readLevel(JSON.stringify({ ...good, ...bad }), LEVEL);
    assert.equal(r.ok, true, JSON.stringify(bad));
    assert.equal(r.stateLost, true, JSON.stringify(bad));
    assert.deepEqual(r.state, EMPTY_STATE);
  }
});

test('corrupt, foreign or wrong-level text is refused without throwing', () => {
  const good = serialiseLevel(LEVEL, { puzzle: PUZZLE, state: EMPTY_STATE });
  const parsed = JSON.parse(good);
  for (const text of [
    null,
    '{nope',
    '[]',
    JSON.stringify({ ...parsed, v: 2 }),
    JSON.stringify({ ...parsed, puzzle: {} }),
    JSON.stringify({ ...parsed, puzzle: { ...PUZZLE, topology: { kind: 'cube', w: 5, h: 5 } } }),
  ]) {
    assert.equal(readLevel(text, LEVEL).ok, false, String(text));
  }
  assert.equal(readLevel(good, { size: 5, difficulty: 'easy' }).ok, false);
});
