// Seeded random loops and the boards they give, shared by the measurement and
// the pool generator. Our own code. No clock: the same rng gives the same result.

import { createModel, OPEN } from '../src/core/pearls/solver.js';

// The outline of a set of unit squares, or null unless it is one simple loop.
export function outline(cells, w) {
  const edges = new Map();
  for (const cell of cells) {
    const x = cell % (w - 1);
    const y = Math.floor(cell / (w - 1));
    const corners = [`${x},${y}`, `${x + 1},${y}`, `${x + 1},${y + 1}`, `${x},${y + 1}`];
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % 4];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, { a, b });
    });
  }
  const links = new Map();
  for (const { a, b } of edges.values()) {
    for (const [p, q] of [[a, b], [b, a]]) {
      if (!links.has(p)) links.set(p, []);
      links.get(p).push(q);
    }
  }
  if ([...links.values()].some((l) => l.length !== 2)) return null;
  const start = links.keys().next().value;
  let [prev, here, steps] = [null, start, 0];
  do {
    const [p, q] = links.get(here);
    [prev, here] = [here, p === prev ? q : p];
    steps += 1;
  } while (here !== start);
  return steps === links.size ? [...edges.values()] : null;
}

// Grows a tree of cells (each new cell touches exactly one other) until none
// fits, so the outline is one long loop that visits most of the board.
export function treeCells(size, rng) {
  const side = size - 1;
  const int = (n) => Math.floor(rng() * n);
  const cells = new Set([int(side * side)]);
  const around = (cell) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => [(cell % side) + dx, Math.floor(cell / side) + dy])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < side && y < side)
      .map(([x, y]) => y * side + x);
  for (;;) {
    const open = [];
    for (let c = 0; c < side * side; c++) {
      if (!cells.has(c) && around(c).filter((n) => cells.has(n)).length === 1) open.push(c);
    }
    let added = false;
    while (open.length > 0 && !added) {
      const next = open.splice(int(open.length), 1)[0];
      cells.add(next);
      if (outline(cells, size)) added = true;
      else cells.delete(next);
    }
    if (!added) return cells;
  }
}

// Every pearl that is true of `loop` (the segments of one simple closed loop),
// in node order. It gives the same answer as asking rules.check about each node
// and colour in turn (test/pearls_loops.test.js holds it to that), but in one
// pass: check() validates the puzzle and rebuilds the board on every call.
export function truePearls(loop, topology) {
  const links = new Map(); // node -> its two neighbours on the loop
  for (const { a, b } of loop) {
    for (const [p, q] of [[a, b], [b, a]]) {
      if (!links.has(p)) links.set(p, []);
      links.get(p).push(q);
    }
  }
  const straight = new Map();
  for (const [node, [a, b]] of links) straight.set(node, topology.isStraight(a, node, b));
  const pearls = [];
  for (const node of topology.nodes()) {
    const next = links.get(node);
    if (!next) continue;
    const [a, b] = next;
    if (straight.get(node)) {
      // White: straight here, and a turn just before or just after.
      if (!straight.get(a) || !straight.get(b)) pearls.push({ node, colour: 'white' });
    } else if (straight.get(a) && straight.get(b)) {
      // Black: a turn here, and both arms go on straight. An arm that is
      // straight at the next node necessarily goes on away from this one.
      pearls.push({ node, colour: 'black' });
    }
  }
  return pearls;
}

// The board carrying every pearl that is true of the outline of `cells`, or
// null when that outline is not one loop visiting 40% of the cells.
export function puzzleFrom(cells, size, topology, seed) {
  const loop = cells.size > 0 ? outline(cells, size) : null;
  if (!loop || loop.length < 0.4 * size * size) return null;
  const pearls = truePearls(loop, topology);
  if (pearls.length === 0) return null;
  return { version: 1, genre: 'pearls', topology: { kind: 'square', w: size, h: size }, pearls, seed, generator_version: 'measure' };
}

// Toggle cells, keeping every change that leaves no more edges open. Returns a
// puzzle that deduction alone settles, or null.
export function nudge(cells, size, topology, seed, rng) {
  const open = (puzzle) => {
    const model = createModel(puzzle, topology);
    const dom = new Uint8Array(model.edgeCount);
    model.propagate(dom);
    return dom.filter((v) => v === OPEN).length;
  };
  let best = puzzleFrom(cells, size, topology, seed);
  let left = best ? open(best) : Infinity;
  for (let step = 0; step < 3000 && left > 0; step++) {
    const next = new Set(cells);
    const cell = Math.floor(rng() * (size - 1) * (size - 1));
    if (!next.delete(cell)) next.add(cell);
    const puzzle = puzzleFrom(next, size, topology, seed);
    if (!puzzle) continue;
    const count = open(puzzle);
    if (count > left) continue;
    [cells, best, left] = [next, puzzle, count];
  }
  return left === 0 ? best : null;
}

// Removes pearls one at a time, in a seeded order, while keep(puzzle) holds.
export function prune(puzzle, rng, keep) {
  let kept = puzzle.pearls;
  const order = puzzle.pearls.map((pearl) => [rng(), pearl]).sort((a, b) => a[0] - b[0]);
  for (const [, pearl] of order) {
    const fewer = kept.filter((p) => p !== pearl);
    if (fewer.length > 0 && keep({ ...puzzle, pearls: fewer })) kept = fewer;
  }
  return { ...puzzle, pearls: kept };
}
