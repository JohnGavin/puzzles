// TESTS ONLY. Fences fixtures and injected faulty rule functions ("mutants").
//
// Set PUZZLES_MUTANT to one of F-R1, F-R1-branch, F-R2, F-R2-short, solver-first
// or generator-degenerate to run the main tests against that mutant: they must
// then FAIL (this is how the red evidence is recorded). With it unset, every
// test runs the real code.

import { RULES } from '../../src/core/fences/rules.js';
import { path, rectangle } from './pearls_fixtures.js';

export { path, rectangle };

// clues: [x, y, n]
export function puzzleOf(width, height, clues, seed = 1) {
  return {
    version: 1,
    genre: 'fences',
    width,
    height,
    clues: clues.map(([x, y, n]) => ({ cell: `${x},${y}`, n })),
    seed,
    generator_version: 'fixture-1',
  };
}

// The outline of cells x..x+w-1, y..y+h-1 (rectangle() counts dots, not cells).
export const outline = (x, y, w, h) => rectangle(x, y, w + 1, h + 1);

// A loop round the two cells (0,0) and (1,0): clues 3 3 on top, 1 1 below.
const TWO_CELLS = [[0, 0, 3], [1, 0, 3], [0, 1, 1], [1, 1, 1]];
const RING = outline(0, 0, 2, 1);

// rules: the distinct rule ids that appear among the violations (sorted).
export const FIXTURES = [
  // solved
  { name: 'solved: a loop round two cells', puzzle: puzzleOf(3, 3, TWO_CELLS), state: RING, status: 'solved', rules: [] },
  { name: 'solved: a clue 0 and a larger loop', puzzle: puzzleOf(4, 4, [[0, 0, 2], [1, 1, 0], [3, 3, 0]]), state: outline(0, 0, 3, 3), status: 'solved', rules: [] },
  { name: 'solved: a repeated segment counts once', puzzle: puzzleOf(3, 3, TWO_CELLS), state: [...RING, { a: '1,0', b: '0,0' }], status: 'solved', rules: [] },

  // F-R1: one closed loop
  { name: 'F-R1 invalid: branch', puzzle: puzzleOf(3, 3, [[2, 2, 0]]), state: [...RING, ...path([1, 0], [1, 1])], status: 'invalid', rules: ['F-R1'] },
  { name: 'F-R1 invalid: two lines cross', puzzle: puzzleOf(3, 3, [[2, 2, 0]]), state: [...path([0, 1], [3, 1]), ...path([1, 0], [1, 3])], status: 'invalid', rules: ['F-R1'] },
  { name: 'F-R1 invalid: two loops', puzzle: puzzleOf(5, 2, [[2, 0, 2]]), state: [...outline(0, 0, 2, 1), ...outline(3, 0, 2, 1)], status: 'invalid', rules: ['F-R1'] },
  { name: 'F-R1 invalid: a loop and a stray line', puzzle: puzzleOf(4, 2, [[3, 1, 0]]), state: [...RING, ...path([4, 0], [4, 1])], status: 'invalid', rules: ['F-R1'] },
  { name: 'F-R1 invalid: segment between dots that are not neighbours', puzzle: puzzleOf(3, 3, [[0, 0, 0]]), state: [{ a: '0,0', b: '2,0' }], status: 'invalid', rules: ['F-R1'] },
  { name: 'F-R1 unsolved: one segment missing', puzzle: puzzleOf(3, 3, TWO_CELLS), state: RING.slice(0, -1), status: 'unsolved', rules: ['F-R1', 'F-R2'] },
  { name: 'F-R1 unsolved: two pieces that can still join', puzzle: puzzleOf(3, 3, [[2, 2, 0]]), state: [...path([0, 2], [0, 0], [1, 0]), ...path([2, 1], [2, 2])], status: 'unsolved', rules: ['F-R1'] },
  { name: 'F-R1 unsolved: nothing drawn, no clue needs a line', puzzle: puzzleOf(3, 3, [[0, 0, 0]]), state: [], status: 'unsolved', rules: ['F-R1'] },

  // F-R2: every clue met
  { name: 'F-R2 invalid: a clue exceeded on an open line', puzzle: puzzleOf(3, 3, [[0, 0, 1]]), state: path([0, 0], [1, 0], [1, 1], [0, 1]), status: 'invalid', rules: ['F-R1', 'F-R2'] },
  { name: 'F-R2 invalid: a clue exceeded in a closed loop', puzzle: puzzleOf(3, 3, [[0, 0, 2], [0, 1, 1]]), state: RING, status: 'invalid', rules: ['F-R2'] },
  { name: 'F-R2 invalid: a clue short in a closed loop', puzzle: puzzleOf(3, 3, [[0, 0, 3], [0, 1, 2]]), state: RING, status: 'invalid', rules: ['F-R2'] },
  { name: 'F-R2 invalid: a clue 0 with a side drawn', puzzle: puzzleOf(3, 3, [[0, 0, 0]]), state: path([0, 0], [1, 0]), status: 'invalid', rules: ['F-R1', 'F-R2'] },
  { name: 'F-R2 unsolved: a clue short on an open line', puzzle: puzzleOf(3, 3, [[0, 0, 3]]), state: path([0, 0], [1, 0]), status: 'unsolved', rules: ['F-R1', 'F-R2'] },
  { name: 'F-R2 unsolved: nothing drawn, a clue wants lines', puzzle: puzzleOf(3, 3, [[0, 0, 2]]), state: [], status: 'unsolved', rules: ['F-R1', 'F-R2'] },
];

const without = (id, kind) => ({ ...RULES, [id]: (ctx) => RULES[id](ctx).filter((v) => v.kind !== kind) });

// Faulty rule tables: each replaces one rule function with a plausible bug,
// injected through check(puzzle, state, rules).
export const RULE_MUTANTS = {
  // accepts two loops
  'F-R1': without('F-R1', 'extra-line'),
  // lets a dot take a third edge
  'F-R1-branch': without('F-R1', 'branch'),
  // accepts a clue that has more sides than it says
  'F-R2': without('F-R2', 'clue-exceeded'),
  // a short clue is never final, even when the loop is closed
  'F-R2-short': {
    ...RULES,
    'F-R2': (ctx) => RULES['F-R2'](ctx).map((v) => (v.kind === 'clue-short' ? { ...v, fatal: false } : v)),
  },
};

export const MUTANT = process.env.PUZZLES_MUTANT || '';
export const rulesUnderTest = RULE_MUTANTS[MUTANT] || RULES;
