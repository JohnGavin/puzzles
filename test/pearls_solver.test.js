import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/core/pearls/solver.js';
import { check } from '../src/core/pearls/rules.js';
import { reasoningTier, difficultyLabel, TIER_LABELS } from '../src/core/pearls/difficulty.js';
import { squareTopology } from '../src/core/topology.js';
import { randomPearlsInstance } from '../tools/random_instance.mjs';
import { puzzleOf } from './helpers/pearls_fixtures.js';

// A white pearl in a corner can never be straight.
const NONE = puzzleOf(3, 3, [[0, 0, 'w']]);
const UNIQUE = puzzleOf(3, 3, [[1, 1, 'w'], [1, 2, 'w']]);
// One black corner on 3x3: the full ring, or the ring with a bite out of it.
const TWO_SOLUTIONS = puzzleOf(3, 3, [[0, 0, 'b']]);
// Needs a what-if, and two levels of guessing in the solver.
const BRANCHY = puzzleOf(5, 5, [[1, 0, 'w'], [1, 1, 'w'], [4, 2, 'b']]);
const TIER2 = puzzleOf(4, 3, [[2, 1, 'w'], [3, 1, 'w']]);

test('a puzzle with no solution is decided 0', () => {
  const r = solve(NONE);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 0);
  assert.equal(r.solution, undefined);
});

test('two separate loops are never a solution, even when they satisfy every pearl', () => {
  // Every pearl here is true of two 3x3 rings side by side, and of no single loop.
  const ring = (x0) => [[x0, 0, 'b'], [x0 + 2, 0, 'b'], [x0, 2, 'b'], [x0 + 2, 2, 'b']];
  const sides = [[1, 0, 'w'], [0, 1, 'w'], [1, 2, 'w'], [2, 1, 'w'], [5, 0, 'w'], [4, 1, 'w'], [5, 2, 'w'], [6, 1, 'w']];
  for (const pearls of [[...ring(0), ...ring(4)], sides, [...ring(0), ...ring(4), ...sides]]) {
    const r = solve(puzzleOf(7, 3, pearls));
    assert.equal(r.status, 'decided');
    assert.equal(r.count, 0);
  }
});

test('a puzzle with exactly one solution is decided 1 and the solution passes check()', () => {
  const r = solve(UNIQUE);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 1);
  assert.equal(r.depth, 0);
  assert.equal(check(UNIQUE, r.solution).status, 'solved');
});

test('known two-solution fixture gives many, with a solution that passes check()', () => {
  const r = solve(TWO_SOLUTIONS);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 'many');
  assert.equal(check(TWO_SOLUTIONS, r.solution).status, 'solved');
});

test('a tiny node budget gives indeterminate where a normal budget decides', () => {
  const normal = solve(BRANCHY);
  assert.equal(normal.status, 'decided');
  assert.equal(normal.count, 1);
  assert.ok(normal.nodes > 1, `fixture needs branching, took ${normal.nodes} node(s)`);
  assert.ok(normal.depth >= 1);
  const tiny = solve(BRANCHY, { nodeBudget: 1 });
  assert.equal(tiny.status, 'indeterminate');
  assert.equal(tiny.count, null);
  assert.equal(tiny.solution, undefined);
});

test('indeterminate never reports 0 or 1, at any budget below what the search needs', () => {
  const needed = solve(BRANCHY).nodes;
  for (let budget = 1; budget < needed; budget++) {
    const r = solve(BRANCHY, { nodeBudget: budget });
    assert.equal(r.status, 'indeterminate', `budget ${budget}`);
    assert.equal(r.count, null, `budget ${budget}`);
  }
  assert.equal(solve(BRANCHY, { nodeBudget: needed }).status, 'decided');
});

test('same input gives the same result and node count every time (no clock)', () => {
  assert.deepEqual(solve(BRANCHY), solve(BRANCHY));
});

test('an invalid puzzle is indeterminate, not 0', () => {
  const r = solve({ version: 9 });
  assert.equal(r.status, 'indeterminate');
  assert.equal(r.count, null);
});

test('a bad node budget is a programmer error', () => {
  assert.throws(() => solve(NONE, { nodeBudget: 0 }), RangeError);
  assert.throws(() => solve(NONE, { nodeBudget: 1.5 }), RangeError);
});

test('reasoning tier: local, whole board, what-if, stuck, and no solution', () => {
  assert.equal(reasoningTier(UNIQUE), 1);
  assert.equal(reasoningTier(TIER2), 2);
  assert.equal(reasoningTier(BRANCHY), 3);
  assert.equal(reasoningTier(TWO_SOLUTIONS), 4);
  assert.equal(reasoningTier(NONE), null);
});

test('two loops that the local rules settle completely get no tier', () => {
  const ring = (x0) => [[x0, 0, 'b'], [x0 + 2, 0, 'b'], [x0, 2, 'b'], [x0 + 2, 2, 'b']];
  assert.equal(reasoningTier(puzzleOf(7, 3, [...ring(0), ...ring(4)])), null);
});

// Witness boards from a seeded search: each changes its answer when one rule is
// taken out of the solver.
test('pinned tier: the dead-end rule keeps this board at tier 2', () => {
  assert.equal(reasoningTier(puzzleOf(5, 3, [[1, 2, 'w'], [2, 0, 'b']])), 2);
});

test('pinned tiers: the connectivity check decides these boards', () => {
  assert.equal(reasoningTier(puzzleOf(3, 7, [[0, 4, 'w'], [2, 5, 'w'], [2, 2, 'b']])), 3);
  assert.equal(reasoningTier(puzzleOf(7, 3, [[1, 0, 'w'], [5, 1, 'w'], [3, 0, 'b']])), null);
  // This one needs the "every pearl in one part" half on its own.
  assert.equal(reasoningTier(puzzleOf(7, 3, [[4, 2, 'b'], [2, 1, 'w'], [1, 1, 'w']])), 3);
});

// Tier 4 with one solution, and with none.
const EXPERT = puzzleOf(5, 5, [[2, 0, 'w'], [1, 1, 'w'], [3, 2, 'w'], [2, 3, 'w'], [2, 4, 'w']]);
const STUCK_NONE = puzzleOf(5, 6, [[0, 1, 'w'], [2, 1, 'w'], [4, 1, 'w'], [0, 2, 'w'], [2, 2, 'w'], [3, 3, 'w'], [4, 3, 'b']]);

test('difficulty labels: easy, medium, hard, and expert as its own category', () => {
  assert.deepEqual(TIER_LABELS, { 1: 'easy', 2: 'medium', 3: 'hard', 4: 'expert' });
  assert.equal(difficultyLabel(UNIQUE), 'easy');
  assert.equal(difficultyLabel(TIER2), 'medium');
  assert.equal(difficultyLabel(BRANCHY), 'hard');
  assert.equal(reasoningTier(EXPERT), 4);
  assert.equal(solve(EXPERT).count, 1);
  assert.equal(difficultyLabel(EXPERT), 'expert');
});

test('no label without exactly one solution: none, many, or not decided', () => {
  assert.equal(difficultyLabel(NONE), null);
  assert.equal(difficultyLabel(TWO_SOLUTIONS), null);
  assert.equal(reasoningTier(STUCK_NONE), 4);
  assert.equal(solve(STUCK_NONE).count, 0);
  assert.equal(difficultyLabel(STUCK_NONE), null);
  assert.equal(solve(EXPERT, { nodeBudget: 1 }).status, 'indeterminate');
  assert.equal(difficultyLabel(EXPERT, { nodeBudget: 1 }), null);
});

test('the largest board is solved without overflowing the stack; larger ones are invalid', () => {
  const corner = (w, h) => puzzleOf(w, h, [[0, 0, 'b']]);
  assert.equal(solve(corner(32, 32)).status, 'decided');
  const invalid = { count: null, status: 'indeterminate', nodes: 0, depth: 0, reason: 'invalid-puzzle' };
  assert.deepEqual(solve(corner(33, 32)), invalid);
  assert.deepEqual(solve(corner(50, 50)), invalid);
  // A topology passed in by hand is held to the same number of nodes.
  assert.deepEqual(solve(corner(3, 3), { topology: squareTopology(33, 32) }), invalid);
});

test('reasoning tier agrees with the solver on seeded instances: 1 to 3 means unique, null means none', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 600; seed++) {
    const puzzle = randomPearlsInstance(seed);
    const tier = reasoningTier(puzzle);
    const { count } = solve(puzzle);
    seen.add(tier);
    if (tier === null) assert.equal(count, 0, `seed ${seed}`);
    else if (tier < 4) assert.equal(count, 1, `seed ${seed} tier ${tier}`);
  }
  for (const tier of [null, 1, 2, 3, 4]) assert.ok(seen.has(tier), `no instance of tier ${tier}`);
});
