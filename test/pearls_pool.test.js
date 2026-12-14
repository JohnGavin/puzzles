import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/core/pearls/format.js';
import { check } from '../src/core/pearls/rules.js';
import { solve } from '../src/core/pearls/solver.js';
import { difficultyLabel } from '../src/core/pearls/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolFor, signature, nearestLevel } from '../src/core/pearls/pool.js';
import { candidate, levelBoards, POOL_PATH, PER_LEVEL, GENERATOR_VERSION } from '../tools/generate_pearls.mjs';
import { bruteForce } from './helpers/pearls_bruteforce.js';

const pool = JSON.parse(readFileSync(POOL_PATH, 'utf8'));
const LEVELS = POOL_SIZES.flatMap((size) => POOL_LEVELS.map((difficulty) => ({ size, difficulty })));

test('every size and level has a full set of different boards', () => {
  assert.equal(pool.generator_version, GENERATOR_VERSION);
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
      assert.equal(puzzle.topology.w, level.size, name);
      assert.equal(puzzle.topology.h, level.size, name);
      const r = solve(puzzle);
      assert.equal(r.status, 'decided', name);
      assert.equal(r.count, 1, name);
      assert.equal(check(puzzle, r.solution).status, 'solved', name);
      assert.equal(difficultyLabel(puzzle), level.difficulty, name);
    }
  }
});

test('the 5x5 boards have one solution by brute force too', () => {
  for (const difficulty of POOL_LEVELS) {
    for (const puzzle of poolFor(pool, { size: 5, difficulty })) {
      assert.equal(bruteForce(puzzle).count, 1, `${difficulty} seed ${puzzle.seed}`);
    }
  }
});

// The whole file takes minutes to rebuild, which is too slow for CI: run
// `node tools/generate_pearls.mjs --check` for that. Here the small sizes are
// rebuilt completely (seed search included), and for the larger ones the first
// board of each level is rebuilt from its seed. Bytes are compared, not objects.
test('the generator reproduces committed boards byte for byte', () => {
  const lines = new Set(readFileSync(POOL_PATH, 'utf8').split('\n').map((l) => l.trim().replace(/,$/, '')));
  for (const level of LEVELS) {
    const all = poolFor(pool, level);
    const small = level.size <= 7;
    const stored = small ? all : all.slice(0, 1);
    const rebuilt = small
      ? levelBoards(level.size, level.difficulty)
      : stored.map((p) => candidate(level.size, level.difficulty, p.seed));
    assert.equal(rebuilt.length, stored.length, `${level.size} ${level.difficulty}`);
    rebuilt.forEach((puzzle, i) => {
      const text = JSON.stringify(puzzle);
      assert.equal(text, JSON.stringify(stored[i]), `${level.size} ${level.difficulty} #${i}`);
      assert.ok(lines.has(text), `${level.size} ${level.difficulty} #${i} is not a line of the file`);
    });
  }
});

test('an empty level falls back to the nearest level at the same size', () => {
  const some = { levels: { '5.easy': [{}], '5.hard': [{}] } };
  assert.deepEqual(nearestLevel(some, { size: 5, difficulty: 'expert' }), { size: 5, difficulty: 'hard' });
  assert.deepEqual(nearestLevel(some, { size: 5, difficulty: 'medium' }), { size: 5, difficulty: 'easy' });
  assert.equal(nearestLevel(some, { size: 7, difficulty: 'easy' }), null);
});
