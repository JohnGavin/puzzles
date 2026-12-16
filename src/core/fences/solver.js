// Fences solver: constraint propagation plus backtracking, with a NODE budget
// only. There is no clock anywhere, so the same puzzle and budget give the same
// result (and the same node count) on any machine.
//
// solve(puzzle, {nodeBudget}) returns
//   {count: 0 | 1 | 'many', status: 'decided', nodes, depth, solution?}
//   {count: null, status: 'indeterminate', nodes, depth, reason}
// `nodes` is the number of search nodes and `depth` the deepest chain of guesses
// (0 = settled by deduction alone). Counting stops at 2 solutions ('many'). When
// the budget runs out the answer is indeterminate and count is null: it is never
// 0 or 1, so it can never be mistaken for "unique".
//
// The solver states the rules again in its own way on purpose: it does not call
// rules.check, so the test-only brute force is an independent cross-check.

import { validate, dotsFor, cellSides, parseCell } from './format.js';

export const DEFAULT_NODE_BUDGET = 100000;

// Value of one edge in a domain array.
export const OPEN = 0;
export const LINE = 1;
export const NONE = 2;

// The deduction steps, shared by solve() and the difficulty grader. The puzzle
// must already be valid. A domain array `dom` has one value per edge.
//   local(dom)  "two or none" at every dot, and each clue's count, to a fixpoint;
//               narrows dom in place; false = contradiction
//   whole(dom)  one pass of the whole-board rules: no early loop, and every line
//               must still fit on one loop. Returns null on a contradiction,
//               else true if dom was narrowed, else false
export function createModel(puzzle, topology = dotsFor(puzzle)) {
  const ids = topology.nodes();
  const N = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const ends = []; // edge -> [dot index, dot index]
  const inc = Array.from({ length: N }, () => []); // dot -> [{edge, to}]
  const edgeNo = new Map(); // edge id -> edge
  ids.forEach((id, i) => {
    for (const other of topology.neighbours(id)) {
      const key = topology.edgeBetween(id, other);
      if (!edgeNo.has(key)) {
        edgeNo.set(key, ends.length);
        ends.push([i, index.get(other)]);
      }
      inc[i].push({ edge: edgeNo.get(key), to: index.get(other) });
    }
  });
  const E = ends.length;

  // Each clue: the numbers of the edges round its cell, and how many are drawn.
  const clues = puzzle.clues.map(({ cell, n }) => {
    const { x, y } = parseCell(cell);
    return { edges: cellSides(topology, x, y).map((e) => edgeNo.get(e)), n };
  });

  function local(dom) {
    let changed = true;
    const set = (edge, value) => {
      dom[edge] = value;
      changed = true;
    };
    while (changed) {
      changed = false;
      for (let d = 0; d < N; d++) {
        let on = 0;
        let open = 0;
        for (const s of inc[d]) {
          if (dom[s.edge] === LINE) on += 1;
          else if (dom[s.edge] === OPEN) open += 1;
        }
        if (on > 2 || (on === 1 && open === 0)) return false;
        if (open === 0) continue;
        let value = OPEN;
        if (on === 2) value = NONE;
        else if (open === 1) value = on === 1 ? LINE : NONE;
        if (value === OPEN) continue;
        for (const s of inc[d]) if (dom[s.edge] === OPEN) set(s.edge, value);
      }
      for (const { edges, n } of clues) {
        let on = 0;
        let open = 0;
        for (const e of edges) {
          if (dom[e] === LINE) on += 1;
          else if (dom[e] === OPEN) open += 1;
        }
        if (on > n || on + open < n) return false;
        if (open === 0) continue;
        if (on === n) for (const e of edges) if (dom[e] === OPEN) set(e, NONE);
        if (on + open === n) for (const e of edges) if (dom[e] === OPEN) set(e, LINE);
      }
    }
    return true;
  }

  // Edges whose removal would disconnect the not-ruled-out graph: no loop can
  // use them (iterative, so a large board cannot overflow the stack).
  function deadEnds(dom) {
    const seen = new Int32Array(N).fill(-1);
    const low = new Int32Array(N);
    const out = [];
    let time = 0;
    for (let root = 0; root < N; root++) {
      if (seen[root] !== -1) continue;
      seen[root] = low[root] = time++;
      const stack = [{ n: root, via: -1, next: 0 }];
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        const { n } = top;
        if (top.next < inc[n].length) {
          const s = inc[n][top.next++];
          if (s.edge === top.via || dom[s.edge] === NONE) continue;
          if (seen[s.to] === -1) {
            seen[s.to] = low[s.to] = time++;
            stack.push({ n: s.to, via: s.edge, next: 0 });
          } else if (seen[s.to] < low[n]) {
            low[n] = seen[s.to];
          }
        } else {
          stack.pop();
          if (stack.length > 0) {
            const parent = stack[stack.length - 1].n;
            if (low[n] < low[parent]) low[parent] = low[n];
            if (low[n] > seen[parent]) out.push(top.via);
          }
        }
      }
    }
    return out;
  }

  // The connected part (a representative dot) of every dot, over edges not ruled out.
  function parts(dom) {
    const part = new Int32Array(N).fill(-1);
    for (let start = 0; start < N; start++) {
      if (part[start] !== -1) continue;
      part[start] = start;
      const queue = [start];
      while (queue.length > 0) {
        const n = queue.pop();
        for (const s of inc[n]) {
          if (dom[s.edge] !== NONE && part[s.to] === -1) {
            part[s.to] = start;
            queue.push(s.to);
          }
        }
      }
    }
    return part;
  }

  function whole(dom) {
    let changed = false;
    // Groups of drawn lines.
    const parent = Int32Array.from({ length: N }, (_, i) => i);
    const find = (x) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const closed = [];
    for (let e = 0; e < E; e++) {
      if (dom[e] !== LINE) continue;
      const a = find(ends[e][0]);
      const b = find(ends[e][1]);
      if (a === b) closed.push(e);
      else parent[a] = b;
    }
    // Would a loop through the group of `root`, with `extra` added, be the whole
    // answer: every drawn line in it, and every clue met exactly?
    const complete = (root, extra) => {
      for (let e = 0; e < E; e++) if (dom[e] === LINE && find(ends[e][0]) !== root) return false;
      return clues.every(({ edges, n }) => {
        let on = 0;
        for (const e of edges) if (dom[e] === LINE || e === extra) on += 1;
        return on === n;
      });
    };
    if (closed.length > 0) {
      // A loop exists: it must be the whole answer.
      if (closed.length > 1 || !complete(find(ends[closed[0]][0]), -1)) return null;
      for (let e = 0; e < E; e++) {
        if (dom[e] === OPEN) {
          dom[e] = NONE;
          changed = true;
        }
      }
      return changed;
    }
    for (let e = 0; e < E; e++) {
      if (dom[e] !== OPEN) continue;
      const root = find(ends[e][0]);
      if (root === find(ends[e][1]) && !complete(root, e)) {
        dom[e] = NONE;
        changed = true;
      }
    }
    for (const e of deadEnds(dom)) {
      if (dom[e] === LINE) return null;
      if (dom[e] === OPEN) {
        dom[e] = NONE;
        changed = true;
      }
    }
    // Every drawn line must be in the same connected part.
    const part = parts(dom);
    let home = -1;
    for (let e = 0; e < E; e++) {
      if (dom[e] !== LINE) continue;
      if (home === -1) home = part[ends[e][0]];
      if (part[ends[e][0]] !== home) return null;
    }
    return changed;
  }

  // local and whole, to a fixpoint. false = contradiction.
  function propagate(dom) {
    for (;;) {
      if (!local(dom)) return false;
      const step = whole(dom);
      if (step === null) return false;
      if (!step) return true;
    }
  }

  const degree = (dom, d) => {
    let on = 0;
    for (const s of inc[d]) if (dom[s.edge] === LINE) on += 1;
    return on;
  };

  // The edge to guess next: extend a loose end with the fewest options, else
  // settle a clue with the fewest open sides, else any open edge. -1 if none.
  function branchEdge(dom) {
    let pick = -1;
    let best = Infinity;
    for (let d = 0; d < N; d++) {
      if (degree(dom, d) !== 1) continue;
      let open = 0;
      let edge = -1;
      for (const s of inc[d]) {
        if (dom[s.edge] === OPEN) {
          open += 1;
          if (edge === -1) edge = s.edge;
        }
      }
      if (open > 0 && open < best) {
        best = open;
        pick = edge;
      }
    }
    if (pick !== -1) return pick;
    for (const { edges } of clues) {
      const open = edges.filter((e) => dom[e] === OPEN);
      if (open.length > 0 && open.length < best) {
        best = open.length;
        pick = open[0];
      }
    }
    return pick !== -1 ? pick : dom.indexOf(OPEN);
  }

  const segment = (e) => ({ a: ids[ends[e][0]], b: ids[ends[e][1]] });

  const edgeOf = (id) => edgeNo.get(id);

  return { edgeCount: E, segment, edgeOf, local, whole, propagate, branchEdge };
}

export function solve(puzzle, options = {}) {
  const nodeBudget = options.nodeBudget === undefined ? DEFAULT_NODE_BUDGET : options.nodeBudget;
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) {
    throw new RangeError('nodeBudget must be a positive integer');
  }
  // Test-only: lets a test build a solver that stops early and prove the
  // agreement test notices. Real callers leave it alone.
  const solutionLimit = options._solutionLimit === undefined ? 2 : options._solutionLimit;
  // Test-only: edge ids that start ruled out, to look for a second loop that
  // avoids an edge of the first.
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
    if (!model.propagate(dom)) return;
    const pick = model.branchEdge(dom);
    if (pick === -1) {
      // Every edge is settled. An empty board is not a loop.
      if (!dom.includes(LINE)) return;
      found += 1;
      if (first === null) {
        first = [];
        for (let e = 0; e < dom.length; e++) if (dom[e] === LINE) first.push(model.segment(e));
      }
      return;
    }
    for (const value of [LINE, NONE]) {
      const child = dom.slice();
      child[pick] = value;
      search(child, level + 1);
      if (aborted || found >= solutionLimit) return;
    }
  }

  const start = new Uint8Array(model.edgeCount);
  for (const id of forbidden) start[model.edgeOf(id)] = NONE;
  search(start, 0);

  if (aborted) return { count: null, status: 'indeterminate', nodes, depth, reason: 'node-budget' };
  if (found === 0) return { count: 0, status: 'decided', nodes, depth };
  return { count: found === 1 ? 1 : 'many', status: 'decided', nodes, depth, solution: first };
}
