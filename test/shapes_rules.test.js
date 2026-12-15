import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, shapeOf, textOf } from '../src/core/shapes/format.js';
import { check, fits, move } from '../src/core/shapes/rules.js';
import { S, CORNERS } from './helpers/shapes_fixtures.js';

const SOLVED = [[0, 0, 0], [1, 1, 1]];

test('format: a piece is read and written back', () => {
  assert.deepEqual(shapeOf('##/#.'), { cells: [[0, 0], [1, 0], [0, 1]], w: 2, h: 2 });
  assert.equal(textOf([[3, 4], [4, 4], [3, 5]]), '##/#.');
});

test('format: problems are reported, not thrown', () => {
  assert.deepEqual(validate(CORNERS), []);
  const bad = [
    null,
    S(2, []),
    S(9, ['#']),
    S(2, ['#x', '##']),
    S(2, ['##/#']),
    S(2, ['###', '#']),
    S(2, ['#./..', '###/...']),
    S(3, ['#.#', '###/###']),
    S(2, ['##/#.']),
    { ...CORNERS, version: 2 },
    { ...CORNERS, type: 'pearls' },
  ];
  for (const puzzle of bad) assert.ok(validate(puzzle).length > 0, JSON.stringify(puzzle));
});

test('a full board with every piece is solved', () => {
  assert.equal(check(CORNERS, SOLVED).status, 'solved');
});

test('a missing piece is unsolved', () => {
  const r = check(CORNERS, [[0, 0, 0]]);
  assert.equal(r.status, 'unsolved');
  assert.deepEqual([r.placed, r.total], [1, 2]);
});

test('overlap, outside and a piece used twice are invalid', () => {
  const rules = (state) => check(CORNERS, state).violations.map((v) => v.rule);
  assert.deepEqual(rules([[0, 0, 0], [1, 0, 0]]), ['overlap']);
  assert.deepEqual(rules([[0, 1, 0]]), ['inside']);
  assert.deepEqual(rules([[1, -1, 0]]), ['inside']);
  assert.deepEqual(rules([[1, 1, 1], [1, 1, 0]]), ['once']);
});

test('fits ignores the piece being moved; move returns it to the tray', () => {
  assert.equal(fits(CORNERS, [[1, 1, 1]], 1, 1, 1), true);
  assert.equal(fits(CORNERS, [[0, 0, 0]], 1, 0, 0), false);
  assert.equal(fits(CORNERS, [], 0, 1, 0), false);
  assert.deepEqual(move(SOLVED, 0, null), [[1, 1, 1]]);
  assert.deepEqual(move([[1, 1, 1]], 0, [0, 0]), SOLVED);
});
