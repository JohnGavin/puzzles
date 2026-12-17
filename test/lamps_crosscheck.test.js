import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { solve } from '../src/core/lamps/solver.js';
import { check } from '../src/core/lamps/rules.js';
import { parse } from '../src/core/lamps/format.js';
import { reasoningTier } from '../src/core/lamps/difficulty.js';
import { randomLampsInstance, randomLampsInstanceText } from '../tools/random_instance.mjs';
import { bruteForce } from './helpers/lamps_bruteforce.js';
import { MUTANT, puzzleOf } from './helpers/lamps_fixtures.js';

const SEEDS = Array.from({ length: 600 }, (_, i) => i + 1);
const key = (lamps) => [...lamps].sort().join(' ');

// Compare a solver against brute force on a list of puzzles.
function agreement(solveFn, puzzles) {
  const mismatches = [];
  const outcomes = new Set();
  for (const puzzle of puzzles) {
    const s = solveFn(puzzle);
    const b = bruteForce(puzzle);
    outcomes.add(s.count);
    const at = { puzzle: `${puzzle.width}x${puzzle.height} ${puzzle.walls.map((w) => `${w.cell}=${w.n ?? '-'}`).join(' ')}` };
    if (s.status !== 'decided' || s.count !== b.count) {
      mismatches.push({ ...at, solver: s.count, brute: b.count });
    } else if (b.count === 1) {
      // The two answers must be the same lamps, and they must pass check().
      if (key(s.solution) !== key(b.solutions[0])) mismatches.push({ ...at, solver: 'different solution', brute: b.count });
      else if (check(puzzle, s.solution).status !== 'solved') mismatches.push({ ...at, solver: 'check() disagrees', brute: b.count });
    }
  }
  return { mismatches, outcomes };
}

const seeded = (make) => SEEDS.map(make);
const realSolve = (p) => solve(p);
const firstOnlySolve = (p) => solve(p, { _solutionLimit: 1 });
// A broken generator: no walls at all, so there is never a number to decide.
const degenerate = (seed) => ({ ...randomLampsInstance(seed), walls: [] });
const makeInstance = MUTANT === 'generator-degenerate' ? degenerate : randomLampsInstance;
const solverUnderTest = MUTANT === 'solver-first' ? firstOnlySolve : realSolve;

// Every 2x2 board: each cell white, a plain wall, or a wall numbered 0 to 4.
function everyTwoByTwo() {
  const out = [];
  for (let code = 0; code < 7 ** 4; code++) {
    const walls = [];
    let rest = code;
    for (let i = 0; i < 4; i++) {
      const kind = rest % 7;
      if (kind === 1) walls.push([i % 2, Math.floor(i / 2)]);
      else if (kind > 1) walls.push([i % 2, Math.floor(i / 2), kind - 2]);
      rest = Math.floor(rest / 7);
    }
    if (walls.length < 4) out.push(puzzleOf(2, 2, walls));
  }
  return out;
}

test('lamps solver and brute force agree on 600 seeded random instances, and all three outcomes occur', () => {
  const { mismatches, outcomes } = agreement(solverUnderTest, seeded(makeInstance));
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const wanted of [0, 1, 'many']) {
    assert.ok(outcomes.has(wanted), `no instance had count ${wanted}; saw ${[...outcomes].join(', ')}`);
  }
});

test('lamps solver and brute force agree on every 2x2 board', () => {
  const puzzles = everyTwoByTwo();
  assert.equal(puzzles.length, 7 ** 4 - 6 ** 4);
  const { mismatches, outcomes } = agreement(solverUnderTest, puzzles);
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const wanted of [0, 1, 'many']) assert.ok(outcomes.has(wanted), `no board had count ${wanted}`);
});

test('mutant lamps solver that stops at the first solution is caught by the agreement test', () => {
  const { mismatches } = agreement(firstOnlySolve, seeded(randomLampsInstance));
  assert.ok(mismatches.length > 0, 'mutant survived');
  assert.ok(mismatches.every((m) => m.solver === 1 && m.brute === 'many'), JSON.stringify(mismatches.slice(0, 3)));
});

test('a degenerate lamps generator (no walls) is caught by the outcome check', () => {
  const { outcomes } = agreement(realSolve, seeded(degenerate));
  assert.ok(!(outcomes.has(1) && outcomes.has('many') && outcomes.has(0)), 'the degenerate instances reached every outcome');
});

// A grading tier is a claim about the number of solutions: 1 to 3 means the
// deductions solve it (exactly one), null means they refute it (none). Tier 4
// claims nothing. Returns the boards where brute force disagrees.
function tierMismatches(grade, puzzles) {
  const out = [];
  const seen = new Set();
  for (const puzzle of puzzles) {
    const tier = grade(puzzle);
    const { count } = bruteForce(puzzle);
    seen.add(tier);
    if (tier === null ? count !== 0 : tier < 4 && count !== 1) out.push({ tier, count, walls: puzzle.walls });
  }
  return { mismatches: out, seen };
}
const gradeUnderTest = MUTANT === 'grader-stuck-is-hard' ? (p) => Math.min(reasoningTier(p) ?? 4, 3) : reasoningTier;

test('lamps difficulty tiers agree with brute force on small boards', () => {
  const { mismatches, seen } = tierMismatches(gradeUnderTest, [...seeded(randomLampsInstance), ...everyTwoByTwo()]);
  assert.deepEqual(mismatches.slice(0, 5), []);
  for (const tier of [null, 1, 2, 3, 4]) assert.ok(seen.has(tier), `no board of tier ${tier}`);
});

test('mutant grader that calls a stuck board hard is caught by brute force', () => {
  const stuckIsHard = (p) => Math.min(reasoningTier(p) ?? 4, 3);
  assert.ok(tierMismatches(stuckIsHard, seeded(randomLampsInstance)).mismatches.length > 0, 'mutant survived');
});

test('lamps instances: same seed gives byte-identical output, and it is valid', () => {
  for (const seed of [0, 1, 7, 12345, 4294967295]) {
    const a = randomLampsInstanceText(seed);
    assert.equal(a, randomLampsInstanceText(seed));
    const { puzzle, problems } = parse(a);
    assert.deepEqual(problems, []);
    assert.equal(puzzle.seed, seed);
    assert.ok(puzzle.width <= 4 && puzzle.height <= 4, 'brute force stops at 4x4 cells');
  }
  assert.notEqual(randomLampsInstanceText(1), randomLampsInstanceText(2));
});

test('the command line prints the same bytes as the lamps function', () => {
  const script = fileURLToPath(new URL('../tools/random_instance.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [script, '77', 'lamps'], { encoding: 'utf8' });
  assert.equal(out, randomLampsInstanceText(77));
});

test('lamps seed 4 output is pinned (a change here means the generator changed)', () => {
  assert.deepEqual(randomLampsInstance(4), {
    version: 1,
    genre: 'lamps',
    width: 4,
    height: 2,
    walls: [{ cell: '0,0' }, { cell: '3,0' }],
    seed: 4,
    generator_version: 'random-lamps-1',
  });
});
