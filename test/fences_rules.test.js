import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, RULES } from '../src/core/fences/rules.js';
import { FIXTURES, puzzleOf, path, outline, RULE_MUTANTS, rulesUnderTest } from './helpers/fences_fixtures.js';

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
  test(`fences check: ${f.name}`, () => {
    const result = check(f.puzzle, f.state, rulesUnderTest);
    assert.equal(result.status, f.status);
    assert.deepEqual(rulesOf(result), f.rules);
  });
}

test('fixtures reach unsolved and invalid for each rule F-R1 and F-R2, and solved', () => {
  for (const rule of ['F-R1', 'F-R2']) {
    const statuses = new Set(FIXTURES.filter((f) => f.name.startsWith(`${rule} `)).map((f) => f.status));
    assert.ok(statuses.has('unsolved'), `${rule} has no unsolved fixture`);
    assert.ok(statuses.has('invalid'), `${rule} has no invalid fixture`);
  }
  assert.ok(FIXTURES.some((f) => f.status === 'solved'));
});

test('each of the faults that cannot be repaired is reported as its own kind', () => {
  const kinds = (puzzle, state) => [...new Set(check(puzzle, state).violations.filter((v) => v.fatal).map((v) => v.kind))];
  assert.deepEqual(kinds(puzzleOf(3, 3, [[2, 2, 0]]), [...outline(0, 0, 2, 1), ...path([1, 0], [1, 1])]), ['branch']);
  assert.deepEqual(kinds(puzzleOf(5, 2, [[2, 0, 2]]), [...outline(0, 0, 2, 1), ...outline(3, 0, 2, 1)]), ['extra-line']);
  assert.deepEqual(kinds(puzzleOf(3, 3, [[0, 0, 1]]), path([0, 0], [1, 0], [1, 1])), ['clue-exceeded']);
  assert.deepEqual(kinds(puzzleOf(3, 3, [[0, 1, 2]]), outline(0, 0, 2, 1)), ['clue-short']);
});

test('violations name the dots, cells and segments to highlight', () => {
  const spur = check(puzzleOf(3, 3, [[2, 2, 0]]), [...outline(0, 0, 2, 1), ...path([1, 0], [1, 1])]).violations.filter((v) => v.kind === 'branch');
  assert.deepEqual(spur.map((v) => v.nodes[0]).sort(), ['1,0', '1,1']);
  assert.equal(spur[0].segments.length, 3);
  const over = check(puzzleOf(3, 3, [[0, 0, 2]]), outline(0, 0, 2, 1)).violations;
  assert.deepEqual(over.map((v) => [v.rule, v.kind, v.cells]), [['F-R2', 'clue-exceeded', ['0,0']]]);
  assert.equal(over[0].segments.length, 3);
});

test('check never throws on a malformed state or puzzle', () => {
  const puzzle = puzzleOf(3, 3, [[0, 0, 1]]);
  for (const state of [null, undefined, 5, 'x', {}, [null], [{}], [{ a: 1, b: 2 }], [{ a: '0,0', b: '0,0' }], [{ a: '0,0', b: '9,9' }]]) {
    const result = check(puzzle, state);
    assert.ok(['unsolved', 'invalid'].includes(result.status), JSON.stringify(state));
  }
  assert.equal(check(null, []).status, 'invalid');
  assert.equal(check({ version: 2 }, []).status, 'invalid');
});

// Each mutant is one faulty rule function injected into check(). Every one must
// make at least one fixture disagree, and the real rules must make none.
test('real fences rules agree with every fixture', () => {
  assert.deepEqual(failingFixtures(RULES), []);
});

const EXPECTED_CATCH = {
  'F-R1': 'F-R1 invalid: two loops',
  'F-R1-branch': 'F-R1 invalid: branch',
  'F-R2': 'F-R2 invalid: a clue exceeded in a closed loop',
  'F-R2-short': 'F-R2 invalid: a clue short in a closed loop',
};

for (const [rule, mutantRules] of Object.entries(RULE_MUTANTS)) {
  test(`mutant ${rule} is caught by a fixture`, () => {
    const failing = failingFixtures(mutantRules);
    assert.ok(failing.includes(EXPECTED_CATCH[rule]), `mutant ${rule} was not caught by "${EXPECTED_CATCH[rule]}"; failing: ${failing.join(' | ')}`);
  });
}
