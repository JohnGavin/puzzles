import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { solve } from '../src/core/fences/solver.js';
import { check } from '../src/core/fences/rules.js';
import { parse } from '../src/core/fences/format.js';
import { squareTopology } from '../src/core/topology.js';
import { randomFencesInstance, randomFencesInstanceText } from '../tools/random_instance.mjs';
import { cycles } from './helpers/pearls_bruteforce.js';
import { bruteForce, solutionKey } from './helpers/fences_bruteforce.js';
import { MUTANT, puzzleOf } from './helpers/fences_fixtures.js';

const SEEDS = Array.from({ length: 600 }, (_, i) => i + 1);

// Compare a solver against brute force on a list of puzzles.
function agreement(solveFn, puzzles) {
  const mismatches = [];
  const outcomes = new Set();
  for (const puzzle of puzzles) {
    const s = solveFn(puzzle);
    const b = bruteForce(puzzle);
    outcomes.add(s.count);
    const at = { puzzle: `${puzzle.width}x${puzzle.height} ${puzzle.clues.map((c) => `${c.cell}=${c.n}`).join(' ')}` };
    if (s.status !== 'decided' || s.count !== b.count) {
      mismatches.push({ ...at, solver: s.count, brute: b.count });
    } else if (b.count === 1) {
      // The two answers must be the same loop, and the loop must pass check().
      if (solutionKey(s.solution) !== solutionKey(b.solutions[0])) mismatches.push({ ...at, solver: 'different solution', brute: b.count });
      else if (check(puzzle, s.solution).status !== 'solved') mismatches.push({ ...at, solver: 'check() disagrees', brute: b.count });
    }
  }
  return { mismatches, outcomes };
}

const seeded = (make) => SEEDS.map(make);
const realSolve = (p) => solve(p);
const firstOnlySolve = (p) => solve(p, { _solutionLimit: 1 });
// A broken generator: one clue 0 in a corner, so nearly every board has many loops.
const degenerate = (seed) => {
  const p = randomFencesInstance(seed);
  return { ...p, clues: [{ cell: '0,0', n: 3 }, { cell: `${p.width - 1},${p.height - 1}`, n: 3 }] };
};
const makeInstance = MUTANT === 'generator-degenerate' ? degenerate : randomFencesInstance;
const solverUnderTest = MUTANT === 'solver-first' ? firstOnlySolve : realSolve;

// Every way of leaving each cell of 2x2 without a clue, or giving it 0..3.
function everyTwoByTwo() {
  const out = [];
  for (let code = 1; code < 5 ** 4; code++) {
    const clues = [];
    let rest = code;
    for (let i = 0; i < 4; i++) {
      if (rest % 5) clues.push([i % 2, Math.floor(i / 2), (rest % 5) - 1]);
      rest = Math.floor(rest / 5);
    }
    out.push(puzzleOf(2, 2, clues));
  }
  return out;
}

test('the brute force lists as many loops as are known for square grids of dots', () => {
  // Number of simple cycles of the n x n grid graph (OEIS A140517), n = cells + 1.
  for (const [cells, known] of [[1, 1], [2, 13], [3, 213], [4, 9349]]) {
    assert.equal(cycles(squareTopology(cells + 1, cells + 1)).length, known, `${cells}x${cells} cells`);
  }
});

test('fences solver and brute force agree on 600 seeded random instances, and all three outcomes occur', () => {
  const { mismatches, outcomes } = agreement(solverUnderTest, seeded(makeInstance));
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const wanted of [0, 1, 'many']) {
    assert.ok(outcomes.has(wanted), `no instance had count ${wanted}; saw ${[...outcomes].join(', ')}`);
  }
});

test('fences solver and brute force agree on every clue layout of a 2x2 board', () => {
  const puzzles = everyTwoByTwo();
  assert.equal(puzzles.length, 624);
  const { mismatches, outcomes } = agreement(solverUnderTest, puzzles);
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const wanted of [0, 1, 'many']) assert.ok(outcomes.has(wanted), `no layout had count ${wanted}`);
});

test('mutant fences solver that stops at the first solution is caught by the agreement test', () => {
  const { mismatches } = agreement(firstOnlySolve, seeded(randomFencesInstance));
  assert.ok(mismatches.length > 0, 'mutant survived');
  assert.ok(mismatches.every((m) => m.solver === 1 && m.brute === 'many'), JSON.stringify(mismatches.slice(0, 3)));
});

test('a degenerate fences generator (corner clues of 3) is caught by the outcome check', () => {
  const { outcomes } = agreement(realSolve, seeded(degenerate));
  assert.ok(!(outcomes.has(1) && outcomes.has('many') && outcomes.has(0)), 'the degenerate instances reached every outcome');
});

test('fences instances: same seed gives byte-identical output, and it is valid', () => {
  for (const seed of [0, 1, 7, 12345, 4294967295]) {
    const a = randomFencesInstanceText(seed);
    assert.equal(a, randomFencesInstanceText(seed));
    const { puzzle, problems } = parse(a);
    assert.deepEqual(problems, []);
    assert.equal(puzzle.seed, seed);
    assert.ok(puzzle.width <= 4 && puzzle.height <= 4, 'brute force stops at 4x4 cells');
  }
  assert.notEqual(randomFencesInstanceText(1), randomFencesInstanceText(2));
});

test('the command line prints the same bytes as the fences function', () => {
  const script = fileURLToPath(new URL('../tools/random_instance.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [script, '77', 'fences'], { encoding: 'utf8' });
  assert.equal(out, randomFencesInstanceText(77));
});

test('fences seed 4 output is pinned (a change here means the generator changed)', () => {
  assert.deepEqual(randomFencesInstance(4), {
    version: 1,
    genre: 'fences',
    width: 4,
    height: 2,
    clues: [
      { cell: '0,0', n: 0 },
      { cell: '1,0', n: 0 },
      { cell: '2,0', n: 1 },
      { cell: '0,1', n: 0 },
      { cell: '1,1', n: 0 },
      { cell: '2,1', n: 0 },
      { cell: '3,1', n: 1 },
    ],
    seed: 4,
    generator_version: 'random-fences-1',
  });
});
