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
import { solve, DEFAULT_NODE_BUDGET } from '../src/core/pearls/solver.js';
import { reasoningTier } from '../src/core/pearls/difficulty.js';
import { treeCells, puzzleFrom, nudge, prune } from './pearls_loops.mjs';

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const max = (list) => list.reduce((a, b) => Math.max(a, b), 0);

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
    run('pruned', prune(unique, rng, (p) => solve(p).count === 1));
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
