import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, shapeOf } from '../src/core/shapes/format.js';
import { check } from '../src/core/shapes/rules.js';
import { solve } from '../src/core/shapes/solver.js';
import { difficultyLabel } from '../src/core/shapes/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolFor, signature, nearestLevel } from '../src/core/shapes/pool.js';
import { layoutShapes } from '../src/ui/shapes_layout.js';
import { createGames } from '../src/ui/games.js';
import { candidate, recipeFor, POOL_PATH, PER_LEVEL, GENERATOR_VERSION } from '../tools/generate_shapes.mjs';

const pool = JSON.parse(readFileSync(POOL_PATH, 'utf8'));
const LEVELS = POOL_SIZES.flatMap((size) => POOL_LEVELS.map((difficulty) => ({ size, difficulty })));
const filled = LEVELS.filter((level) => poolFor(pool, level).length > 0);

test('every size has boards, and no level holds repeats', () => {
  assert.equal(pool.generator_version, GENERATOR_VERSION);
  assert.equal(Object.keys(pool.levels).length, LEVELS.length);
  for (const size of POOL_SIZES) assert.ok(filled.some((l) => l.size === size), `${size}`);
  for (const level of LEVELS) {
    const list = poolFor(pool, level);
    assert.ok(list.length <= PER_LEVEL);
    assert.equal(new Set(list.map(signature)).size, list.length, `${level.size} ${level.difficulty}`);
  }
});

test('every committed board is valid, has one solution and the label of its level', () => {
  for (const level of filled) {
    const { max } = recipeFor(level.size, level.difficulty);
    for (const puzzle of poolFor(pool, level)) {
      const name = `${level.size} ${level.difficulty} seed ${puzzle.seed}`;
      assert.deepEqual(validate(puzzle), [], name);
      assert.equal(puzzle.size, level.size, name);
      assert.ok(puzzle.pieces.every((p) => { const n = shapeOf(p).cells.length; return n >= 2 && n <= max; }), name);
      const r = solve(puzzle);
      assert.deepEqual([r.status, r.count], ['decided', 1], name);
      assert.equal(check(puzzle, r.solutions[0]).status, 'solved', name);
      assert.equal(difficultyLabel(puzzle), level.difficulty, name);
    }
  }
});

test('most pieces in the pool have 2 to 5 squares', () => {
  const sizes = filled.flatMap((l) => poolFor(pool, l).flatMap((p) => p.pieces.map((t) => shapeOf(t).cells.length)));
  assert.ok(sizes.filter((n) => n <= 5).length > 0.8 * sizes.length);
});

// 449 px: what a 360x640 screen leaves for the canvas. 360 px: the smallest the
// page ever makes it (main.js), as when browser bars take up the screen.
test('every committed tray fits a phone with readable tray squares', () => {
  for (const height of [449, 360]) {
    for (const level of filled) {
      for (const puzzle of poolFor(pool, level)) {
        const l = layoutShapes(360, height, puzzle);
        const last = l.slots.at(-1);
        const name = `${height}px ${level.size} ${level.difficulty} seed ${puzzle.seed}`;
        assert.ok(last.y + last.h <= height, name);
        assert.ok(l.cell >= 30 && l.unit >= 8, `${name}: cell ${l.cell}, unit ${l.unit}`);
      }
    }
  }
});

// The whole file takes minutes to rebuild (`node tools/generate_shapes.mjs
// --check`). Here the first board of each level is rebuilt from its seed, where
// that is quick. Bytes are compared, not objects.
test('the generator reproduces committed boards byte for byte', () => {
  const lines = new Set(readFileSync(POOL_PATH, 'utf8').split('\n').map((l) => l.trim().replace(/,$/, '')));
  for (const level of filled.filter((l) => l.size <= 7)) {
    const [first] = poolFor(pool, level);
    const text = JSON.stringify(candidate(level.size, level.difficulty, first.seed));
    assert.equal(text, JSON.stringify(first), `${level.size} ${level.difficulty}`);
    assert.ok(lines.has(text), `${level.size} ${level.difficulty} is not a line of the file`);
  }
});

test('an empty level is never served under its name', () => {
  const some = { levels: { '8.medium': [poolFor(pool, filled[0])[0]] } };
  const wanted = { size: 8, difficulty: 'easy' };
  const { shapes } = createGames({ get: () => null, set: () => {}, newSeed: () => 1, shapesPool: some });
  assert.equal(shapes.available(wanted), false);
  assert.equal(shapes.open(wanted).puzzle, null);
  assert.equal(shapes.fresh(wanted).puzzle, null);
  // The level offered instead is named as what it is.
  assert.deepEqual(nearestLevel(some, wanted), { size: 8, difficulty: 'medium' });
  assert.equal(nearestLevel(some, { size: 5, difficulty: 'easy' }), null);
});
