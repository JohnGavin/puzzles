// Lamps solver: forced moves plus backtracking, with a NODE budget only. There
// is no clock anywhere, so the same puzzle and budget give the same result (and
// the same node count) on any machine.
//
// solve(puzzle, {nodeBudget}) returns
//   {count: 0 | 1 | 'many', status: 'decided', nodes, depth, solution?}
//   {count: null, status: 'indeterminate', nodes, depth, reason}
// `solution` is a list of lamp cell ids. `nodes` is the number of search nodes
// and `depth` the deepest chain of guesses (0 = settled by deduction alone).
// Counting stops at 2 solutions ('many'). When the budget runs out the answer is
// indeterminate and count is null: it is never 0 or 1, so it can never be
// mistaken for "unique".
//
// The solver states the rules again in its own way on purpose: it does not call
// rules.check, so the test-only brute force is an independent cross-check.

import { validate, boardOf } from './format.js';

export const DEFAULT_NODE_BUDGET = 100000;

// Value of one white cell in a domain array.
export const OPEN = 0;
export const LAMP = 1;
export const EMPTY = 2; // no lamp here

// The deduction steps, shared by solve() and the difficulty grader. The puzzle
// must already be valid. A domain array `dom` has one value per white cell. A
// lamp is only ever set through place(), which empties every cell it sees, so an
// OPEN cell is always a dark one.
//   forced(dom)     the two forced moves to a fixpoint: a numbered wall whose
//                   sides are decided by its number, and a dark cell that only
//                   one cell can still light. false = contradiction
//   lookahead(dom)  one pass: empty every cell where a lamp would at once starve
//                   a wall or a dark cell. Returns true if dom was narrowed
export function createModel(puzzle) {
  const board = boardOf(puzzle);
  const ids = board.white;
  const index = new Map(ids.map((id, i) => [id, i]));
  const sight = ids.map((id) => board.sight.get(id).map((c) => index.get(c)));
  const walls = [...board.walls]
    .filter(([, n]) => n !== null)
    .map(([cell, n]) => ({ n, beside: board.beside.get(cell).map((c) => index.get(c)) }));

  // Puts a lamp on cell k. false when a lamp cannot go there.
  function place(dom, k) {
    if (dom[k] === EMPTY) return false;
    dom[k] = LAMP;
    for (const j of sight[k]) {
      if (dom[j] === LAMP) return false;
      dom[j] = EMPTY;
    }
    return true;
  }

  const lit = (dom, k) => dom[k] === LAMP || sight[k].some((j) => dom[j] === LAMP);
  const sources = (dom, k) => [k, ...sight[k]].filter((j) => dom[j] === OPEN);
  const tally = (dom, beside) => {
    let on = 0;
    let open = 0;
    for (const k of beside) {
      if (dom[k] === LAMP) on += 1;
      else if (dom[k] === OPEN) open += 1;
    }
    return { on, open };
  };

  function forced(dom) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const { n, beside } of walls) {
        const { on, open } = tally(dom, beside);
        if (on > n || on + open < n) return false;
        if (open === 0 || (on !== n && on + open !== n)) continue;
        for (const k of beside) {
          if (dom[k] !== OPEN) continue;
          if (on === n) dom[k] = EMPTY;
          else if (!place(dom, k)) return false;
        }
        changed = true;
      }
      for (let k = 0; k < ids.length; k++) {
        if (lit(dom, k)) continue;
        const from = sources(dom, k);
        if (from.length === 0) return false;
        if (from.length === 1) {
          if (!place(dom, from[0])) return false;
          changed = true;
        }
      }
    }
    return true;
  }

  // Could the walls and dark cells still be satisfied, judged one by one?
  const feasible = (dom) =>
    walls.every(({ n, beside }) => {
      const { on, open } = tally(dom, beside);
      return on <= n && on + open >= n;
    }) && ids.every((_, k) => lit(dom, k) || sources(dom, k).length > 0);

  function lookahead(dom) {
    let changed = false;
    for (let k = 0; k < ids.length; k++) {
      if (dom[k] !== OPEN) continue;
      const child = dom.slice();
      if (!place(child, k) || !feasible(child)) {
        dom[k] = EMPTY;
        changed = true;
      }
    }
    return changed;
  }

  // The cell to guess next: a source of the dark cell that has the fewest, else
  // -1 (every cell is lit).
  function branchCell(dom) {
    let pick = -1;
    let best = Infinity;
    for (let k = 0; k < ids.length; k++) {
      if (lit(dom, k)) continue;
      const from = sources(dom, k);
      if (from.length < best) {
        best = from.length;
        pick = from[0];
      }
    }
    return pick;
  }

  return { cellCount: ids.length, ids, indexOf: (id) => index.get(id), place, forced, lookahead, branchCell };
}

export function solve(puzzle, options = {}) {
  const nodeBudget = options.nodeBudget === undefined ? DEFAULT_NODE_BUDGET : options.nodeBudget;
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) {
    throw new RangeError('nodeBudget must be a positive integer');
  }
  // Test-only: lets a test build a solver that stops early and prove the
  // agreement test notices. Real callers leave it alone.
  const solutionLimit = options._solutionLimit === undefined ? 2 : options._solutionLimit;
  // Test-only: cells that start with no lamp, to look for a second solution that
  // avoids a lamp of the first.
  const forbidden = options._forbid ?? [];

  if (validate(puzzle).length > 0) {
    return { count: null, status: 'indeterminate', nodes: 0, depth: 0, reason: 'invalid-puzzle' };
  }

  const model = createModel(puzzle);

  let nodes = 0;
  let depth = 0;
  let found = 0;
  let first = null;
  let aborted = false;

  function search(dom, level) {
    nodes += 1;
    if (nodes > nodeBudget) {
      aborted = true;
      return;
    }
    if (level > depth) depth = level;
    if (!model.forced(dom)) return;
    const pick = model.branchCell(dom);
    if (pick === -1) {
      found += 1;
      if (first === null) first = model.ids.filter((_, k) => dom[k] === LAMP);
      return;
    }
    for (const value of [LAMP, EMPTY]) {
      const child = dom.slice();
      let ok = true;
      if (value === LAMP) ok = model.place(child, pick);
      else child[pick] = EMPTY;
      if (ok) search(child, level + 1);
      if (aborted || found >= solutionLimit) return;
    }
  }

  const start = new Uint8Array(model.cellCount);
  for (const id of forbidden) start[model.indexOf(id)] = EMPTY;
  search(start, 0);

  if (aborted) return { count: null, status: 'indeterminate', nodes, depth, reason: 'node-budget' };
  if (found === 0) return { count: 0, status: 'decided', nodes, depth };
  return { count: found === 1 ? 1 : 'many', status: 'decided', nodes, depth, solution: first };
}
