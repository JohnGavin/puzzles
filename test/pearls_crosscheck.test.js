import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { solve } from '../src/core/pearls/solver.js';
import { parse } from '../src/core/pearls/format.js';
import { squareTopology } from '../src/core/topology.js';
import { randomPearlsInstance, randomPearlsInstanceText } from '../tools/random_instance.mjs';
import { bruteForce, cycles, solutionKey } from './helpers/pearls_bruteforce.js';
import { MUTANT, puzzleOf } from './helpers/pearls_fixtures.js';

const SEEDS = Array.from({ length: 600 }, (_, i) => i + 1);

// Compare a solver against brute force on a list of puzzles.
function agreement(solveFn, puzzles) {
  const mismatches = [];
  const outcomes = new Set();
  for (const puzzle of puzzles) {
    const s = solveFn(puzzle);
    const b = bruteForce(puzzle);
    outcomes.add(s.count);
    const at = { puzzle: puzzle.pearls.map((p) => `${p.node} ${p.colour}`).join('; ') };
    if (s.status !== 'decided' || s.count !== b.count) {
      mismatches.push({ ...at, solver: s.count, brute: b.count });
    } else if (b.count === 1 && solutionKey(s.solution) !== solutionKey(b.solutions[0])) {
      mismatches.push({ ...at, solver: 'different solution', brute: b.count });
    }
  }
  return { mismatches, outcomes };
}

const seeded = (make) => SEEDS.map(make);
const realSolve = (p) => solve(p);
const firstOnlySolve = (p) => solve(p, { _solutionLimit: 1 });
// A broken generator: a white pearl on a corner, so nothing is ever solvable.
const degenerate = (seed) => {
  const p = randomPearlsInstance(seed);
  return { ...p, pearls: [{ node: '0,0', colour: 'white' }] };
};
const makeInstance = MUTANT === 'generator-degenerate' ? degenerate : randomPearlsInstance;
const solverUnderTest = MUTANT === 'solver-first' ? firstOnlySolve : realSolve;

// Every way of placing no, a white or a black pearl on each cell of 3x3.
function everyThreeByThree() {
  const out = [];
  for (let code = 1; code < 3 ** 9; code++) {
    const pearls = [];
    let rest = code;
    for (let i = 0; i < 9; i++) {
      if (rest % 3) pearls.push([i % 3, Math.floor(i / 3), rest % 3 === 1 ? 'w' : 'b']);
      rest = Math.floor(rest / 3);
    }
    out.push(puzzleOf(3, 3, pearls));
  }
  return out;
}

test('the brute force lists as many cycles as are known for square grids', () => {
  // Number of simple cycles of the n x n grid graph (OEIS A140517).
  for (const [n, known] of [[2, 1], [3, 13], [4, 213], [5, 9349]]) {
    assert.equal(cycles(squareTopology(n, n)).length, known, `${n}x${n}`);
  }
});

test('pearls solver and brute force agree on 600 seeded random instances, and all three outcomes occur', () => {
  const { mismatches, outcomes } = agreement(solverUnderTest, seeded(makeInstance));
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const wanted of [0, 1, 'many']) {
    assert.ok(outcomes.has(wanted), `no instance had count ${wanted}; saw ${[...outcomes].join(', ')}`);
  }
});

test('pearls solver and brute force agree on every 3x3 pearl layout', () => {
  const { mismatches } = agreement(solverUnderTest, everyThreeByThree());
  assert.deepEqual(mismatches.slice(0, 5), []);
});

test('mutant pearls solver that stops at the first solution is caught by the agreement test', () => {
  const { mismatches } = agreement(firstOnlySolve, seeded(randomPearlsInstance));
  assert.ok(mismatches.length > 0, 'mutant survived');
  assert.ok(mismatches.every((m) => m.solver === 1 && m.brute === 'many'), JSON.stringify(mismatches.slice(0, 3)));
});

test('a degenerate pearls generator (white pearl in a corner) is caught by the outcome check', () => {
  const { outcomes } = agreement(realSolve, seeded(degenerate));
  assert.deepEqual([...outcomes], [0]);
});

test('pearls instances: same seed gives byte-identical output, and it is valid', () => {
  for (const seed of [0, 1, 7, 12345, 4294967295]) {
    const a = randomPearlsInstanceText(seed);
    assert.equal(a, randomPearlsInstanceText(seed));
    const { puzzle, problems } = parse(a);
    assert.deepEqual(problems, []);
    assert.equal(puzzle.seed, seed);
    assert.ok(puzzle.topology.w <= 5 && puzzle.topology.h <= 5, 'brute force stops at 5x5');
  }
  assert.notEqual(randomPearlsInstanceText(1), randomPearlsInstanceText(2));
});

test('the command line prints the same bytes as the pearls function', () => {
  const script = fileURLToPath(new URL('../tools/random_instance.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [script, '77', 'pearls'], { encoding: 'utf8' });
  assert.equal(out, randomPearlsInstanceText(77));
});

test('pearls seed 1 output is pinned (a change here means the generator changed)', () => {
  assert.deepEqual(randomPearlsInstance(1), {
    version: 1,
    genre: 'pearls',
    topology: { kind: 'square', w: 4, h: 3 },
    pearls: [
      { node: '2,0', colour: 'white' },
      { node: '3,0', colour: 'black' },
      { node: '3,1', colour: 'white' },
      { node: '0,0', colour: 'white' },
    ],
    seed: 1,
    generator_version: 'random-pearls-1',
  });
});
