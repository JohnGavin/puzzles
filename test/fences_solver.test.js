import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/core/fences/solver.js';
import { check } from '../src/core/fences/rules.js';
import { reasoningTier, difficultyLabel, TIER_LABELS } from '../src/core/fences/difficulty.js';
import { randomFencesInstance } from '../tools/random_instance.mjs';
import { puzzleOf } from './helpers/fences_fixtures.js';

// Found by a seeded search of tools/random_instance.mjs (seed in the comment).
// seed 1: no loop meets these four clues.
const NONE = puzzleOf(3, 2, [[1, 0, 2], [2, 0, 0], [1, 1, 2], [2, 1, 3]]);
// seed 4: counting and dot forcing settle it.
const UNIQUE = puzzleOf(4, 2, [[0, 0, 0], [1, 0, 0], [2, 0, 1], [0, 1, 0], [1, 1, 0], [2, 1, 0], [3, 1, 1]]);
// seed 66: needs the no-early-loop or no-split rule.
const TIER2 = puzzleOf(4, 3, [[2, 0, 1], [3, 0, 0], [0, 1, 3], [2, 1, 0], [1, 2, 0], [2, 2, 0], [3, 2, 0]]);
// seed 2: needs a what-if, and several levels of guessing in the solver.
const BRANCHY = puzzleOf(3, 3, [[0, 0, 3], [2, 1, 1], [0, 2, 2], [1, 2, 2], [2, 2, 2]]);
// seed 7: two loops fit these two clues.
const TWO_SOLUTIONS = puzzleOf(2, 2, [[0, 1, 2], [1, 1, 3]]);
// seed 54: one solution, but one what-if is not enough.
const EXPERT = puzzleOf(2, 3, [[1, 1, 0], [0, 2, 0]]);

test('a puzzle with no solution is decided 0', () => {
  const r = solve(NONE);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 0);
  assert.equal(r.solution, undefined);
});

test('a puzzle with exactly one solution is decided 1 and the solution passes check()', () => {
  const r = solve(UNIQUE);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 1);
  assert.equal(r.depth, 0);
  assert.equal(check(UNIQUE, r.solution).status, 'solved');
});

test('a two-solution puzzle gives many, with a solution that passes check()', () => {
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
  assert.equal(r.reason, 'invalid-puzzle');
});

test('a bad node budget is a programmer error', () => {
  assert.throws(() => solve(NONE, { nodeBudget: 0 }), RangeError);
  assert.throws(() => solve(NONE, { nodeBudget: 1.5 }), RangeError);
});

test('two separate loops are never a solution, even when every clue is met', () => {
  // A ring round cells 0-1 and another round cells 3-4 meet every clue below;
  // no single loop does (cell 2 says no side).
  const rings = puzzleOf(5, 1, [[0, 0, 3], [1, 0, 3], [2, 0, 0], [3, 0, 3], [4, 0, 3]]);
  const r = solve(rings);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 0);
  // The counting rules settle every edge; only the whole-board check sees two loops.
  assert.equal(reasoningTier(rings), null);
  // Without the clue on cell 2 a single loop round the whole strip is the answer.
  assert.equal(solve(puzzleOf(5, 1, [[0, 0, 3], [1, 0, 2], [2, 0, 2], [3, 0, 2], [4, 0, 3]])).count, 1);
});

test('reasoning tier: counting, whole board, what-if, stuck, and no solution', () => {
  assert.equal(reasoningTier(UNIQUE), 1);
  assert.equal(reasoningTier(TIER2), 2);
  assert.equal(reasoningTier(BRANCHY), 3);
  assert.equal(reasoningTier(EXPERT), 4);
  assert.equal(reasoningTier(TWO_SOLUTIONS), 4);
  assert.equal(reasoningTier(NONE), null);
});

test('difficulty labels: easy, medium, hard, and expert as its own category', () => {
  assert.deepEqual(TIER_LABELS, { 1: 'easy', 2: 'medium', 3: 'hard', 4: 'expert' });
  assert.equal(difficultyLabel(UNIQUE), 'easy');
  assert.equal(difficultyLabel(TIER2), 'medium');
  assert.equal(difficultyLabel(BRANCHY), 'hard');
  assert.equal(solve(EXPERT).count, 1);
  assert.equal(difficultyLabel(EXPERT), 'expert');
});

test('no label without exactly one solution: none, many, or not decided', () => {
  assert.equal(difficultyLabel(NONE), null);
  assert.equal(difficultyLabel(TWO_SOLUTIONS), null);
  assert.equal(solve(EXPERT, { nodeBudget: 1 }).status, 'indeterminate');
  assert.equal(difficultyLabel(EXPERT, { nodeBudget: 1 }), null);
});

test('the largest board is solved without overflowing the stack; larger ones are invalid', () => {
  const corner = (w, h) => puzzleOf(w, h, [[0, 0, 0]]);
  const big = solve(corner(16, 16));
  assert.equal(big.status, 'decided');
  assert.equal(big.count, 'many');
  assert.equal(check(corner(16, 16), big.solution).status, 'solved');
  const invalid = { count: null, status: 'indeterminate', nodes: 0, depth: 0, reason: 'invalid-puzzle' };
  assert.deepEqual(solve(corner(17, 16)), invalid);
  assert.deepEqual(solve(corner(50, 50)), invalid);
});

test('reasoning tier agrees with the solver on seeded instances: 1 to 3 means unique, null means none', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 600; seed++) {
    const puzzle = randomFencesInstance(seed);
    const tier = reasoningTier(puzzle);
    const { count } = solve(puzzle);
    seen.add(tier);
    if (tier === null) assert.equal(count, 0, `seed ${seed}`);
    else if (tier < 4) assert.equal(count, 1, `seed ${seed} tier ${tier}`);
  }
  for (const tier of [null, 1, 2, 3, 4]) assert.ok(seen.has(tier), `no instance of tier ${tier}`);
});
