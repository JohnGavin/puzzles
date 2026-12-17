import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, RULES } from '../src/core/lamps/rules.js';
import { FIXTURES, puzzleOf, RULE_MUTANTS, rulesUnderTest } from './helpers/lamps_fixtures.js';

const rulesOf = (result) => [...new Set(result.violations.map((v) => v.rule))].sort();

// Runs every fixture against a rule table; returns the names that disagree.
function failingFixtures(rules) {
  return FIXTURES.filter((f) => {
    const result = check(f.puzzle, f.state, rules);
    return result.status !== f.status || JSON.stringify(rulesOf(result)) !== JSON.stringify(f.rules);
  }).map((f) => f.name);
}

for (const f of FIXTURES) {
  test(`lamps check: ${f.name}`, () => {
    const result = check(f.puzzle, f.state, rulesUnderTest);
    assert.equal(result.status, f.status);
    assert.deepEqual(rulesOf(result), f.rules);
  });
}

test('fixtures reach unsolved and invalid for each rule, and solved', () => {
  for (const rule of ['L-R1', 'L-R2', 'L-R3']) {
    const statuses = new Set(FIXTURES.filter((f) => f.name.startsWith(`${rule} `)).map((f) => f.status));
    assert.ok(statuses.has('unsolved'), `${rule} has no unsolved fixture`);
    assert.ok(statuses.has('invalid'), `${rule} has no invalid fixture`);
  }
  assert.ok(FIXTURES.some((f) => f.status === 'solved'));
});

test('violations name the cells to highlight', () => {
  const cells = (puzzle, state, kind) => check(puzzle, state).violations.filter((v) => v.kind === kind).flatMap((v) => v.cells);
  assert.deepEqual(cells(puzzleOf(3, 1, []), ['0,0', '2,0'], 'clash'), ['0,0', '2,0']);
  assert.deepEqual(cells(puzzleOf(3, 1, [[1, 0, 1]]), ['0,0', '2,0'], 'clue-exceeded'), ['1,0']);
  assert.deepEqual(cells(puzzleOf(2, 2, [[1, 0, 1]]), ['0,0'], 'unlightable'), ['1,1']);
});

test('check never throws on a malformed state or puzzle', () => {
  const puzzle = puzzleOf(3, 3, [[1, 1, 0]]);
  for (const state of [null, undefined, 5, 'x', {}, [null], [{}], [7], ['9,9'], ['1,1']]) {
    const result = check(puzzle, state);
    assert.ok(['unsolved', 'invalid'].includes(result.status), JSON.stringify(state));
  }
  assert.equal(check(null, []).status, 'invalid');
  assert.equal(check({ version: 2 }, []).status, 'invalid');
});

// Each mutant is one faulty rule function injected into check(). Every one must
// make at least one fixture disagree, and the real rules must make none.
test('real lamps rules agree with every fixture', () => {
  assert.deepEqual(failingFixtures(RULES), []);
});

const EXPECTED_CATCH = {
  'L-R1': 'L-R1 invalid: two lamps in one row',
  'L-R2': 'L-R2 invalid: a number exceeded',
  'L-R2-short': 'L-R2 invalid: a number short with every cell lit',
  'L-R3': 'L-R3 unsolved: nothing placed',
  'L-R3-stuck': 'L-R3 invalid: a met number leaves a cell nothing can light',
};

for (const [rule, mutantRules] of Object.entries(RULE_MUTANTS)) {
  test(`mutant ${rule} is caught by a fixture`, () => {
    const failing = failingFixtures(mutantRules);
    assert.ok(failing.includes(EXPECTED_CATCH[rule]), `mutant ${rule} was not caught by "${EXPECTED_CATCH[rule]}"; failing: ${failing.join(' | ')}`);
  });
}
