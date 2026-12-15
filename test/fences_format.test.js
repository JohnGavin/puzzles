import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, serialise, parse, parseCell, cellSides, dotsFor, MAX_SIZE } from '../src/core/fences/format.js';
import { puzzleOf } from './helpers/fences_fixtures.js';

const GOOD = puzzleOf(5, 5, [[0, 0, 2], [4, 4, 0], [2, 1, 3]], 7);

test('a good puzzle is valid and round-trips byte for byte', () => {
  assert.deepEqual(validate(GOOD), []);
  const text = serialise(GOOD);
  assert.ok(text.endsWith('}\n'));
  const { puzzle, problems } = parse(text);
  assert.deepEqual(problems, []);
  assert.deepEqual(puzzle, GOOD);
  assert.equal(serialise(puzzle), text);
});

test('every kind of fault is reported with its own code, and validate never throws', () => {
  const code = (puzzle) => validate(puzzle).map((p) => p.code);
  assert.deepEqual(code(null), ['not-object']);
  assert.ok(code({ ...GOOD, version: 2 }).includes('version'));
  assert.ok(code({ ...GOOD, genre: 'pearls' }).includes('genre'));
  assert.ok(code({ ...GOOD, width: 0 }).includes('size'));
  assert.ok(code({ ...GOOD, height: MAX_SIZE + 1 }).includes('size'));
  assert.ok(code({ ...GOOD, seed: -1 }).includes('seed'));
  assert.ok(code({ ...GOOD, extra: 1 }).includes('unknown-key'));
  assert.ok(code({ ...GOOD, clues: [] }).includes('clues'));
  assert.ok(code({ ...GOOD, clues: 'x' }).includes('clues'));
  assert.ok(code({ ...GOOD, clues: [5] }).includes('clue-shape'));
  assert.ok(code({ ...GOOD, clues: [{ cell: '0,0', n: 4 }] }).includes('clue-number'));
  assert.ok(code({ ...GOOD, clues: [{ cell: '0,0', n: 1.5 }] }).includes('clue-number'));
  assert.ok(code({ ...GOOD, clues: [{ cell: '5,0', n: 1 }] }).includes('clue-off-board'));
  assert.ok(code({ ...GOOD, clues: [{ cell: '01,0', n: 1 }] }).includes('clue-shape'));
  assert.ok(code({ ...GOOD, clues: [{ cell: '0,0', n: 1 }, { cell: '0,0', n: 2 }] }).includes('clue-duplicate'));
  assert.throws(() => serialise({ ...GOOD, clues: [] }), /invalid/);
  assert.equal(parse('{nope').puzzle, null);
  assert.equal(parse(5).puzzle, null);
});

test('cell ids and the four sides of a cell', () => {
  assert.deepEqual(parseCell('3,12'), { x: 3, y: 12 });
  assert.equal(parseCell('3,'), null);
  assert.equal(parseCell(3), null);
  const dots = dotsFor(GOOD);
  assert.equal(dots.nodes().length, 36);
  assert.deepEqual(cellSides(dots, 1, 2), ['1,2|2,2', '1,3|2,3', '1,2|1,3', '2,2|2,3']);
  assert.equal(new Set(cellSides(dots, 0, 0)).size, 4);
});
