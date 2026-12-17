// TESTS ONLY. Lamps fixtures and injected faulty rule functions ("mutants").
//
// Set PUZZLES_MUTANT to one of L-R1, L-R2, L-R2-short, L-R3, L-R3-stuck,
// solver-first, generator-degenerate or grader-stuck-is-hard to run the main tests against that
// mutant: they must then FAIL (this is how the red evidence is recorded). With
// it unset, every test runs the real code.

import { RULES } from '../../src/core/lamps/rules.js';

// walls: [x, y] for a plain wall, [x, y, n] for a numbered one
export function puzzleOf(width, height, walls, seed = 1) {
  return {
    version: 1,
    genre: 'lamps',
    width,
    height,
    walls: walls.map(([x, y, n]) => (n === undefined ? { cell: `${x},${y}` } : { cell: `${x},${y}`, n })),
    seed,
    generator_version: 'fixture-1',
  };
}

// 3x3 with a wall numbered 0 in the middle: lamps in two opposite corners.
const RING = puzzleOf(3, 3, [[1, 1, 0]]);
const CORNERS = ['0,0', '2,2'];
const PAIR = puzzleOf(3, 1, [[1, 0, 2]]);

// rules: the distinct rule ids that appear among the violations (sorted).
export const FIXTURES = [
  // solved
  { name: 'solved: two corners light the ring', puzzle: RING, state: CORNERS, status: 'solved', rules: [] },
  { name: 'solved: a number 2 between two lamps', puzzle: PAIR, state: ['0,0', '2,0'], status: 'solved', rules: [] },
  { name: 'solved: a repeated lamp counts once', puzzle: PAIR, state: ['0,0', '2,0', '0,0'], status: 'solved', rules: [] },
  { name: 'solved: a wall with no number takes any count', puzzle: puzzleOf(3, 1, [[1, 0]]), state: ['0,0', '2,0'], status: 'solved', rules: [] },

  // L-R1: no lamp lights another
  { name: 'L-R1 invalid: two lamps in one row', puzzle: puzzleOf(3, 1, []), state: ['0,0', '2,0'], status: 'invalid', rules: ['L-R1'] },
  { name: 'L-R1 invalid: a lamp on a wall', puzzle: puzzleOf(3, 1, [[1, 0]]), state: ['1,0'], status: 'invalid', rules: ['L-R1', 'L-R3'] },
  { name: 'L-R1 unsolved: two lamps that do not see each other', puzzle: puzzleOf(3, 3, [[1, 0]]), state: ['0,0', '2,0'], status: 'unsolved', rules: ['L-R3'] },

  // L-R2: every number met
  { name: 'L-R2 invalid: a number exceeded', puzzle: puzzleOf(3, 1, [[1, 0, 1]]), state: ['0,0', '2,0'], status: 'invalid', rules: ['L-R2'] },
  { name: 'L-R2 invalid: a number short with every cell lit', puzzle: puzzleOf(3, 3, [[1, 1, 1]]), state: CORNERS, status: 'invalid', rules: ['L-R2'] },
  { name: 'L-R2 invalid: a number that the free sides cannot reach', puzzle: puzzleOf(3, 3, [[1, 1, 4]]), state: ['0,0'], status: 'invalid', rules: ['L-R2', 'L-R3'] },
  { name: 'L-R2 unsolved: a number not yet met', puzzle: PAIR, state: ['0,0'], status: 'unsolved', rules: ['L-R2', 'L-R3'] },

  // L-R3: every white cell lit
  { name: 'L-R3 invalid: a number 0 leaves a cell nothing can light', puzzle: puzzleOf(2, 1, [[1, 0, 0]]), state: [], status: 'invalid', rules: ['L-R3'] },
  { name: 'L-R3 invalid: a met number leaves a cell nothing can light', puzzle: puzzleOf(2, 2, [[1, 0, 1]]), state: ['0,0'], status: 'invalid', rules: ['L-R3'] },
  { name: 'L-R3 unsolved: nothing placed', puzzle: puzzleOf(3, 3, []), state: [], status: 'unsolved', rules: ['L-R3'] },
  { name: 'L-R3 unsolved: one dark corner', puzzle: RING, state: ['0,0'], status: 'unsolved', rules: ['L-R3'] },
];

const without = (id, ...kinds) => ({ ...RULES, [id]: (ctx) => RULES[id](ctx).filter((v) => !kinds.includes(v.kind)) });
const neverFatal = (id, kind) => ({ ...RULES, [id]: (ctx) => RULES[id](ctx).map((v) => (v.kind === kind ? { ...v, fatal: false } : v)) });

// Faulty rule tables: each replaces one rule function with a plausible bug,
// injected through check(puzzle, state, rules).
export const RULE_MUTANTS = {
  // lets lamps light each other
  'L-R1': without('L-R1', 'clash'),
  // accepts more lamps than a number says
  'L-R2': without('L-R2', 'clue-exceeded'),
  // a short number is never final
  'L-R2-short': neverFatal('L-R2', 'clue-short'),
  // accepts dark cells
  'L-R3': without('L-R3', 'dark', 'unlightable'),
  // a cell nothing can light is never final
  'L-R3-stuck': neverFatal('L-R3', 'unlightable'),
};

export const MUTANT = process.env.PUZZLES_MUTANT || '';
export const rulesUnderTest = RULE_MUTANTS[MUTANT] || RULES;
