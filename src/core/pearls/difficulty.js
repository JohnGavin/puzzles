// THE one definition of Pearls difficulty. Pure: no DOM, no Three.js.
//
// A puzzle's reasoning tier is the strongest technique a player needs, always
// trying the weaker ones first:
//   1  local: two segments or none at each cell, and what each pearl allows with
//      its neighbours, repeated until nothing changes
//   2  whole board: also never close a loop early, and never cut a pearl or a
//      line off from the rest
//   3  what-if: suppose an edge, follow the consequences with 1 and 2, and take
//      the other choice if they lead to a contradiction (one step)
//   4  deeper search: supposition inside supposition
// All deductions are sound, so tiers 1 to 3 also imply a single solution.
// Tier 4 is only "the deductions got stuck": such a board may have one solution,
// many or none, so difficultyLabel() asks the solver before naming it.

import { createModel, solve, OPEN, LINE, NONE } from './solver.js';
import { topologyFor } from '../topology.js';

// The one mapping from tier to the name a player sees. "expert" is a category of
// its own, above the easy/medium/hard scale.
export const TIER_LABELS = Object.freeze({ 1: 'easy', 2: 'medium', 3: 'hard', 4: 'expert' });

// Returns the label of a puzzle with exactly one solution, else null (no
// solution, many, or the node budget ran out before that was decided).
// `puzzle` must be valid. Options: {topology, nodeBudget}, as for solve().
export function difficultyLabel(puzzle, options = {}) {
  const tier = reasoningTier(puzzle, options.topology);
  if (tier === null) return null;
  if (tier === 4 && solve(puzzle, options).count !== 1) return null;
  return TIER_LABELS[tier];
}

// Returns 1, 2, 3 or 4, or null when the deductions show there is no solution.
// `puzzle` must be valid (see format.validate). With `limit` below 3 it stops as
// soon as the tier is known to be above the limit and returns limit + 1, which
// then says only "above": the board may have no solution.
export function reasoningTier(puzzle, topology = topologyFor(puzzle.topology), limit = 4) {
  const model = createModel(puzzle, topology);
  const dom = new Uint8Array(model.edgeCount);

  // Settle the first edge that has a value the other rules refute.
  const refute = () => {
    for (let e = 0; e < dom.length; e++) {
      if (dom[e] !== OPEN) continue;
      for (const value of [LINE, NONE]) {
        const child = dom.slice();
        child[e] = value;
        if (!model.propagate(child)) {
          dom[e] = value === LINE ? NONE : LINE;
          return true;
        }
      }
    }
    return false;
  };

  let tier = 1;
  for (;;) {
    if (!model.local(dom)) return null;
    if (!dom.includes(OPEN)) {
      // Local rules cannot see two separate loops; the whole-board rules can.
      return model.whole(dom.slice()) === null || !dom.includes(LINE) ? null : tier;
    }
    if (limit < 2) return limit + 1;
    const step = model.whole(dom);
    if (step === null) return null;
    if (step) tier = Math.max(tier, 2);
    else if (limit < 3) return limit + 1;
    else if (refute()) tier = Math.max(tier, 3);
    else return 4;
  }
}
