import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solve } from '../src/core/lamps/solver.js';
import { check } from '../src/core/lamps/rules.js';
import { reasoningTier, difficultyLabel, TIER_LABELS } from '../src/core/lamps/difficulty.js';
import { validate, parse, serialise } from '../src/core/lamps/format.js';
import { poolFor } from '../src/core/lamps/pool.js';
import { randomLampsInstance } from '../tools/random_instance.mjs';
import { puzzleOf } from './helpers/lamps_fixtures.js';

// Found by a seeded search of tools/random_instance.mjs (seed in the comment).
// seed 10: no lighting meets these numbers.
const NONE = puzzleOf(3, 4, [[0, 1, 0], [1, 1, 2], [2, 1, 1], [2, 2, 1]]);
// seed 3: the forced moves settle it.
const UNIQUE = puzzleOf(4, 2, [[0, 0, 1], [0, 1, 0], [1, 1, 2], [3, 1, 1]]);
// seed 1: needs a cell crossed off because a lamp there would starve something.
const TIER2 = puzzleOf(3, 2, [[2, 0, 0]]);
// seed 36: needs a what-if, and guessing in the solver.
const BRANCHY = puzzleOf(4, 4, [[0, 0, 0], [2, 1, 2], [1, 2, 2], [3, 2, 1]]);
// seed 2: two lightings fit.
const TWO_SOLUTIONS = puzzleOf(4, 2, [[2, 1, 1]]);
// The one expert board in the pool: none turned up among small random boards.
const pool = JSON.parse(readFileSync(new URL('../data/lamps_pool.json', import.meta.url), 'utf8'));
const EXPERT = poolFor(pool, { size: 10, difficulty: 'expert' })[0];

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

test('indeterminate never reports 0 or 1, at any budget below what the search needs', () => {
  const normal = solve(BRANCHY);
  assert.equal(normal.count, 1);
  assert.ok(normal.nodes > 1, `fixture needs branching, took ${normal.nodes} node(s)`);
  for (let budget = 1; budget < normal.nodes; budget++) {
    const r = solve(BRANCHY, { nodeBudget: budget });
    assert.equal(r.status, 'indeterminate', `budget ${budget}`);
    assert.equal(r.count, null, `budget ${budget}`);
    assert.equal(r.solution, undefined);
  }
  assert.equal(solve(BRANCHY, { nodeBudget: normal.nodes }).status, 'decided');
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

test('reasoning tier: forced moves, look-ahead, what-if, stuck, and no solution', () => {
  assert.equal(reasoningTier(UNIQUE), 1);
  assert.equal(reasoningTier(TIER2), 2);
  assert.equal(reasoningTier(BRANCHY), 3);
  assert.equal(reasoningTier(EXPERT), 4);
  assert.equal(reasoningTier(TWO_SOLUTIONS), 4);
  assert.equal(reasoningTier(NONE), null);
  // With a limit, the answer only has to say that the limit was passed.
  assert.equal(reasoningTier(TIER2, 1), 2);
  assert.equal(reasoningTier(BRANCHY, 2), 3);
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

test('reasoning tier agrees with the solver on seeded instances: 1 to 3 means unique, null means none', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 600; seed++) {
    const puzzle = randomLampsInstance(seed);
    const tier = reasoningTier(puzzle);
    const { count } = solve(puzzle);
    seen.add(tier);
    if (tier === null) assert.equal(count, 0, `seed ${seed}`);
    else if (tier < 4) assert.equal(count, 1, `seed ${seed} tier ${tier}`);
  }
  for (const tier of [null, 1, 2, 3, 4]) assert.ok(seen.has(tier), `no instance of tier ${tier}`);
});

test('the largest board is solved without overflowing the stack; larger ones are invalid', () => {
  const big = puzzleOf(16, 16, [[0, 0, 0]]);
  const r = solve(big);
  assert.equal(r.count, 'many');
  assert.equal(check(big, r.solution).status, 'solved');
  assert.equal(solve(puzzleOf(17, 16, [])).reason, 'invalid-puzzle');
});

test('format: a round trip is exact, and bad puzzles are reported', () => {
  for (const puzzle of [UNIQUE, puzzleOf(3, 3, []), puzzleOf(3, 3, [[1, 1], [0, 0, 4]])]) {
    const { puzzle: back, problems } = parse(serialise(puzzle));
    assert.deepEqual(problems, []);
    assert.deepEqual(back, puzzle);
  }
  const codes = (change) => validate({ ...puzzleOf(3, 3, [[1, 1, 2]]), ...change }).map((p) => p.code);
  assert.deepEqual(codes({}), []);
  assert.deepEqual(codes({ genre: 'fences' }), ['genre']);
  assert.deepEqual(codes({ width: 0 }), ['size']);
  assert.deepEqual(codes({ walls: [{ cell: '1,1', n: 5 }] }), ['wall-number']);
  assert.deepEqual(codes({ walls: [{ cell: '1,1', extra: 1 }] }), ['wall-shape']);
  assert.deepEqual(codes({ walls: [{ cell: '3,0' }] }), ['wall-off-board']);
  assert.deepEqual(codes({ walls: [{ cell: '1,1' }, { cell: '1,1' }] }), ['wall-duplicate']);
  assert.deepEqual(codes({ width: 1, height: 1, walls: [{ cell: '0,0' }] }), ['walls']);
  assert.equal(parse('{nope').puzzle, null);
  assert.throws(() => serialise({}), /invalid puzzle/);
});
