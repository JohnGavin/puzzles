import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, RULES } from '../src/core/pearls/rules.js';
import { FIXTURES, puzzleOf, path, rectangle, RULE_MUTANTS, rulesUnderTest } from './helpers/pearls_fixtures.js';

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
  test(`pearls check: ${f.name}`, () => {
    const result = check(f.puzzle, f.state, rulesUnderTest);
    assert.equal(result.status, f.status);
    assert.deepEqual(rulesOf(result), f.rules);
  });
}

test('fixtures reach solved, unsolved and invalid for every rule M-R1..M-R4', () => {
  for (const rule of ['M-R1', 'M-R2', 'M-R3', 'M-R4']) {
    const statuses = new Set(FIXTURES.filter((f) => f.name.startsWith(`${rule} `)).map((f) => f.status));
    assert.ok(statuses.has('unsolved'), `${rule} has no unsolved fixture`);
    assert.ok(statuses.has('invalid'), `${rule} has no invalid fixture`);
  }
  assert.ok(FIXTURES.some((f) => f.status === 'solved'));
});

test('each of the pearl shapes that cannot be repaired is reported as its own kind', () => {
  const kinds = (puzzle, state) => check(puzzle, state).violations.filter((v) => v.fatal).map((v) => v.kind);
  assert.deepEqual(kinds(puzzleOf(3, 3, [[0, 0, 'w']]), path([1, 0], [0, 0], [0, 1])), ['white-turn']);
  assert.deepEqual(kinds(puzzleOf(5, 1, [[2, 0, 'w']]), path([0, 0], [4, 0])), ['white-no-turn']);
  assert.deepEqual(kinds(puzzleOf(3, 1, [[1, 0, 'b']]), path([0, 0], [2, 0])), ['black-straight']);
  assert.deepEqual(kinds(puzzleOf(2, 2, [[0, 0, 'b']]), path([0, 0], [1, 0], [1, 1])), ['black-arm']);
});

test('violations name the nodes and segments to highlight', () => {
  const branch = check(puzzleOf(3, 3, [[2, 2, 'b']]), [...rectangle(0, 0, 3, 3), ...path([1, 0], [1, 1])]).violations.find((v) => v.kind === 'branch' && v.nodes[0] === '1,0');
  assert.equal(branch.segments.length, 3);
  const missed = check(puzzleOf(5, 3, [[4, 1, 'w']]), rectangle(0, 0, 3, 3)).violations;
  assert.deepEqual(missed.map((v) => [v.rule, v.kind, v.nodes]), [['M-R2', 'loop-misses', ['4,1']]]);
});

test('check never throws on a malformed state or puzzle', () => {
  const puzzle = puzzleOf(3, 3, [[0, 0, 'b']]);
  for (const state of [null, undefined, 5, 'x', {}, [null], [{}], [{ a: 1, b: 2 }], [{ a: '0,0', b: '0,0' }], [{ a: '0,0', b: '9,9' }]]) {
    const result = check(puzzle, state);
    assert.ok(['unsolved', 'invalid'].includes(result.status), JSON.stringify(state));
  }
  assert.equal(check(null, []).status, 'invalid');
  assert.equal(check({ version: 2 }, []).status, 'invalid');
});

// Each mutant is one faulty rule function injected into check(). Every one must
// make at least one fixture disagree, and the real rules must make none.
test('real pearl rules agree with every fixture', () => {
  assert.deepEqual(failingFixtures(RULES), []);
});

const EXPECTED_CATCH = {
  'M-R1': 'M-R1 invalid: two loops',
  'M-R2': 'M-R2 invalid: closed loop misses a pearl',
  'M-R3': 'M-R3 invalid: straight on both sides of a white pearl',
  'M-R4': 'M-R4 invalid: an arm turns at the next node',
};

for (const [rule, mutantRules] of Object.entries(RULE_MUTANTS)) {
  test(`mutant ${rule} is caught by a fixture`, () => {
    const failing = failingFixtures(mutantRules);
    assert.ok(failing.includes(EXPECTED_CATCH[rule]), `mutant ${rule} was not caught by "${EXPECTED_CATCH[rule]}"; failing: ${failing.join(' | ')}`);
  });
}
