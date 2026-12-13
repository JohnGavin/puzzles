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

import { createModel, OPEN, LINE, NONE } from './solver.js';
import { topologyFor } from '../topology.js';

// Returns 1, 2, 3 or 4, or null when the deductions show there is no solution.
// `puzzle` must be valid (see format.validate).
export function reasoningTier(puzzle, topology = topologyFor(puzzle.topology)) {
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
    const step = model.whole(dom);
    if (step === null) return null;
    if (step) tier = Math.max(tier, 2);
    else if (refute()) tier = Math.max(tier, 3);
    else return 4;
  }
}
