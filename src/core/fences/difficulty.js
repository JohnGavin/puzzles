// THE one definition of Fences difficulty. Pure: no DOM, no Three.js.
//
// A puzzle's reasoning tier is the strongest technique a player needs, always
// trying the weaker ones first:
//   1  easy: clue counting and dot forcing only. A clue with all its sides
//      decided; a dot with one line and one possible edge left must take it; a
//      dot with a single possible edge, or two lines, takes no other; repeated
//      until nothing changes
//   2  medium: also never close a loop early (an edge that would join the two
//      ends of one line is refused unless that finishes the puzzle), and refuse
//      an edge that would split the line (an edge no loop could still use, or
//      one that would cut a line off from the rest)
//   3  hard: what-if. Suppose an edge, follow the consequences with 1 and 2, and
//      take the other choice if they lead to a contradiction (one step)
//   4  expert: deeper search, supposition inside supposition
// All deductions are sound, so tiers 1 to 3 also imply a single solution.
// Tier 4 is only "the deductions got stuck": such a board may have one solution,
// many or none, so difficultyLabel() asks the solver before naming it.

import { createModel, solve, OPEN, LINE, NONE } from './solver.js';

// The one mapping from tier to the name a player sees. "expert" is a category of
// its own, above the easy/medium/hard scale (as in Pearls).
export const TIER_LABELS = Object.freeze({ 1: 'easy', 2: 'medium', 3: 'hard', 4: 'expert' });

// Returns the label of a puzzle with exactly one solution, else null (no
// solution, many, or the node budget ran out before that was decided).
// `puzzle` must be valid. Options: {nodeBudget}, as for solve().
export function difficultyLabel(puzzle, options = {}) {
  const tier = reasoningTier(puzzle);
  if (tier === null) return null;
  if (tier === 4 && solve(puzzle, options).count !== 1) return null;
  return TIER_LABELS[tier];
}

// Returns 1, 2, 3 or 4, or null when the deductions show there is no solution.
// `puzzle` must be valid (see format.validate). With `limit` below 4 it may stop
// early and return a number above `limit` (not the exact tier) as soon as it
// knows the tier exceeds it; the generator uses that to save work.
export function reasoningTier(puzzle, limit = 4) {
  const model = createModel(puzzle);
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
    const step = model.whole(dom);
    if (step === null) return null;
    if (step) {
      tier = Math.max(tier, 2);
      if (tier > limit) return tier;
    } else if (limit < 3) {
      return 3;
    } else if (refute()) {
      tier = Math.max(tier, 3);
    } else {
      return 4;
    }
  }
}
