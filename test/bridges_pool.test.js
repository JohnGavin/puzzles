import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/core/format.js';
import { check } from '../src/core/bridges/rules.js';
import { solve } from '../src/core/bridges/solver.js';
import { difficultyLabel } from '../src/core/bridges/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolFor, signature, nearestLevel } from '../src/core/bridges/pool.js';
import { candidate, levelBoards, POOL_PATH, PER_LEVEL, GENERATOR_VERSION } from '../tools/generate_bridges.mjs';
import { bruteForce, naivePairs } from './helpers/bridges_bruteforce.js';
import { P } from './helpers/bridges_fixtures.js';

const pool = JSON.parse(readFileSync(POOL_PATH, 'utf8'));
const LEVELS = POOL_SIZES.flatMap((size) => POOL_LEVELS.map((difficulty) => ({ size, difficulty })));

test('every size and level has a full set of different boards, and there is no expert level', () => {
  assert.equal(pool.generator_version, GENERATOR_VERSION);
  assert.deepEqual([...POOL_LEVELS], ['easy', 'medium', 'hard']);
  for (const level of LEVELS) {
    const list = poolFor(pool, level);
    assert.equal(list.length, PER_LEVEL, `${level.size} ${level.difficulty}`);
    assert.equal(new Set(list.map(signature)).size, list.length);
  }
  assert.equal(Object.keys(pool.levels).length, LEVELS.length);
});

test('every committed board is valid, has one solution and the label of its level', () => {
  for (const level of LEVELS) {
    for (const puzzle of poolFor(pool, level)) {
      const name = `${level.size} ${level.difficulty} seed ${puzzle.seed}`;
      assert.deepEqual(validate(puzzle), [], name);
      assert.equal(puzzle.width, level.size, name);
      assert.equal(puzzle.height, level.size, name);
      const r = solve(puzzle, { nodeBudget: 2000 });
      assert.equal(r.status, 'decided', name);
      assert.equal(r.count, 1, name);
      assert.equal(check(puzzle, r.solution).status, 'solved', name);
      assert.equal(difficultyLabel(puzzle), level.difficulty, name);
    }
  }
});

test('the small 5x5 boards have one solution by brute force too', () => {
  let tried = 0;
  for (const difficulty of POOL_LEVELS) {
    for (const puzzle of poolFor(pool, { size: 5, difficulty })) {
      if (naivePairs(puzzle).length > 12) continue;
      tried += 1;
      assert.equal(bruteForce(puzzle).count, 1, `${difficulty} seed ${puzzle.seed}`);
    }
  }
  assert.ok(tried >= 3, `only ${tried} small enough to brute force`);
});

// The whole file takes under a second to rebuild here, but the rule is the same
// as for the other games: `node tools/generate_bridges.mjs --check` is the full
// byte-for-byte check, and this test rebuilds the first board of each level from
// its seed. Bytes are compared, not objects.
test('the generator reproduces the first board of each level byte for byte', () => {
  const lines = new Set(readFileSync(POOL_PATH, 'utf8').split('\n').map((l) => l.trim().replace(/,$/, '')));
  for (const level of LEVELS) {
    const [first] = poolFor(pool, level);
    const text = JSON.stringify(candidate(level.size, level.difficulty, first.seed));
    assert.equal(text, JSON.stringify(first), `${level.size} ${level.difficulty}`);
    assert.ok(lines.has(text), `${level.size} ${level.difficulty} is not a line of the file`);
  }
});

test('a board without a proven single solution, or of another level, is never kept', () => {
  // Many solutions, and graded hard: the generator is made to hand it over anyway.
  const many = P(3, 3, [[0, 0, 1], [2, 0, 2], [0, 2, 2], [2, 2, 3]]);
  assert.equal(solve(many, { nodeBudget: 2000 }).count, 'many');
  assert.equal(difficultyLabel(many), 'hard');
  assert.equal(candidate(3, 'hard', 1, () => ({ ok: true, puzzle: many })), null);
  assert.deepEqual(levelBoards(3, 'hard', { maxSeeds: 5, make: () => ({ ok: true, puzzle: many }) }), []);
  // One solution, but graded easy: kept as easy only.
  const easy = poolFor(pool, { size: 5, difficulty: 'easy' })[0];
  assert.equal(candidate(5, 'easy', 1, () => ({ ok: true, puzzle: easy })), easy);
  assert.equal(candidate(5, 'hard', 1, () => ({ ok: true, puzzle: easy })), null);
});

test('an empty level falls back to the nearest level at the same size', () => {
  const some = { levels: { '5.easy': [{}], '5.hard': [{}] } };
  assert.deepEqual(nearestLevel(some, { size: 5, difficulty: 'medium' }), { size: 5, difficulty: 'easy' });
  assert.deepEqual(nearestLevel({ levels: { '5.hard': [{}] } }, { size: 5, difficulty: 'easy' }), { size: 5, difficulty: 'hard' });
  assert.equal(nearestLevel(some, { size: 7, difficulty: 'easy' }), null);
});
