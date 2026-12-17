// THE one definition of Lamps difficulty. Pure: no DOM, no Three.js.
//
// A puzzle's reasoning tier is the strongest technique a player needs, always
// trying the weaker ones first:
//   1  easy: forced moves only. A numbered wall whose free sides are all lamps,
//      or all crosses; a dark cell that only one cell can still light; repeated
//      until nothing changes
//   2  medium: also cross off a cell where a lamp would at once leave a number
//      out of reach or a dark cell with nothing to light it
//   3  hard: what-if. Suppose a cell has a lamp (or has none), follow the forced
//      moves of 1 and 2, and take the other choice if they lead to a
//      contradiction (one step)
//   4  expert: deeper search, supposition inside supposition
// All deductions are sound, so tiers 1 to 3 also imply a single solution.
// Tier 4 is only "the deductions got stuck": such a board may have one solution,
// many or none, so difficultyLabel() asks the solver before naming it.

import { createModel, solve, OPEN, EMPTY, LAMP } from './solver.js';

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
  const dom = new Uint8Array(model.cellCount);

  // Tiers 1 and 2 to a fixpoint on a supposed board. false = contradiction.
  const follow = (child) => {
    do {
      if (!model.forced(child)) return false;
    } while (model.lookahead(child));
    return true;
  };

  // Settle the first cell that has a value the weaker techniques refute.
  const refute = () => {
    for (let k = 0; k < dom.length; k++) {
      if (dom[k] !== OPEN) continue;
      for (const value of [LAMP, EMPTY]) {
        const child = dom.slice();
        let ok = true;
        if (value === LAMP) ok = model.place(child, k);
        else child[k] = EMPTY;
        if (ok && follow(child)) continue;
        if (value === LAMP) dom[k] = EMPTY;
        else model.place(dom, k); // a clash here shows up in forced() next
        return true;
      }
    }
    return false;
  };

  let tier = 1;
  for (;;) {
    if (!model.forced(dom)) return null;
    // Every cell is lit and every number met.
    if (model.branchCell(dom) === -1 && !dom.includes(OPEN)) return tier;
    if (limit < 2) return 2;
    if (model.lookahead(dom)) {
      tier = Math.max(tier, 2);
    } else if (limit < 3) {
      return 3;
    } else if (refute()) {
      tier = Math.max(tier, 3);
    } else {
      return 4;
    }
  }
}
