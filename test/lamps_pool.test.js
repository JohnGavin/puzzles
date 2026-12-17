import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../src/core/lamps/format.js';
import { check } from '../src/core/lamps/rules.js';
import { solve } from '../src/core/lamps/solver.js';
import { difficultyLabel } from '../src/core/lamps/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolFor, signature, nearestLevel } from '../src/core/lamps/pool.js';
import { candidate, levelBoards, POOL_PATH, PER_LEVEL, GENERATOR_VERSION } from '../tools/generate_lamps.mjs';

const pool = JSON.parse(readFileSync(POOL_PATH, 'utf8'));
const LEVELS = POOL_SIZES.flatMap((size) => POOL_LEVELS.map((difficulty) => ({ size, difficulty })));
// Levels the generator could not fill. Expert boards are rare.
const SHORT = { '5.expert': 0, '7.expert': 0, '10.expert': 1 };
const wanted = ({ size, difficulty }) => SHORT[`${size}.${difficulty}`] ?? PER_LEVEL;

test('every level holds the boards recorded here, all different', () => {
  assert.equal(pool.generator_version, GENERATOR_VERSION);
  for (const level of LEVELS) {
    const list = poolFor(pool, level);
    assert.equal(list.length, wanted(level), `${level.size} ${level.difficulty}`);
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

// The brute force is limited to 16 white cells, so uniqueness of the real boards
// is checked a second way. No solution can hold all the lamps of another and
// more, so a second one would have to miss a lamp of the first: with each lamp
// of the found solution ruled out in turn, the search must find nothing.
test('no other solution exists: ruling out any lamp of the solution leaves none', () => {
  for (const level of LEVELS) {
    for (const puzzle of poolFor(pool, level)) {
      for (const lamp of solve(puzzle).solution) {
        const r = solve(puzzle, { _forbid: [lamp] });
        const name = `${level.size} ${level.difficulty} seed ${puzzle.seed} lamp ${lamp}`;
        assert.equal(r.status, 'decided', name);
        assert.equal(r.count, 0, name);
      }
    }
  }
});

// A full rebuild searches every seed for the empty expert levels:
// `node tools/generate_lamps.mjs --check` does that. Here the easy, medium and
// hard levels are rebuilt completely, and the one expert board from its seed.
// Bytes are compared, not objects.
test('the generator reproduces committed boards byte for byte', () => {
  const lines = new Set(readFileSync(POOL_PATH, 'utf8').split('\n').map((l) => l.trim().replace(/,$/, '')));
  for (const level of LEVELS) {
    const stored = poolFor(pool, level);
    const rebuilt =
      level.difficulty === 'expert'
        ? stored.map((p) => candidate(level.size, level.difficulty, p.seed))
        : levelBoards(level.size, level.difficulty);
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
