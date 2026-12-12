import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parse, serialise } from '../src/core/format.js';
import { solve } from '../src/core/bridges/solver.js';
import { check } from '../src/core/bridges/rules.js';
import { bruteForce, naivePairs } from './helpers/bridges_bruteforce.js';

const DIR = fileURLToPath(new URL('../puzzles/', import.meta.url));
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

test('there are 3 to 5 committed puzzles', () => {
  assert.ok(files.length >= 3 && files.length <= 5, `found ${files.length}`);
});

for (const file of files) {
  const text = readFileSync(join(DIR, file), 'utf8');
  const { puzzle, problems } = parse(text);

  test(`${file}: valid format and canonical bytes`, () => {
    assert.deepEqual(problems, []);
    assert.equal(serialise(puzzle), text);
  });

  test(`${file}: solver says count 1, decided`, () => {
    const r = solve(puzzle);
    assert.equal(r.status, 'decided');
    assert.equal(r.count, 1);
  });

  test(`${file}: the solver's solution is accepted by check() as solved`, () => {
    const r = solve(puzzle);
    assert.ok(r.solution, 'solver returned a solution');
    assert.equal(check(puzzle, r.solution).status, 'solved');
  });

  test(`${file}: fits a phone (at most 8 columns, at most 150 drawn objects)`, () => {
    assert.ok(puzzle.width <= 8 && puzzle.height <= 8);
    // grid lines + 3 meshes per island + up to 2 bars per eligible pair
    const objects = puzzle.width + 1 + puzzle.height + 1 + 3 * puzzle.islands.length + 2 * naivePairs(puzzle).length;
    assert.ok(objects <= 150, `${objects} objects`);
  });

  if (naivePairs(puzzle).length <= 12) {
    test(`${file}: brute force agrees (count 1)`, () => {
      assert.equal(bruteForce(puzzle).count, 1);
    });
  }
}

test('at least one puzzle is small enough for the brute-force cross-check', () => {
  const small = files.filter((f) => naivePairs(parse(readFileSync(join(DIR, f), 'utf8')).puzzle).length <= 12);
  assert.ok(small.length >= 1);
});
