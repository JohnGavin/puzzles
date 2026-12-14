import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../src/core/rng.js';
import { textOf } from '../src/core/shapes/format.js';
import { check } from '../src/core/shapes/rules.js';
import { solve } from '../src/core/shapes/solver.js';
import { difficultyLabel, reasoningTier, reason } from '../src/core/shapes/difficulty.js';
import { bruteForce } from './helpers/shapes_bruteforce.js';
import { S, ROWS, CORNERS, PINWHEEL, STUCK } from './helpers/shapes_fixtures.js';

test('one tiling: identical pieces count once', () => {
  const r = solve(ROWS);
  assert.deepEqual([r.count, r.status], [1, 'decided']);
  assert.equal(check(ROWS, r.solutions[0]).status, 'solved');
  assert.equal(solve(CORNERS).count, 1);
});

test('several tilings and none', () => {
  const many = solve(PINWHEEL);
  assert.equal(many.count, 'many');
  for (const s of many.solutions) assert.equal(check(PINWHEEL, s).status, 'solved');
  assert.deepEqual([solve(STUCK).count, solve(STUCK).status], [0, 'decided']);
});

test('a budget that runs out is indeterminate, never one', () => {
  const r = solve(ROWS, { nodeBudget: 2 });
  assert.deepEqual([r.count, r.status], [null, 'indeterminate']);
});

// Random boards of 4x4 and 5x5: cut into pieces (so at least one tiling), or
// that with one piece swapped for another of the same area (often none).
function instance(seed) {
  const rng = mulberry32(seed);
  const size = 4 + (seed % 2);
  const free = new Set(Array.from({ length: size * size }, (_, i) => i));
  const pieces = [];
  const around = (c) =>
    [c - size, c + size, c % size > 0 ? c - 1 : -1, c % size < size - 1 ? c + 1 : -1].filter((n) => free.has(n));
  while (free.size > 0) {
    const first = Math.min(...free);
    free.delete(first);
    const piece = [first];
    const want = 2 + Math.floor(rng() * 4);
    while (piece.length < want) {
      const edge = piece.flatMap(around);
      if (edge.length === 0) break;
      const next = edge[Math.floor(rng() * edge.length)];
      free.delete(next);
      piece.push(next);
    }
    pieces.push(textOf(piece.map((c) => [c % size, Math.floor(c / size)])));
  }
  if (seed % 3 === 0) {
    const i = pieces.findIndex((p) => p.replaceAll(/[./]/g, '').length === 3);
    if (i >= 0) pieces[i] = pieces[i] === '###' ? '#/#/#' : '###';
  }
  return S(size, pieces);
}

test('the solver agrees with brute force on 300 small boards', () => {
  const seen = { 0: 0, 1: 0, many: 0 };
  for (let seed = 1; seed <= 300; seed++) {
    const puzzle = instance(seed);
    const slow = bruteForce(puzzle).count;
    const fast = solve(puzzle);
    assert.equal(fast.status, 'decided', `seed ${seed}`);
    assert.equal(fast.count, slow > 1 ? 'many' : slow, `seed ${seed}: ${puzzle.pieces.join(' ')}`);
    for (const s of fast.solutions) assert.equal(check(puzzle, s).status, 'solved', `seed ${seed}`);
    seen[fast.count]++;
  }
  // The comparison means nothing unless all three answers occur.
  assert.ok(seen[0] > 5 && seen[1] > 20 && seen.many > 20, JSON.stringify(seen));
});

test('grading: a board is named only when it has exactly one solution', () => {
  assert.equal(difficultyLabel(PINWHEEL), null);
  assert.equal(difficultyLabel(STUCK), null);
  assert.equal(difficultyLabel(CORNERS), 'easy');
  for (let seed = 1; seed <= 300; seed++) {
    const puzzle = instance(seed);
    const label = difficultyLabel(puzzle);
    if (label !== null) assert.equal(bruteForce(puzzle).count, 1, `seed ${seed} ${label}`);
    // Deductions are sound: they say "no solution" only when there is none.
    if (reasoningTier(puzzle) === null) assert.equal(bruteForce(puzzle).count, 0, `seed ${seed}`);
  }
});

test('grading with fewer techniques says which squares are left', () => {
  const r = reason(PINWHEEL, 1);
  assert.equal(r.tier, 2);
  assert.ok(r.stuck.length > 0);
  const done = reason(CORNERS, 1);
  assert.deepEqual([done.tier, done.stuck], [1, []]);
});
