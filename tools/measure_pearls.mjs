// Measures the Pearls solver on seeded boards. MEASUREMENT ONLY: it writes no
// puzzle and is not the generator (that is M5). Node counts are the same on any
// machine; times are not.
//
//   node tools/measure_pearls.mjs [sizes, default 5,7,9,11] [boards per size, default 20]
//
// Each board starts as the outline of a random tree of cells (one long loop),
// with every pearl that is true of it. Three kinds of puzzle are solved:
//   drawn   that loop as it is (at larger sizes these have many solutions)
//   unique  the loop nudged, one cell at a time, until deduction alone settles
//           every edge (the loop must still visit 40% of the board)
//   pruned  `unique`, with pearls removed one at a time while the answer stays
//           unique (the sparse, hard end)

import { performance } from 'node:perf_hooks';
import { mulberry32 } from '../src/core/rng.js';
import { squareTopology } from '../src/core/topology.js';
import { check } from '../src/core/pearls/rules.js';
import { solve, createModel, OPEN, DEFAULT_NODE_BUDGET } from '../src/core/pearls/solver.js';
import { reasoningTier } from '../src/core/pearls/difficulty.js';

// The outline of a set of unit squares, or null unless it is one simple loop.
function outline(cells, w) {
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
function treeCells(size, rng) {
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

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const max = (list) => list.reduce((a, b) => Math.max(a, b), 0);

// The puzzle carrying every pearl that is true of the outline of `cells`, or
// null when that outline is not one loop visiting 40% of the board.
function puzzleFrom(cells, size, topology, seed) {
  const loop = cells.size > 0 ? outline(cells, size) : null;
  if (!loop || loop.length < 0.4 * size * size) return null;
  const puzzle = { version: 1, genre: 'pearls', topology: { kind: 'square', w: size, h: size }, pearls: [], seed, generator_version: 'measure' };
  const pearls = [];
  for (const node of topology.nodes()) {
    for (const colour of ['white', 'black']) {
      const pearl = { node, colour };
      if (check({ ...puzzle, pearls: [pearl] }, loop).status === 'solved') pearls.push(pearl);
    }
  }
  return pearls.length > 0 ? { ...puzzle, pearls } : null;
}

// Toggle cells, keeping every change that leaves no more edges open.
function nudge(cells, size, topology, seed, rng) {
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

const sizes = (process.argv[2] ?? '5,7,9,11').split(',').map(Number);
const boards = Number(process.argv[3] ?? 20);

process.stdout.write(`node budget ${DEFAULT_NODE_BUDGET}, ${boards} boards per size\n`);
process.stdout.write('| size | puzzles | runs | 1 / many / indeterminate | nodes median, max | depth max | ms median, max | pearls median | tiers 1/2/3/4 |\n');
process.stdout.write('|---|---|---|---|---|---|---|---|---|\n');

for (const size of sizes) {
  const topology = squareTopology(size, size);
  const rows = { drawn: [], unique: [], pruned: [] };
  const run = (name, puzzle) => {
    const t = performance.now();
    const r = solve(puzzle);
    const ms = performance.now() - t;
    rows[name].push({ ...r, ms, pearls: puzzle.pearls.length, tier: r.count === 1 ? reasoningTier(puzzle) : null });
  };
  for (let seed = 1; seed <= boards; seed++) {
    const rng = mulberry32(seed * 1000 + size);
    const cells = treeCells(size, rng);
    const drawn = puzzleFrom(cells, size, topology, seed);
    if (drawn) run('drawn', drawn);
    const unique = nudge(cells, size, topology, seed, rng);
    if (!unique) continue;
    run('unique', unique);
    let kept = unique.pearls;
    const order = unique.pearls.map((pearl) => [rng(), pearl]).sort((a, b) => a[0] - b[0]);
    for (const [, pearl] of order) {
      const fewer = kept.filter((p) => p !== pearl);
      if (fewer.length > 0 && solve({ ...unique, pearls: fewer }).count === 1) kept = fewer;
    }
    run('pruned', { ...unique, pearls: kept });
  }
  for (const [name, list] of Object.entries(rows)) {
    if (list.length === 0) continue;
    const of = (v) => list.filter((r) => r.count === v).length;
    const tiers = [1, 2, 3, 4].map((t) => list.filter((r) => r.tier === t).length).join('/');
    const nodes = list.map((r) => r.nodes);
    const ms = list.map((r) => r.ms);
    process.stdout.write(
      `| ${size}x${size} | ${name} | ${list.length} | ${of(1)} / ${of('many')} / ${of(null)} | ${median(nodes)}, ${max(nodes)} | ${max(list.map((r) => r.depth))} | ${median(ms).toFixed(1)}, ${max(ms).toFixed(1)} | ${median(list.map((r) => r.pearls))} | ${tiers} |\n`,
    );
  }
}
