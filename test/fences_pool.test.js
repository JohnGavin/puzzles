import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/core/fences/format.js';
import { check } from '../src/core/fences/rules.js';
import { solve } from '../src/core/fences/solver.js';
import { difficultyLabel } from '../src/core/fences/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolFor, signature, nearestLevel } from '../src/core/fences/pool.js';
import { candidate, levelBoards, POOL_PATH, PER_LEVEL, GENERATOR_VERSION } from '../tools/generate_fences.mjs';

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
      assert.equal(puzzle.width, level.size, name);
      assert.equal(puzzle.height, level.size, name);
      const r = solve(puzzle);
      assert.equal(r.status, 'decided', name);
      assert.equal(r.count, 1, name);
      assert.equal(check(puzzle, r.solution).status, 'solved', name);
      assert.equal(difficultyLabel(puzzle), level.difficulty, name);
    }
  }
});

// The brute force is limited to 4x4 cells, so uniqueness of the real boards is
// checked a second way: with each edge of the found loop ruled out in turn, the
// search must find no loop at all (a second solution would have to miss an edge
// of the first).
test('no other loop exists: ruling out any edge of the solution leaves none (5x5 and 7x7)', () => {
  for (const level of LEVELS.filter((l) => l.size <= 7)) {
    for (const puzzle of poolFor(pool, level)) {
      const loop = solve(puzzle).solution;
      for (const { a, b } of loop) {
        const r = solve(puzzle, { _forbid: [`${a}|${b}`] });
        assert.equal(r.status, 'decided', `${level.size} ${level.difficulty} seed ${puzzle.seed}`);
        assert.equal(r.count, 0, `${level.size} ${level.difficulty} seed ${puzzle.seed} edge ${a}|${b}`);
      }
    }
  }
});

// The whole file takes under a minute to rebuild, which is too slow for CI:
// run `node tools/generate_fences.mjs --check` for that. Here the 5x5 and 7x7
// levels are rebuilt completely (seed search included), and for 9x9 the first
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
  assert.deepEqual(poolFor(undefined, { size: 5, difficulty: 'easy' }), []);
});
