// Seeded random instance maker for each genre but Shapes, for the solver cross-checks.
//
// There is NO uniqueness filter: instances may have 0, 1 or many solutions.
// Same seed (and options) gives byte-identical output.
//
//   node tools/random_instance.mjs <seed> [bridges|pearls|fences|lamps]   prints the puzzle JSON
//
// Bridges modes (the default 'mixed' picks one per instance from the seed):
//   'derived'  grow a random legal set of bridges, take each island's number
//              from it, sometimes nudge one number (reaches counts 1, many, 0)
//   'random'   independent random numbers (mostly reaches count 0)

import { pathToFileURL } from 'node:url';
import { serialise } from '../src/core/format.js';
import { mulberry32 } from '../src/core/rng.js';
import { check, eligiblePairs } from '../src/core/bridges/rules.js';
import { serialise as serialisePearls } from '../src/core/pearls/format.js';
import { check as checkPearls } from '../src/core/pearls/rules.js';
import { serialise as serialiseFences, cellSides } from '../src/core/fences/format.js';
import { serialise as serialiseLamps, boardOf } from '../src/core/lamps/format.js';
import { squareTopology } from '../src/core/topology.js';

export const GENERATOR_VERSION = 'random-instance-1';

export { mulberry32 };

export function randomInstance(seed, options = {}) {
  const maxPairs = options.maxPairs ?? 8;
  const rng = mulberry32(seed);
  const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  const mode = options.mode ?? (rng() < 0.85 ? 'derived' : 'random');

  for (;;) {
    const width = int(3, 5);
    const height = int(3, 5);
    const count = Math.min(int(3, 6), width * height);
    const cells = new Set();
    while (cells.size < count) cells.add(int(0, height - 1) * width + int(0, width - 1));
    const sorted = [...cells].sort((p, q) => p - q);
    const islands = sorted.map((c) => ({ x: c % width, y: Math.floor(c / width), n: 1 }));
    const puzzle = { version: 1, genre: 'bridges', width, height, islands, seed, generator_version: GENERATOR_VERSION };
    const pairs = eligiblePairs(puzzle);
    if (pairs.length > maxPairs) continue;

    if (mode === 'random') {
      for (const island of islands) island.n = int(1, 4);
    } else {
      const state = [];
      const order = pairs.map((p) => p);
      for (let i = order.length - 1; i > 0; i--) {
        const j = int(0, i);
        [order[i], order[j]] = [order[j], order[i]];
      }
      // First pass: join separate groups (a random spanning forest). Second
      // pass: extra bridges at random. Crossing bridges are never added.
      const parent = islands.map((_, i) => i);
      const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      const tryAdd = (p) => {
        const bridge = { a: p.a, b: p.b, count: rng() < 0.35 ? 2 : 1 };
        const tried = check(puzzle, [...state, bridge]);
        if (tried.violations.some((v) => v.rule === 'H-R3')) return false;
        state.push(bridge);
        parent[find(p.a)] = find(p.b);
        return true;
      };
      const extra = [];
      for (const p of order) {
        if (find(p.a) !== find(p.b)) tryAdd(p);
        else extra.push(p);
      }
      for (const p of extra) if (rng() < 0.3) tryAdd(p);
      const totals = new Array(islands.length).fill(0);
      for (const br of state) {
        totals[br.a] += br.count;
        totals[br.b] += br.count;
      }
      islands.forEach((island, i) => {
        island.n = totals[i] > 0 ? totals[i] : int(1, 2);
      });
      if (rng() < 0.15) {
        const i = int(0, islands.length - 1);
        islands[i].n = Math.min(8, Math.max(1, islands[i].n + (rng() < 0.5 ? -1 : 1)));
      }
    }
    return puzzle;
  }
}

export function randomInstanceText(seed, options) {
  return serialise(randomInstance(seed, options));
}

// Pearls: draw one random loop, work out where a white or black pearl would be
// true of it, keep a random share of those, and sometimes add a stray pearl
// (which usually leaves no solution).
export const PEARLS_GENERATOR_VERSION = 'random-pearls-1';

// A self-avoiding random walk that closes into a loop, as segments; null when it
// traps itself.
function randomLoop(topology, int, rng) {
  const nodes = topology.nodes();
  const path = [nodes[int(0, nodes.length - 1)]];
  const used = new Set(path);
  for (;;) {
    const here = path[path.length - 1];
    const closes = path.length >= 4 && topology.edgeBetween(here, path[0]) !== null;
    const open = topology.neighbours(here).filter((n) => !used.has(n));
    if (closes && (open.length === 0 || rng() < 0.3)) {
      return path.map((a, i) => ({ a, b: path[(i + 1) % path.length] }));
    }
    if (open.length === 0) return null;
    const next = open[int(0, open.length - 1)];
    used.add(next);
    path.push(next);
  }
}

export function randomPearlsInstance(seed) {
  const rng = mulberry32(seed);
  const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  for (;;) {
    const w = int(3, 5);
    const h = int(3, 5);
    const topology = squareTopology(w, h);
    const loop = randomLoop(topology, int, rng);
    if (!loop) continue;
    const puzzle = {
      version: 1,
      genre: 'pearls',
      topology: { kind: 'square', w, h },
      pearls: [],
      seed,
      generator_version: PEARLS_GENERATOR_VERSION,
    };
    const legal = [];
    for (const node of topology.nodes()) {
      for (const colour of ['white', 'black']) {
        const pearl = { node, colour };
        if (checkPearls({ ...puzzle, pearls: [pearl] }, loop).status === 'solved') legal.push(pearl);
      }
    }
    if (legal.length === 0) continue;
    const share = 0.3 + 0.7 * rng();
    const pearls = legal.filter(() => rng() < share);
    if (pearls.length === 0) pearls.push(legal[int(0, legal.length - 1)]);
    if (rng() < 0.2) {
      const free = topology.nodes().filter((n) => !pearls.some((p) => p.node === n));
      if (free.length > 0) pearls.push({ node: free[int(0, free.length - 1)], colour: rng() < 0.5 ? 'white' : 'black' });
    }
    return { ...puzzle, pearls };
  }
}

export function randomPearlsInstanceText(seed) {
  return serialisePearls(randomPearlsInstance(seed));
}

// Fences: draw one random loop on the dots of a board of at most 4 x 4 cells,
// read every cell's clue off it, keep a random share of the clues, and sometimes
// change one clue (which usually leaves no solution). Few clues reach "many".
export const FENCES_GENERATOR_VERSION = 'random-fences-1';

export function randomFencesInstance(seed) {
  const rng = mulberry32(seed);
  const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  for (;;) {
    const width = int(2, 4);
    const height = int(2, 4);
    const topology = squareTopology(width + 1, height + 1);
    const loop = randomLoop(topology, int, rng);
    if (!loop) continue;
    const drawn = new Set(loop.map(({ a, b }) => topology.edgeBetween(a, b)));
    const all = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const n = cellSides(topology, x, y).filter((e) => drawn.has(e)).length;
        if (n <= 3) all.push({ cell: `${x},${y}`, n });
      }
    }
    if (all.length === 0) continue;
    const share = 0.3 + 0.7 * rng();
    let clues = all.filter(() => rng() < share);
    if (clues.length === 0) clues = [all[int(0, all.length - 1)]];
    if (rng() < 0.2) {
      const i = int(0, clues.length - 1);
      clues = clues.map((c, k) => (k === i ? { ...c, n: (c.n + int(1, 3)) % 4 } : c));
    }
    return { version: 1, genre: 'fences', width, height, clues, seed, generator_version: FENCES_GENERATOR_VERSION };
  }
}

export function randomFencesInstanceText(seed) {
  return serialiseFences(randomFencesInstance(seed));
}

// Lamps: scatter walls on a board of at most 4 x 4 cells, light it with random
// lamps, number some of the walls from them, and sometimes change one number
// (which usually leaves no solution). Few numbers reach "many".
export const LAMPS_GENERATOR_VERSION = 'random-lamps-1';

export function randomLampsInstance(seed) {
  const rng = mulberry32(seed);
  const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  for (;;) {
    const width = int(2, 4);
    const height = int(2, 4);
    const cells = [];
    const share = 0.1 + 0.4 * rng();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) if (rng() < share) cells.push(`${x},${y}`);
    }
    if (cells.length === width * height) continue;
    const board = boardOf({ width, height, walls: cells.map((cell) => ({ cell })) });
    const order = board.white.map((c) => [rng(), c]).sort((a, b) => a[0] - b[0]);
    const lit = new Set();
    const lamps = new Set();
    for (const [, cell] of order) {
      if (lit.has(cell)) continue;
      lamps.add(cell);
      for (const c of [cell, ...board.sight.get(cell)]) lit.add(c);
    }
    const numbered = 0.3 + 0.7 * rng();
    let walls = cells.map((cell) =>
      rng() < numbered ? { cell, n: board.beside.get(cell).filter((c) => lamps.has(c)).length } : { cell },
    );
    if (walls.length > 0 && rng() < 0.2) {
      const i = int(0, walls.length - 1);
      walls = walls.map((w, k) => (k === i ? { cell: w.cell, n: ((w.n ?? 0) + int(1, 4)) % 5 } : w));
    }
    return { version: 1, genre: 'lamps', width, height, walls, seed, generator_version: LAMPS_GENERATOR_VERSION };
  }
}

export function randomLampsInstanceText(seed) {
  return serialiseLamps(randomLampsInstance(seed));
}

const GENRES = ['bridges', 'pearls', 'fences', 'lamps'];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const seed = Number(process.argv[2]);
  const genre = process.argv[3] ?? 'bridges';
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295 || !GENRES.includes(genre)) {
    process.stderr.write('usage: node tools/random_instance.mjs <seed 0..4294967295> [bridges|pearls|fences|lamps]\n');
    process.exit(2);
  }
  const make = {
    bridges: randomInstanceText,
    pearls: randomPearlsInstanceText,
    fences: randomFencesInstanceText,
    lamps: randomLampsInstanceText,
  };
  const text = make[genre](seed);
  process.stdout.write(text);
}
