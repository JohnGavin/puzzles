import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { solve } from '../src/core/bridges/solver.js';
import { eligiblePairs } from '../src/core/bridges/rules.js';
import { parse } from '../src/core/format.js';
import { randomInstance, randomInstanceText } from '../tools/random_instance.mjs';
import { bruteForce, naivePairs, solutionKey } from './helpers/bridges_bruteforce.js';
import { MUTANT } from './helpers/bridges_fixtures.js';

const SEEDS = Array.from({ length: 600 }, (_, i) => i + 1);

// Compare a solver against brute force on seeded instances.
function agreement(solveFn, makeInstance) {
  const mismatches = [];
  const outcomes = new Set();
  for (const seed of SEEDS) {
    const puzzle = makeInstance(seed);
    const s = solveFn(puzzle);
    const b = bruteForce(puzzle);
    outcomes.add(s.count);
    if (s.status !== 'decided' || s.count !== b.count) {
      mismatches.push({ seed, solver: s.count, brute: b.count });
    } else if (b.count === 1 && solutionKey(s.solution) !== solutionKey(b.solutions[0])) {
      mismatches.push({ seed, solver: 'different solution', brute: b.count });
    }
  }
  return { mismatches, outcomes };
}

const realSolve = (p) => solve(p);
const firstOnlySolve = (p) => solve(p, { _solutionLimit: 1 });
// A broken generator: every island wants 8, so nothing is ever solvable.
const degenerate = (seed) => {
  const p = randomInstance(seed);
  return { ...p, islands: p.islands.map((i) => ({ ...i, n: 8 })) };
};
const makeInstance = MUTANT === 'generator-degenerate' ? degenerate : randomInstance;
const solverUnderTest = MUTANT === 'solver-first' ? firstOnlySolve : realSolve;

test('solver and brute force agree on 600 seeded random instances, and all three outcomes occur', () => {
  const { mismatches, outcomes } = agreement(solverUnderTest, makeInstance);
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const wanted of [0, 1, 'many']) {
    assert.ok(outcomes.has(wanted), `no instance had count ${wanted}; saw ${[...outcomes].join(', ')}`);
  }
});

test('mutant solver that stops at the first solution is caught by the agreement test', () => {
  const { mismatches } = agreement(firstOnlySolve, randomInstance);
  assert.ok(mismatches.length > 0, 'mutant survived');
  assert.ok(mismatches.every((m) => m.solver === 1 && m.brute === 'many'), JSON.stringify(mismatches.slice(0, 3)));
});

test('a degenerate generator (every island wants 8) is caught by the outcome check', () => {
  const { outcomes } = agreement(realSolve, degenerate);
  assert.ok(!(outcomes.has(0) && outcomes.has(1) && outcomes.has('many')), 'degenerate generator should miss an outcome');
});

test('instances stay small enough for brute force (at most 12 pairs) and agree on pair geometry', () => {
  for (const seed of SEEDS) {
    const p = randomInstance(seed);
    assert.ok(eligiblePairs(p).length <= 12);
    assert.deepEqual(naivePairs(p).map((x) => `${x.a}:${x.b}`).sort(), eligiblePairs(p).map((x) => `${x.a}:${x.b}`).sort());
  }
});

test('same seed gives byte-identical output; different seeds differ; output is valid', () => {
  for (const seed of [0, 1, 7, 12345, 4294967295]) {
    const a = randomInstanceText(seed);
    assert.equal(a, randomInstanceText(seed));
    const { puzzle, problems } = parse(a);
    assert.deepEqual(problems, []);
    assert.equal(puzzle.seed, seed);
  }
  assert.notEqual(randomInstanceText(1), randomInstanceText(2));
});

test('the command line prints the same bytes as the function', () => {
  const script = fileURLToPath(new URL('../tools/random_instance.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [script, '77'], { encoding: 'utf8' });
  assert.equal(out, randomInstanceText(77));
});

test('seed 1 output is pinned (a change here means the generator changed)', () => {
  assert.deepEqual(randomInstance(1), {
    version: 1,
    genre: 'bridges',
    width: 3,
    height: 4,
    islands: [
      { x: 0, y: 0, n: 3 },
      { x: 1, y: 0, n: 2 },
      { x: 1, y: 1, n: 3 },
      { x: 2, y: 1, n: 4 },
      { x: 2, y: 2, n: 2 },
      { x: 0, y: 3, n: 2 },
    ],
    seed: 1,
    generator_version: 'random-instance-1',
  });
});
