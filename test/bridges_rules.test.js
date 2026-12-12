import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, eligiblePairs, RULES } from '../src/core/bridges/rules.js';
import { FIXTURES, P, RULE_MUTANTS, rulesUnderTest } from './helpers/bridges_fixtures.js';

const rulesOf = (result) => [...new Set(result.violations.map((v) => v.rule))].sort();

// Runs every fixture against a rule table; returns the names that disagree.
function failingFixtures(rules) {
  const failing = [];
  for (const f of FIXTURES) {
    const result = check(f.puzzle, f.state, rules);
    const same = result.status === f.status && JSON.stringify(rulesOf(result)) === JSON.stringify(f.rules);
    if (!same) failing.push(f.name);
  }
  return failing;
}

for (const f of FIXTURES) {
  test(`check: ${f.name}`, () => {
    const result = check(f.puzzle, f.state, rulesUnderTest);
    assert.equal(result.status, f.status);
    assert.deepEqual(rulesOf(result), f.rules);
  });
}

test('fixtures reach solved, unsolved and invalid for every rule H-R1..H-R5', () => {
  for (const rule of ['H-R1', 'H-R2', 'H-R3', 'H-R4', 'H-R5']) {
    const statuses = new Set(FIXTURES.filter((f) => f.name.startsWith(`${rule} `)).map((f) => f.status));
    assert.ok(statuses.has('unsolved'), `${rule} has no unsolved fixture`);
    assert.ok(statuses.has('invalid'), `${rule} has no invalid fixture`);
  }
  assert.ok(FIXTURES.some((f) => f.status === 'solved'));
});

test('violations name the islands and bridges to highlight', () => {
  const crossing = check(P(5, 5, [[0, 2, 2], [4, 2, 2], [2, 0, 2], [2, 4, 2]]), [
    { a: 0, b: 1, count: 1 },
    { a: 2, b: 3, count: 1 },
  ]).violations.find((v) => v.kind === 'crossing');
  assert.deepEqual(crossing.bridges, [{ a: 0, b: 1 }, { a: 2, b: 3 }]);
  assert.deepEqual([...crossing.islands].sort(), [0, 1, 2, 3]);

  const under = check(P(3, 1, [[0, 0, 2], [2, 0, 2]]), [{ a: 0, b: 1, count: 1 }]).violations;
  assert.deepEqual(under.map((v) => [v.rule, v.kind, v.islands]), [
    ['H-R4', 'under', [0]],
    ['H-R4', 'under', [1]],
  ]);
});

test('check never throws on a malformed state or puzzle', () => {
  const puzzle = P(3, 1, [[0, 0, 2], [2, 0, 2]]);
  for (const state of [null, undefined, 5, 'x', {}, [null], [{}], [{ a: 'x', b: 1, count: 1 }], [{ a: 0, b: 1, count: -1 }], [{ a: 0, b: 1, count: 1.5 }], [{ a: 0, b: 0, count: 1 }]]) {
    const result = check(puzzle, state);
    assert.ok(['solved', 'unsolved', 'invalid'].includes(result.status));
    assert.notEqual(result.status, 'solved');
  }
  assert.equal(check(null, []).status, 'invalid');
  assert.equal(check({ version: 2 }, []).status, 'invalid');
});

test('eligiblePairs: nearest neighbour right and down only', () => {
  const pairs = eligiblePairs(P(5, 1, [[0, 0, 1], [2, 0, 2], [4, 0, 1]]));
  assert.deepEqual(pairs, [{ a: 0, b: 1 }, { a: 1, b: 2 }]);
});

// Each mutant is one faulty rule function injected into check(). Every one must
// make at least one fixture disagree, and the real rules must make none.
test('real rules agree with every fixture', () => {
  assert.deepEqual(failingFixtures(RULES), []);
});

const EXPECTED_CATCH = {
  'H-R1': 'H-R1 invalid: bridge skips an island',
  'H-R2': 'H-R2 invalid: three bridges on one pair',
  'H-R3': 'H-R3 invalid: two bridges cross',
  'H-R4': 'H-R4 unsolved: island under its number',
  'H-R5': 'H-R5 invalid: two full groups',
};

for (const [rule, mutantRules] of Object.entries(RULE_MUTANTS)) {
  test(`mutant ${rule} is caught by a fixture`, () => {
    const failing = failingFixtures(mutantRules);
    assert.ok(failing.length > 0, `mutant ${rule} survived every fixture`);
    assert.ok(failing.includes(EXPECTED_CATCH[rule]), `mutant ${rule} was not caught by "${EXPECTED_CATCH[rule]}"; failing: ${failing.join(' | ')}`);
  });
}
