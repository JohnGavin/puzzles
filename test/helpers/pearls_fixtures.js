// TESTS ONLY. Pearls fixtures and injected faulty rule functions ("mutants").
//
// Set PUZZLES_MUTANT to one of M-R1 .. M-R4, solver-first or generator-degenerate
// to run the main tests against that mutant: they must then FAIL (this is how
// the red evidence is recorded). With it unset, every test runs the real code.

import { RULES } from '../../src/core/pearls/rules.js';

// pearls: [x, y, 'w' | 'b']
export function puzzleOf(w, h, pearls, seed = 1) {
  return {
    version: 1,
    genre: 'pearls',
    topology: { kind: 'square', w, h },
    pearls: pearls.map(([x, y, c]) => ({ node: `${x},${y}`, colour: c === 'w' ? 'white' : 'black' })),
    seed,
    generator_version: 'fixture-1',
  };
}

// Segments along a path through [x, y] corners; each leg is a straight run.
export function path(...corners) {
  const out = [];
  for (let i = 1; i < corners.length; i++) {
    let [x, y] = corners[i - 1];
    const [tx, ty] = corners[i];
    while (x !== tx || y !== ty) {
      const nx = x + Math.sign(tx - x);
      const ny = y + Math.sign(ty - y);
      out.push({ a: `${x},${y}`, b: `${nx},${ny}` });
      [x, y] = [nx, ny];
    }
  }
  return out;
}

export const rectangle = (x, y, w, h) =>
  path([x, y], [x + w - 1, y], [x + w - 1, y + h - 1], [x, y + h - 1], [x, y]);

const RING3 = rectangle(0, 0, 3, 3);
const RING5 = rectangle(0, 0, 5, 5);

// rules: the distinct rule ids that appear among the violations (sorted).
export const FIXTURES = [
  // solved
  { name: 'solved: small ring, black corner and white side', puzzle: puzzleOf(3, 3, [[0, 0, 'b'], [1, 0, 'w']]), state: RING3, status: 'solved', rules: [] },
  { name: 'solved: large ring with a white next to a corner', puzzle: puzzleOf(5, 5, [[4, 4, 'b'], [1, 0, 'w'], [4, 3, 'w']]), state: RING5, status: 'solved', rules: [] },
  { name: 'solved: a repeated segment counts once', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: [...RING3, { a: '1,0', b: '0,0' }], status: 'solved', rules: [] },

  // M-R1: one closed loop
  { name: 'M-R1 invalid: branch', puzzle: puzzleOf(3, 3, [[2, 2, 'b']]), state: [...RING3, ...path([1, 0], [1, 1])], status: 'invalid', rules: ['M-R1'] },
  { name: 'M-R1 invalid: two lines cross', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: [...path([0, 1], [2, 1]), ...path([1, 0], [1, 2])], status: 'invalid', rules: ['M-R1', 'M-R2'] },
  { name: 'M-R1 invalid: two loops', puzzle: puzzleOf(7, 3, [[0, 0, 'b'], [5, 0, 'w']]), state: [...RING3, ...rectangle(4, 0, 3, 3)], status: 'invalid', rules: ['M-R1'] },
  { name: 'M-R1 invalid: a loop and a stray line', puzzle: puzzleOf(5, 3, [[0, 0, 'b']]), state: [...RING3, ...path([4, 0], [4, 1])], status: 'invalid', rules: ['M-R1'] },
  { name: 'M-R1 invalid: segment between nodes that are not neighbours', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: [{ a: '0,0', b: '2,0' }], status: 'invalid', rules: ['M-R1', 'M-R2'] },
  { name: 'M-R1 unsolved: one segment missing', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: RING3.slice(0, -1), status: 'unsolved', rules: ['M-R1'] },
  { name: 'M-R1 unsolved: two pieces that can still join', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: [...path([0, 2], [0, 0], [1, 0]), ...path([2, 1], [2, 2])], status: 'unsolved', rules: ['M-R1'] },

  // M-R2: every pearl on the loop
  { name: 'M-R2 invalid: closed loop misses a pearl', puzzle: puzzleOf(5, 3, [[4, 1, 'w']]), state: RING3, status: 'invalid', rules: ['M-R2'] },
  { name: 'M-R2 unsolved: nothing drawn', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: [], status: 'unsolved', rules: ['M-R1', 'M-R2'] },
  { name: 'M-R2 unsolved: pearl not reached yet', puzzle: puzzleOf(5, 3, [[4, 1, 'w']]), state: path([0, 0], [2, 0]), status: 'unsolved', rules: ['M-R1', 'M-R2'] },

  // M-R3: white
  { name: 'M-R3 invalid: turn on a white pearl', puzzle: puzzleOf(3, 3, [[0, 0, 'w']]), state: RING3, status: 'invalid', rules: ['M-R3'] },
  { name: 'M-R3 invalid: straight on both sides of a white pearl', puzzle: puzzleOf(5, 5, [[2, 0, 'w']]), state: RING5, status: 'invalid', rules: ['M-R3'] },
  { name: 'M-R3 invalid: straight on both sides, loop still open', puzzle: puzzleOf(5, 1, [[2, 0, 'w']]), state: path([0, 0], [4, 0]), status: 'invalid', rules: ['M-R1', 'M-R3'] },
  { name: 'M-R3 unsolved: straight with one side still open', puzzle: puzzleOf(5, 2, [[2, 0, 'w']]), state: path([0, 0], [3, 0]), status: 'unsolved', rules: ['M-R1'] },

  // M-R4: black
  { name: 'M-R4 invalid: straight through a black pearl', puzzle: puzzleOf(3, 3, [[1, 0, 'b']]), state: path([0, 0], [2, 0]), status: 'invalid', rules: ['M-R1', 'M-R4'] },
  { name: 'M-R4 invalid: an arm turns at the next node', puzzle: puzzleOf(3, 2, [[0, 0, 'b']]), state: rectangle(0, 0, 3, 2), status: 'invalid', rules: ['M-R4'] },
  { name: 'M-R4 invalid: one arm drawn and it turns', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: path([0, 0], [1, 0], [1, 1]), status: 'invalid', rules: ['M-R1', 'M-R4'] },
  { name: 'M-R4 unsolved: one straight arm so far', puzzle: puzzleOf(3, 3, [[0, 0, 'b']]), state: path([0, 0], [2, 0]), status: 'unsolved', rules: ['M-R1'] },
];

const without = (id, kind) => ({ ...RULES, [id]: (ctx) => RULES[id](ctx).filter((v) => v.kind !== kind) });

// Faulty rule tables: each replaces one rule function with a plausible bug,
// injected through check(puzzle, state, rules).
export const RULE_MUTANTS = {
  // accepts two loops
  'M-R1': without('M-R1', 'extra-line'),
  // ignores pearls off the loop
  'M-R2': { ...RULES, 'M-R2': () => [] },
  // forgets that the line must turn next to a white pearl
  'M-R3': without('M-R3', 'white-no-turn'),
  // forgets that the arms of a black pearl go straight on
  'M-R4': without('M-R4', 'black-arm'),
};

export const MUTANT = process.env.PUZZLES_MUTANT || '';
export const rulesUnderTest = RULE_MUTANTS[MUTANT] || RULES;
