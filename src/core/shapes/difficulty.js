// THE one definition of Shapes difficulty. Pure: no DOM, no Three.js.
//
// A "placement" is one shape at one position on the board, on squares that are
// still empty. A puzzle's reasoning tier is the strongest technique a player
// needs, always trying the weaker ones first:
//   1  forced: a square that only one placement can cover, or a shape with only
//      as many positions left as there are pieces of that shape
//   2  rejecting: also cross off a placement that would at once leave a square
//      no piece can cover, or a piece without enough positions
//   3  what-if: suppose a placement, follow the consequences with 1 and 2, and
//      cross it off if they lead to a contradiction (one step)
//   4  deeper search: supposition inside supposition
// All deductions are sound, so tiers 1 to 3 also imply a single solution.
// Tier 4 is only "the deductions got stuck": such a board may have one solution,
// many or none, so difficultyLabel() asks the solver before naming it.

import { createModel, solve } from './solver.js';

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

const bitCount = (v) => {
  v -= (v >>> 1) & 0x55555555;
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};

// Returns 1, 2, 3 or 4, or null when the deductions show there is no solution.
// `puzzle` must be valid.
export const reasoningTier = (puzzle) => reason(puzzle).tier;

// Reasons with the techniques up to `maxTier` only.
// {tier, stuck, work}: tier as above, or maxTier + 1 when those were not enough
// (stuck then lists the squares still empty); null when there is no solution.
// work counts the positions looked at, a machine-independent measure of effort.
export function reason(puzzle, maxTier = 3) {
  const model = createModel(puzzle);
  const { placements, types } = model;
  const area = model.size * model.size;
  const words = Math.ceil(placements.length / 32) || 1;

  // Sets of placements as bit sets.
  const empty = () => new Uint32Array(words);
  const add = (set, i) => {
    set[i >>> 5] |= 1 << (i & 31);
  };
  const covering = Array.from({ length: area }, empty); // per square
  const ofType = types.map(empty); // per shape
  const clashes = placements.map(empty); // per placement: those sharing a square
  placements.forEach((p, i) => {
    add(ofType[p.type], i);
    for (const c of p.cells) add(covering[c], i);
  });
  placements.forEach((p, i) => {
    for (const c of p.cells) for (let w = 0; w < words; w++) clashes[i][w] |= covering[c][w];
  });

  // A position: {live, left: pieces per shape, taken: [lo, hi], covered}.
  const all = empty();
  for (let i = 0; i < placements.length; i++) add(all, i);
  const start = { live: all, left: types.map((t) => t.pieces.length), lo: 0, hi: 0, covered: 0 };

  const each = (set, fn) => {
    for (let w = 0; w < words; w++) {
      for (let bits = set[w]; bits !== 0; bits &= bits - 1) fn(w * 32 + 31 - Math.clz32(bits & -bits));
    }
  };

  let work = placements.length;
  const place = (s, index) => {
    work++;
    const p = placements[index];
    const left = s.left.slice();
    left[p.type]--;
    const live = empty();
    const clash = clashes[index];
    const gone = left[p.type] === 0 ? ofType[p.type] : null;
    for (let w = 0; w < words; w++) live[w] = s.live[w] & ~clash[w] & (gone ? ~gone[w] : -1);
    return { live, left, lo: s.lo | p.lo, hi: s.hi | p.hi, covered: s.covered + p.cells.length };
  };

  // -1: a contradiction. -2: nothing forced. Else the index of a forced placement.
  const forced = (s) => {
    let found = -2;
    for (let t = 0; t < types.length; t++) {
      if (s.left[t] === 0) continue;
      let n = 0;
      let one = -1;
      for (let w = 0; w < words; w++) {
        const bits = s.live[w] & ofType[t][w];
        if (bits === 0) continue;
        n += bitCount(bits);
        one = w * 32 + 31 - Math.clz32(bits & -bits);
      }
      if (n < s.left[t]) return -1;
      if (n === s.left[t]) found = one;
    }
    let square = -2;
    for (let c = 0; c < area; c++) {
      if (c < 32 ? s.lo & (1 << c) : s.hi & (1 << (c - 32))) continue;
      let n = 0;
      let one = -1;
      for (let w = 0; w < words && n < 2; w++) {
        const bits = s.live[w] & covering[c][w];
        if (bits === 0) continue;
        n += bitCount(bits);
        one = w * 32 + 31 - Math.clz32(bits & -bits);
      }
      if (n === 0) return -1;
      if (square === -2 && n === 1) square = one;
    }
    return square === -2 ? found : square;
  };

  const without = (s, i) => {
    const live = s.live.slice();
    live[i >>> 5] &= ~(1 << (i & 31));
    return { ...s, live };
  };

  // Tier 2: cross off every placement that leaves a contradiction at once.
  // Returns the position itself when there is none.
  const reject = (s) => {
    let live = null;
    each(s.live, (i) => {
      if (forced(place(s, i)) !== -1) return;
      live ??= s.live.slice();
      live[i >>> 5] &= ~(1 << (i & 31));
    });
    return live === null ? s : { ...s, live };
  };

  // Tiers 1 and 2 until stuck: false on a contradiction, true otherwise.
  const settles = (s) => {
    for (;;) {
      if (s.covered === area) return true;
      const f = forced(s);
      if (f === -1) return false;
      if (f >= 0) {
        s = place(s, f);
        continue;
      }
      const next = reject(s);
      if (next === s) return true;
      s = next;
    }
  };

  // The first placement whose supposition leads to a contradiction, or -1.
  const supposed = (s) => {
    for (let w = 0; w < words; w++) {
      for (let bits = s.live[w]; bits !== 0; bits &= bits - 1) {
        const i = w * 32 + 31 - Math.clz32(bits & -bits);
        if (!settles(place(s, i))) return i;
      }
    }
    return -1;
  };

  const beyond = (s) => {
    const stuck = [];
    for (let c = 0; c < area; c++) if (!(c < 32 ? s.lo & (1 << c) : s.hi & (1 << (c - 32)))) stuck.push(c);
    return { tier: maxTier + 1, stuck, work };
  };

  let s = start;
  let tier = 1;
  for (;;) {
    if (s.covered === area) return { tier, stuck: [], work };
    const f = forced(s);
    if (f === -1) return { tier: null, stuck: [], work };
    if (f >= 0) {
      s = place(s, f);
      continue;
    }
    if (maxTier < 2) return beyond(s);
    const next = reject(s);
    if (next !== s) {
      tier = Math.max(tier, 2);
      s = next;
      continue;
    }
    if (maxTier < 3) return beyond(s);
    const i = supposed(s);
    if (i < 0) return beyond(s);
    tier = Math.max(tier, 3);
    s = without(s, i);
  }
}
