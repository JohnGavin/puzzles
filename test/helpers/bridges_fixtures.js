// TESTS ONLY. Shared fixtures and injected faulty rule functions ("mutants").
//
// Set PUZZLES_MUTANT to one of H-R1 .. H-R5, solver-first or generator-degenerate
// to run the main tests against that mutant: they must then FAIL (this is how
// the red evidence is recorded). With it unset, every test runs the real code.

import { RULES } from '../../src/core/bridges/rules.js';

export function P(width, height, islands, seed = 1) {
  return {
    version: 1,
    genre: 'bridges',
    width,
    height,
    islands: islands.map(([x, y, n]) => ({ x, y, n })),
    seed,
    generator_version: 'fixture-1',
  };
}
const B = (a, b, count) => ({ a, b, count });

// Two islands in a row (indices 0 and 1).
const PAIR2 = P(3, 1, [[0, 0, 2], [2, 0, 2]]);
const PAIR1 = P(3, 1, [[0, 0, 1], [2, 0, 1]]);
const PAIR3 = P(3, 1, [[0, 0, 3], [2, 0, 3]]);
// Three in a row: 0 - 1 - 2.
const LINE3 = P(5, 1, [[0, 0, 1], [2, 0, 2], [4, 0, 1]]);
// Corners of a square: 0 1 / 2 3. Solved by the cycle 0-1, 1-3, 3-2, 2-0.
const SQUARE = P(3, 3, [[0, 0, 2], [2, 0, 2], [0, 2, 2], [2, 2, 2]]);
const SQUARE_ALL1 = P(3, 3, [[0, 0, 1], [2, 0, 1], [0, 2, 1], [2, 2, 1]]);
const DIAG = P(3, 3, [[0, 0, 1], [2, 2, 1]]);
// Left, right, top, bottom around an empty centre: L-R and T-B would cross.
const CROSS = P(5, 5, [[0, 2, 2], [4, 2, 2], [2, 0, 2], [2, 4, 2]]);
// Same four around a centre island (index 4): the star is the solution.
const STAR = P(5, 5, [[0, 2, 1], [4, 2, 1], [2, 0, 1], [2, 4, 1], [2, 2, 4]]);

// rules: the distinct rule ids that appear among the violations (sorted).
export const FIXTURES = [
  // solved (several shapes)
  { name: 'solved: one double bridge', puzzle: PAIR2, state: [B(0, 1, 2)], status: 'solved', rules: [] },
  { name: 'solved: line of three', puzzle: LINE3, state: [B(0, 1, 1), B(1, 2, 1)], status: 'solved', rules: [] },
  { name: 'solved: square cycle', puzzle: SQUARE, state: [B(0, 1, 1), B(1, 3, 1), B(3, 2, 1), B(2, 0, 1)], status: 'solved', rules: [] },
  { name: 'solved: star with an island in the middle', puzzle: STAR, state: [B(0, 4, 1), B(1, 4, 1), B(2, 4, 1), B(3, 4, 1)], status: 'solved', rules: [] },
  { name: 'solved: a zero-count entry is ignored', puzzle: PAIR2, state: [B(0, 1, 2), B(1, 0, 0)], status: 'solved', rules: [] },

  // H-R1: adjacency, no island between
  { name: 'H-R1 invalid: diagonal bridge', puzzle: DIAG, state: [B(0, 1, 1)], status: 'invalid', rules: ['H-R1'] },
  { name: 'H-R1 invalid: bridge skips an island', puzzle: LINE3, state: [B(0, 2, 1)], status: 'invalid', rules: ['H-R1', 'H-R3', 'H-R4', 'H-R5'] },
  { name: 'H-R1 invalid: endpoint is not an island', puzzle: PAIR2, state: [B(0, 9, 1)], status: 'invalid', rules: ['H-R1', 'H-R4', 'H-R5'] },
  { name: 'H-R1 unsolved: only legal bridges so far', puzzle: LINE3, state: [B(0, 1, 1)], status: 'unsolved', rules: ['H-R4', 'H-R5'] },

  // H-R2: at most 2 per pair
  { name: 'H-R2 invalid: three bridges on one pair', puzzle: PAIR3, state: [B(0, 1, 3)], status: 'invalid', rules: ['H-R2'] },
  { name: 'H-R2 invalid: two entries add up to three', puzzle: PAIR3, state: [B(0, 1, 2), B(0, 1, 1)], status: 'invalid', rules: ['H-R2'] },
  { name: 'H-R2 unsolved: two bridges are legal but not enough', puzzle: PAIR3, state: [B(0, 1, 2)], status: 'unsolved', rules: ['H-R4'] },

  // H-R3: no crossings, nothing over an island
  { name: 'H-R3 invalid: two bridges cross', puzzle: CROSS, state: [B(0, 1, 1), B(2, 3, 1)], status: 'invalid', rules: ['H-R3', 'H-R4', 'H-R5'] },
  { name: 'H-R3 invalid: bridge passes over an island', puzzle: STAR, state: [B(0, 1, 1)], status: 'invalid', rules: ['H-R1', 'H-R3', 'H-R4', 'H-R5'] },
  { name: 'H-R3 unsolved: one of two crossing bridges alone', puzzle: CROSS, state: [B(0, 1, 1)], status: 'unsolved', rules: ['H-R4', 'H-R5'] },

  // H-R4: counts
  { name: 'H-R4 unsolved: island under its number', puzzle: PAIR2, state: [B(0, 1, 1)], status: 'unsolved', rules: ['H-R4'] },
  { name: 'H-R4 unsolved: no bridges at all', puzzle: PAIR2, state: [], status: 'unsolved', rules: ['H-R4', 'H-R5'] },
  { name: 'H-R4 invalid: island over its number', puzzle: PAIR1, state: [B(0, 1, 2)], status: 'invalid', rules: ['H-R4'] },

  // H-R5: one connected group
  { name: 'H-R5 unsolved: a group can still join the rest', puzzle: LINE3, state: [B(0, 1, 1)], status: 'unsolved', rules: ['H-R4', 'H-R5'] },
  { name: 'H-R5 unsolved: path around a square, still connected', puzzle: SQUARE, state: [B(0, 1, 1), B(1, 3, 1), B(3, 2, 1)], status: 'unsolved', rules: ['H-R4'] },
  { name: 'H-R5 invalid: two full groups', puzzle: SQUARE_ALL1, state: [B(0, 1, 1), B(2, 3, 1)], status: 'invalid', rules: ['H-R5'] },
  { name: 'H-R5 invalid: one full group, others not yet built', puzzle: SQUARE_ALL1, state: [B(0, 1, 1)], status: 'invalid', rules: ['H-R4', 'H-R5'] },
];

// Faulty rule tables: each replaces one rule function with a plausible bug.
// The 'mutants' are injected through check(puzzle, state, rules).
export const RULE_MUTANTS = {
  // ignores that an island may sit between the two ends
  'H-R1': { ...RULES, 'H-R1': (ctx) => RULES['H-R1'](ctx).filter((v) => v.kind !== 'island-between') },
  // allows 3 bridges on a pair
  'H-R2': {
    ...RULES,
    'H-R2': (ctx) =>
      ctx.bridges
        .filter((br) => br.count > 3)
        .map((br) => ({ rule: 'H-R2', kind: 'too-many', fatal: true, islands: [br.a, br.b], bridges: [{ a: br.a, b: br.b }], message: 'mutant' })),
  },
  // ignores crossing
  'H-R3': { ...RULES, 'H-R3': (ctx) => RULES['H-R3'](ctx).filter((v) => v.kind !== 'crossing') },
  // ignores the island numbers
  'H-R4': { ...RULES, 'H-R4': () => [] },
  // ignores connectivity
  'H-R5': { ...RULES, 'H-R5': () => [] },
};

export const MUTANT = process.env.PUZZLES_MUTANT || '';
export const rulesUnderTest = RULE_MUTANTS[MUTANT] || RULES;
