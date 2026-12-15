// THE one definition of difficulty. Pure: no DOM, no Three.js.
//
// A puzzle's reasoning tier is the strongest technique a player needs, always
// trying the weaker ones first:
//   1  counting: each island's number against what its neighbours can still take,
//      plus "bridges do not cross", repeated until nothing changes
//   2  isolation: also rule out a bridge choice that would AT ONCE leave the
//      islands unable to form one group (no chain of consequences)
//   3  what-if: suppose a bridge choice, follow the consequences with 1 and 2,
//      and rule the choice out if they lead to a contradiction (one step)
//   4  deeper search: supposition inside supposition
// All deductions are sound, so tiers 1 to 3 also imply a single solution.

import { createModel } from './solver.js';

export const SIZES = Object.freeze([5, 7, 9, 11]);
export const DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);

// Which tiers each difficulty accepts.
export const TIERS = Object.freeze({ easy: [1], medium: [2], hard: [3, 4] });

const single = (m) => m === 1 || m === 2 || m === 4;

// Returns 1, 2, 3 or 4, or null when the puzzle has no solution. `puzzle` must
// be valid (see format.validate).
export function reasoningTier(puzzle) {
  const model = createModel(puzzle);
  const P = model.pairs.length;
  const dom = new Uint8Array(P).fill(7);

  // Remove the first pair value that `holds` refutes. True if one was removed.
  const refute = (holds) => {
    for (let p = 0; p < P; p++) {
      if (single(dom[p])) continue;
      for (let v = 0; v <= 2; v++) {
        if (!(dom[p] & (1 << v))) continue;
        const child = dom.slice();
        child[p] = 1 << v;
        if (!holds(child)) {
          dom[p] &= ~(1 << v);
          return true;
        }
      }
    }
    return false;
  };

  let tier = 1;
  for (;;) {
    if (!model.local(dom) || !model.connected(dom)) return null;
    if (dom.every(single)) return tier;
    if (refute((child) => model.connected(child))) tier = Math.max(tier, 2);
    else if (refute((child) => model.local(child) && model.connected(child))) tier = Math.max(tier, 3);
    else return 4;
  }
}

// 'easy', 'medium' or 'hard' by reasoningTier(), or null when the puzzle has no
// solution. `puzzle` must be valid.
export function difficultyLabel(puzzle) {
  const tier = reasoningTier(puzzle);
  return DIFFICULTIES.find((d) => TIERS[d].includes(tier)) ?? null;
}
