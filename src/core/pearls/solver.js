// Pearls solver: constraint propagation plus backtracking, with a NODE budget
// only. There is no clock anywhere, so the same puzzle and budget give the same
// result (and the same node count) on any machine. The board is seen only
// through the topology interface, and nothing relies on grid parity.
//
// solve(puzzle, {nodeBudget, topology}) returns
//   {count: 0 | 1 | 'many', status: 'decided', nodes, depth, solution?}
//   {count: null, status: 'indeterminate', nodes, depth, reason}
// `nodes` is the number of search nodes and `depth` the deepest chain of guesses
// (0 = settled by deduction alone). Counting stops at 2 solutions ('many'). When
// the budget runs out the answer is indeterminate and count is null: it is never
// 0 or 1, so it can never be mistaken for "unique".
//
// The solver states the rules again in its own way on purpose: it does not call
// rules.check, so the test-only brute force (which does) is an independent
// cross-check.

import { validate } from './format.js';
import { topologyFor } from '../topology.js';

export const DEFAULT_NODE_BUDGET = 100000;

// Value of one edge in a domain array.
export const OPEN = 0;
export const LINE = 1;
export const NONE = 2;

// The deduction steps, shared by solve() and the difficulty grader. The puzzle
// must already be valid. A domain array `dom` has one value per edge.
//   local(dom)  two-or-nothing at every node, plus the pearl shapes, to a
//               fixpoint; narrows dom in place; false = contradiction
//   whole(dom)  one pass of the whole-board rules: no early loop, and every
//               pearl and line must still fit on one loop. Returns null on a
//               contradiction, else true if dom was narrowed, else false
export function createModel(puzzle, topology) {
  const ids = topology.nodes();
  const N = ids.length;
  const index = new Map(ids.map((id, i) => [id, i]));
  const ends = []; // edge -> [node index, node index]
  const inc = Array.from({ length: N }, () => []); // node -> [{edge, to}]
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

  // Each pearl gets a list of the ways it can be satisfied. One way is a list of
  // [edge, value] pairs.
  const pearlNodes = [];
  const shapes = puzzle.pearls.map(({ node, colour }) => {
    const p = index.get(node);
    pearlNodes.push(p);
    const ways = [];
    const arms = inc[p];
    const onward = (from, via, straight) =>
      inc[via].filter((s) => s.to !== from && topology.isStraight(ids[from], ids[via], ids[s.to]) === straight);
    for (let i = 0; i < arms.length; i++) {
      for (let j = i + 1; j < arms.length; j++) {
        const a = arms[i].to;
        const b = arms[j].to;
        const straight = topology.isStraight(ids[a], node, ids[b]);
        if (straight !== (colour === 'white')) continue;
        const centre = arms.map((s) => [s.edge, s === arms[i] || s === arms[j] ? LINE : NONE]);
        if (colour === 'white') {
          // At least one side turns: one way per possible turning segment.
          for (const side of [a, b]) {
            for (const s of onward(p, side, false)) ways.push([...centre, [s.edge, LINE]]);
          }
        } else {
          // Both arms go on straight.
          for (const s of onward(p, a, true)) {
            for (const t of onward(p, b, true)) ways.push([...centre, [s.edge, LINE], [t.edge, LINE]]);
          }
        }
      }
    }
    return ways;
  });

  // The same facts as `inc` and `shapes` in flat arrays. fits() and local() are
  // where the generator spends its time, so they allocate nothing.
  const around = inc.map((list) => Int32Array.from(list, (s) => s.edge));

  const degree = (dom, n) => {
    const edges = around[n];
    let count = 0;
    for (let i = 0; i < edges.length; i++) if (dom[edges[i]] === LINE) count += 1;
    return count;
  };

  // One way, ready to test: its edges and values, the value it gives each edge
  // (OPEN = says nothing), and for each node its segments touch, those segments.
  function compile(way) {
    const gives = new Uint8Array(E);
    const touched = new Map(); // node -> the way's LINE edges there
    for (const [edge, value] of way) {
      gives[edge] = value;
      if (value !== LINE) continue;
      for (const n of ends[edge]) {
        if (!touched.has(n)) touched.set(n, []);
        touched.get(n).push(edge);
      }
    }
    return {
      edges: Int32Array.from(way, (w) => w[0]),
      values: Uint8Array.from(way, (w) => w[1]),
      gives,
      nodes: Int32Array.from(touched.keys()),
      lines: Array.from(touched.values(), (list) => Int32Array.from(list)),
    };
  }
  const pearlWays = shapes.map((ways) => ways.map(compile));

  function fits(dom, way) {
    const { edges, values, nodes, lines } = way;
    for (let i = 0; i < edges.length; i++) {
      const now = dom[edges[i]];
      if (now !== OPEN && now !== values[i]) return false;
    }
    // No node may end up with three segments.
    for (let k = 0; k < nodes.length; k++) {
      const mine = lines[k];
      let extra = 0;
      for (let i = 0; i < mine.length; i++) if (dom[mine[i]] === OPEN) extra += 1;
      if (extra > 0 && degree(dom, nodes[k]) + extra > 2) return false;
    }
    return true;
  }

  const live = []; // the ways of one pearl that still fit; reused

  // Fills `live` for one pearl and returns how many there are.
  function fitting(dom, ways) {
    let count = 0;
    for (let i = 0; i < ways.length; i++) if (fits(dom, ways[i])) live[count++] = ways[i];
    return count;
  }

  function local(dom) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let n = 0; n < N; n++) {
        const edges = around[n];
        let on = 0;
        let open = 0;
        for (let i = 0; i < edges.length; i++) {
          if (dom[edges[i]] === LINE) on += 1;
          else if (dom[edges[i]] === OPEN) open += 1;
        }
        if (on > 2 || (on === 1 && open === 0)) return false;
        if (open === 0) continue;
        let value = OPEN;
        if (on === 2) value = NONE;
        else if (open === 1) value = on === 1 ? LINE : NONE;
        if (value === OPEN) continue;
        for (let i = 0; i < edges.length; i++) if (dom[edges[i]] === OPEN) dom[edges[i]] = value;
        changed = true;
      }
      for (let p = 0; p < pearlWays.length; p++) {
        const count = fitting(dom, pearlWays[p]);
        if (count === 0) return false;
        // Whatever every remaining way agrees on is certain.
        const { edges, values } = live[0];
        for (let i = 0; i < edges.length; i++) {
          if (dom[edges[i]] !== OPEN) continue;
          let agreed = true;
          for (let j = 1; agreed && j < count; j++) agreed = live[j].gives[edges[i]] === values[i];
          if (agreed) {
            dom[edges[i]] = values[i];
            changed = true;
          }
        }
      }
    }
    return true;
  }

  // Edges whose removal would disconnect the not-ruled-out graph: no loop can
  // use them. Also labels each node with its connected part once they are gone.
  function deadEnds(dom) {
    const seen = new Int32Array(N).fill(-1);
    const low = new Int32Array(N);
    const out = [];
    let time = 0;
    const visit = (n, via) => {
      seen[n] = low[n] = time++;
      for (const s of inc[n]) {
        if (s.edge === via || dom[s.edge] === NONE) continue;
        if (seen[s.to] === -1) {
          visit(s.to, s.edge);
          if (low[s.to] < low[n]) low[n] = low[s.to];
          if (low[s.to] > seen[n]) out.push(s.edge);
        } else if (seen[s.to] < low[n]) {
          low[n] = seen[s.to];
        }
      }
    };
    for (let n = 0; n < N; n++) if (seen[n] === -1) visit(n, -1);
    return out;
  }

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
    // Would a loop through the group of `root` hold every line and pearl?
    const complete = (root) => {
      for (let e = 0; e < E; e++) if (dom[e] === LINE && find(ends[e][0]) !== root) return false;
      return pearlNodes.every((p) => degree(dom, p) > 0 && find(p) === root);
    };
    if (closed.length > 0) {
      // A loop exists: it must be the whole answer.
      if (closed.length > 1 || !complete(find(ends[closed[0]][0]))) return null;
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
      if (root === find(ends[e][1]) && !complete(root)) {
        dom[e] = NONE;
        changed = true;
      }
    }
    for (const e of deadEnds(dom)) {
      if (dom[e] === LINE) return null;
      dom[e] = NONE;
      changed = true;
    }
    // Every pearl and every line must be in the same connected part.
    const part = parts(dom);
    let home = -1;
    const same = (n) => {
      if (home === -1) home = part[n];
      return part[n] === home;
    };
    if (!pearlNodes.every(same)) return null;
    for (let e = 0; e < E; e++) if (dom[e] === LINE && !same(ends[e][0])) return null;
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

  // The edge to guess next: extend a loose end with the fewest options, else
  // settle a pearl with the fewest ways left, else any open edge. -1 if none.
  function branchEdge(dom) {
    let pick = -1;
    let best = Infinity;
    for (let n = 0; n < N; n++) {
      if (degree(dom, n) !== 1) continue;
      let open = 0;
      let edge = -1;
      for (const s of inc[n]) {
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
    for (const ways of pearlWays) {
      const count = fitting(dom, ways);
      if (count >= best) continue;
      const guess = live[0].edges.find((edge) => dom[edge] === OPEN);
      if (guess !== undefined) {
        best = count;
        pick = guess;
      }
    }
    return pick !== -1 ? pick : dom.indexOf(OPEN);
  }

  const segment = (e) => ({ a: ids[ends[e][0]], b: ids[ends[e][1]] });

  return { edgeCount: E, segment, local, whole, propagate, branchEdge };
}

export function solve(puzzle, options = {}) {
  const nodeBudget = options.nodeBudget === undefined ? DEFAULT_NODE_BUDGET : options.nodeBudget;
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) {
    throw new RangeError('nodeBudget must be a positive integer');
  }
  // Test-only: lets a test build a solver that stops early and prove the
  // agreement test notices. Real callers leave it alone.
  const solutionLimit = options._solutionLimit === undefined ? 2 : options._solutionLimit;

  if (validate(puzzle, options.topology).length > 0) {
    return { count: null, status: 'indeterminate', nodes: 0, depth: 0, reason: 'invalid-puzzle' };
  }

  const model = createModel(puzzle, options.topology || topologyFor(puzzle.topology));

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

  search(new Uint8Array(model.edgeCount), 0);

  if (aborted) return { count: null, status: 'indeterminate', nodes, depth, reason: 'node-budget' };
  if (found === 0) return { count: 0, status: 'decided', nodes, depth };
  return { count: found === 1 ? 1 : 'many', status: 'decided', nodes, depth, solution: first };
}
