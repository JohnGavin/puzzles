// TESTS ONLY. Independent cross-check for the Bridges solver.
//
// Enumerates 0/1/2 bridges on every eligible pair (3^pairs states) and asks
// rules.check whether each state is solved. It does NOT import the solver, and
// it works out the eligible pairs with its own naive code instead of reusing
// the solver's geometry. Fine up to about 12 pairs.

import { check } from '../../src/core/bridges/rules.js';

// Naive eligible pairs: aligned islands with no third island strictly between.
export function naivePairs(puzzle) {
  const isl = puzzle.islands;
  const pairs = [];
  for (let a = 0; a < isl.length; a++) {
    for (let b = a + 1; b < isl.length; b++) {
      const p = isl[a];
      const q = isl[b];
      let between = false;
      for (let k = 0; k < isl.length; k++) {
        if (k === a || k === b) continue;
        const t = isl[k];
        if (p.y === q.y && t.y === p.y && t.x > Math.min(p.x, q.x) && t.x < Math.max(p.x, q.x)) between = true;
        if (p.x === q.x && t.x === p.x && t.y > Math.min(p.y, q.y) && t.y < Math.max(p.y, q.y)) between = true;
      }
      if ((p.x === q.x || p.y === q.y) && !between) pairs.push({ a, b });
    }
  }
  return pairs;
}

// Returns {count: 0 | 1 | 'many', solutions}. Stops counting at 2.
export function bruteForce(puzzle) {
  const pairs = naivePairs(puzzle);
  const total = 3 ** pairs.length;
  const solutions = [];
  for (let code = 0; code < total; code++) {
    const state = [];
    let rest = code;
    for (const p of pairs) {
      const count = rest % 3;
      rest = Math.floor(rest / 3);
      if (count > 0) state.push({ a: p.a, b: p.b, count });
    }
    if (check(puzzle, state).status === 'solved') {
      solutions.push(state);
      if (solutions.length === 2) break;
    }
  }
  return { count: solutions.length === 0 ? 0 : solutions.length === 1 ? 1 : 'many', solutions };
}

// Canonical key for one solution so two solvers' answers can be compared.
export function solutionKey(bridges) {
  return bridges
    .map((b) => `${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}x${b.count}`)
    .sort()
    .join(',');
}
