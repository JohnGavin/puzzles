import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../src/core/bridges/solver.js';
import { check } from '../src/core/bridges/rules.js';
import { P } from './helpers/bridges_fixtures.js';

// Four corners that each need 2: the only connected answer is the 4-cycle
// (double bridges on two opposite sides would leave two separate groups).
const UNIQUE = P(3, 3, [[0, 0, 2], [2, 0, 2], [0, 2, 2], [2, 2, 2]]);
// Four corners that each need 3: sides carry (2,1,1,2) or (1,2,2,1) bridges
// round the square, both connected: two solutions.
const TWO_SOLUTIONS = P(3, 3, [[0, 0, 3], [2, 0, 3], [0, 2, 3], [2, 2, 3]]);
// More than two solutions would also be 'many'; this one has no solution at all.
const NONE = P(3, 1, [[0, 0, 1], [2, 0, 2]]);
// Needs real branching: loop of six islands with room to double up.
const BRANCHY = P(5, 3, [[0, 0, 2], [2, 0, 3], [4, 0, 2], [0, 2, 2], [2, 2, 3], [4, 2, 2]]);

test('a puzzle with no solution is decided 0', () => {
  const r = solve(NONE);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 0);
  assert.equal(r.solution, undefined);
});

test('a puzzle with exactly one solution is decided 1 and the solution passes check()', () => {
  const r = solve(P(3, 1, [[0, 0, 2], [2, 0, 2]]));
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 1);
  assert.deepEqual(r.solution, [{ a: 0, b: 1, count: 2 }]);
});

test('known two-solution fixture gives many, with a solution that passes check()', () => {
  const r = solve(TWO_SOLUTIONS);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 'many');
  assert.equal(check(TWO_SOLUTIONS, r.solution).status, 'solved');
});

test('the unique fixture used for budget tests is unique', () => {
  const r = solve(UNIQUE);
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 1);
  assert.equal(check(UNIQUE, r.solution).status, 'solved');
});

test('a tiny node budget gives indeterminate where a normal budget decides', () => {
  const normal = solve(BRANCHY);
  assert.equal(normal.status, 'decided');
  assert.ok(normal.nodes > 1, `fixture needs branching, took ${normal.nodes} node(s)`);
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
  const a = solve(BRANCHY);
  const b = solve(BRANCHY);
  assert.deepEqual(a, b);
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
