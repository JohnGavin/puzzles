// Bridges solver: constraint propagation plus backtracking, with a NODE budget
// only. There is no clock anywhere, so the same puzzle and budget give the same
// result (and the same node count) on any machine.
//
// solve(puzzle, {nodeBudget}) returns
//   {count: 0 | 1 | 'many', status: 'decided', nodes, solution?}
//   {count: null, status: 'indeterminate', nodes, reason}
// Counting stops at 2 solutions ('many'). When the budget runs out the answer
// is indeterminate and count is null: it is never 0 or 1, so an indeterminate
// result can never be mistaken for "unique".
//
// The solver has its own crossing and connectivity code on purpose: it does not
// call rules.check, so the test-only brute force (which does) is an
// independent cross-check. It shares only eligiblePairs (the H-R1 geometry).

import { validate } from '../format.js';
import { eligiblePairs } from './rules.js';

export const DEFAULT_NODE_BUDGET = 100000;

// Domains are bit masks over the bridge count of one pair: bit v set = v possible.
const lo = (mask) => (mask & 1 ? 0 : mask & 2 ? 1 : 2);
const hi = (mask) => (mask & 4 ? 2 : mask & 2 ? 1 : 0);
const popcount = (mask) => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);

function indeterminate(reason, nodes = 0) {
  return { count: null, status: 'indeterminate', nodes, reason };
}

// The deduction steps, shared by solve() and the difficulty grader. The puzzle
// must already be valid. A domain array `dom` has one bit mask per pair.
//   local(dom)     island counting plus no-crossing, to a fixpoint; narrows dom
//                  in place; false = contradiction
//   connected(dom) read-only: false when the islands can no longer form one group
export function createModel(puzzle) {
  const { islands } = puzzle;
  const N = islands.length;
  const pairs = eligiblePairs(puzzle);
  const P = pairs.length;
  const inc = Array.from({ length: N }, () => []);
  pairs.forEach((p, idx) => {
    inc[p.a].push(idx);
    inc[p.b].push(idx);
  });

  // Pairs whose bridges would cross (strictly inside both spans).
  const span = pairs.map((p) => {
    const s = islands[p.a];
    const t = islands[p.b];
    return s.y === t.y
      ? { horizontal: true, fixed: s.y, from: Math.min(s.x, t.x), to: Math.max(s.x, t.x) }
      : { horizontal: false, fixed: s.x, from: Math.min(s.y, t.y), to: Math.max(s.y, t.y) };
  });
  const cross = Array.from({ length: P }, () => []);
  for (let p = 0; p < P; p++) {
    for (let q = p + 1; q < P; q++) {
      const h = span[p];
      const v = span[q];
      if (h.horizontal === v.horizontal) continue;
      const H = h.horizontal ? h : v;
      const V = h.horizontal ? v : h;
      if (H.from < V.fixed && V.fixed < H.to && V.from < H.fixed && H.fixed < V.to) {
        cross[p].push(q);
        cross[q].push(p);
      }
    }
  }

  function components(dom, atLeast) {
    const parent = Array.from({ length: N }, (_, i) => i);
    const find = (x) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    for (let p = 0; p < P; p++) {
      const bound = atLeast ? lo(dom[p]) : hi(dom[p]);
      if (bound >= 1) parent[find(pairs[p].a)] = find(pairs[p].b);
    }
    return { find };
  }

  // Returns false when the domains cannot lead to a solution.
  function local(dom) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < N; i++) {
        let minSum = 0;
        let maxSum = 0;
        for (const p of inc[i]) {
          minSum += lo(dom[p]);
          maxSum += hi(dom[p]);
        }
        const need = islands[i].n;
        if (minSum > need || maxSum < need) return false;
        for (const p of inc[i]) {
          const l = lo(dom[p]);
          const h = hi(dom[p]);
          const upper = need - (minSum - l);
          const lower = need - (maxSum - h);
          let next = dom[p];
          for (let v = 0; v <= 2; v++) {
            if (next & (1 << v) && (v > upper || v < lower)) next &= ~(1 << v);
          }
          if (next === 0) return false;
          if (next !== dom[p]) {
            dom[p] = next;
            minSum += lo(next) - l;
            maxSum += hi(next) - h;
            changed = true;
          }
        }
      }
      for (let p = 0; p < P; p++) {
        if (lo(dom[p]) < 1) continue;
        for (const q of cross[p]) {
          const next = dom[q] & 1;
          if (next === 0) return false;
          if (next !== dom[q]) {
            dom[q] = next;
            changed = true;
          }
        }
      }
    }
    return true;
  }

  function connected(dom) {
    // Everything must still be able to join into one group.
    const reach = components(dom, false);
    const root = reach.find(0);
    for (let i = 1; i < N; i++) if (reach.find(i) !== root) return false;
    // A group already full and not everything can never join the rest.
    const sure = components(dom, true);
    const size = new Map();
    const full = new Map();
    for (let i = 0; i < N; i++) {
      const r = sure.find(i);
      size.set(r, (size.get(r) || 0) + 1);
      let sum = 0;
      for (const p of inc[i]) sum += lo(dom[p]);
      if (sum === islands[i].n) full.set(r, (full.get(r) || 0) + 1);
    }
    for (const [r, s] of size) if (s < N && full.get(r) === s) return false;
    return true;
  }

  return { pairs, local, connected };
}

export function solve(puzzle, options = {}) {
  const nodeBudget = options.nodeBudget === undefined ? DEFAULT_NODE_BUDGET : options.nodeBudget;
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) {
    throw new RangeError('nodeBudget must be a positive integer');
  }
  // Test-only: lets a test build a solver that stops early and prove the
  // agreement test notices. Real callers leave it alone.
  const solutionLimit = options._solutionLimit === undefined ? 2 : options._solutionLimit;

  if (validate(puzzle).length > 0) return indeterminate('invalid-puzzle');

  const { pairs, local, connected } = createModel(puzzle);
  const P = pairs.length;

  let nodes = 0;
  let found = 0;
  let first = null;
  let aborted = false;

  function search(dom) {
    nodes += 1;
    if (nodes > nodeBudget) {
      aborted = true;
      return;
    }
    if (!local(dom) || !connected(dom)) return;
    let pick = -1;
    let best = 4;
    for (let p = 0; p < P; p++) {
      const size = popcount(dom[p]);
      if (size > 1 && size < best) {
        best = size;
        pick = p;
      }
    }
    if (pick === -1) {
      found += 1;
      if (first === null) {
        first = [];
        for (let p = 0; p < P; p++) {
          if (lo(dom[p]) > 0) first.push({ a: pairs[p].a, b: pairs[p].b, count: lo(dom[p]) });
        }
      }
      return;
    }
    for (let v = 0; v <= 2; v++) {
      if (!(dom[pick] & (1 << v))) continue;
      const child = dom.slice();
      child[pick] = 1 << v;
      search(child);
      if (aborted || found >= solutionLimit) return;
    }
  }

  search(new Uint8Array(P).fill(7));

  if (aborted) return indeterminate('node-budget', nodes);
  if (found === 0) return { count: 0, status: 'decided', nodes };
  return { count: found === 1 ? 1 : 'many', status: 'decided', nodes, solution: first };
}
