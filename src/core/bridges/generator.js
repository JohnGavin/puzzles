// Seeded Bridges puzzle generator (our own). Pure: no DOM, no Three.js, no
// clock. The same (size, difficulty, seed) gives the same puzzle.
//
// Each attempt grows a random solution (islands joined by bridges, never two
// islands in orthogonally neighbouring cells), takes the island numbers from it,
// and keeps the result only when the solver DECIDES there is exactly one
// solution and the reasoning tier matches the difficulty. An indeterminate
// solver answer is a rejection.

import { mulberry32 } from '../rng.js';
import { solve } from './solver.js';
import { reasoningTier, TIERS } from './difficulty.js';
import { FORMAT_VERSION, GENRE, MAX_SEED } from '../format.js';
import { eligiblePairs } from './rules.js';

export const GENERATOR_VERSION = 'bridges-gen-1';
export const NODE_BUDGET = 2000;
export const MAX_ATTEMPTS = 3000;

// Island count range per board size.
const ISLANDS = { 5: [7, 10], 7: [12, 17], 9: [19, 27], 11: [28, 38] };

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// One random solved board, or null when it came out too sparse.
export function randomLayout(rng, size) {
  const int = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  const [min, max] = ISLANDS[size];
  const target = int(min, max);
  const pDouble = 0.2 + rng() * 0.3;
  const pExtra = 0.15 + rng() * 0.5;

  const used = new Uint8Array(size * size); // 1 island, 2 bridge
  const at = (x, y) => y * size + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < size && y < size;
  const crowded = (x, y) => DIRS.some(([dx, dy]) => inside(x + dx, y + dy) && used[at(x + dx, y + dy)] === 1);

  const islands = [];
  const bridged = [];
  const addIsland = (x, y) => {
    used[at(x, y)] = 1;
    islands.push({ x, y, n: 0 });
    return islands[islands.length - 1];
  };
  const join = (p, q) => {
    const count = rng() < pDouble ? 2 : 1;
    p.n += count;
    q.n += count;
    for (let x = Math.min(p.x, q.x), y = Math.min(p.y, q.y); ; ) {
      if (used[at(x, y)] === 0) used[at(x, y)] = 2;
      if (x < Math.max(p.x, q.x)) x += 1;
      else if (y < Math.max(p.y, q.y)) y += 1;
      else break;
    }
    bridged.push([p, q]);
  };

  addIsland(int(0, size - 1), int(0, size - 1));
  for (let tries = 0; islands.length < target && tries < 40 * target; tries++) {
    const from = islands[int(0, islands.length - 1)];
    const [dx, dy] = DIRS[int(0, 3)];
    const spots = [];
    for (let d = 1; ; d++) {
      const x = from.x + d * dx;
      const y = from.y + d * dy;
      if (!inside(x, y) || used[at(x, y)] !== 0) break;
      if (d >= 2 && !crowded(x, y)) spots.push([x, y]);
    }
    if (spots.length === 0) continue;
    const [x, y] = spots[int(0, spots.length - 1)];
    join(from, addIsland(x, y));
  }
  if (islands.length < min) return null;

  // Extra bridges between islands that are already next to each other in a line
  // with a free path, so the solution has loops.
  const ordered = [...islands].sort((p, q) => p.y - q.y || p.x - q.x);
  const shape = { islands: ordered };
  for (const { a, b } of eligiblePairs(shape)) {
    const p = ordered[a];
    const q = ordered[b];
    if (bridged.some(([s, t]) => (s === p && t === q) || (s === q && t === p))) continue;
    let free = true;
    const dx = Math.sign(q.x - p.x);
    const dy = Math.sign(q.y - p.y);
    for (let x = p.x + dx, y = p.y + dy; x !== q.x || y !== q.y; x += dx, y += dy) {
      if (used[at(x, y)] !== 0) free = false;
    }
    if (free && rng() < pExtra) join(p, q);
  }
  return ordered.map(({ x, y, n }) => ({ x, y, n }));
}

// What the player sees: two puzzles with the same signature are the same puzzle,
// whatever seed made them.
export function signature(puzzle) {
  const islands = puzzle.islands.map((i) => `${i.x},${i.y},${i.n}`).sort();
  return `${puzzle.width}x${puzzle.height}:${islands.join(';')}`;
}

// Like generate(), but never returns a layout whose signature is in `avoid`:
// it moves on to the next seed instead.
export function generateFresh({ size, difficulty, seed }, avoid = [], { maxSeeds = 50, make = generate } = {}) {
  const seen = new Set(avoid);
  let s = seed >>> 0;
  for (let k = 0; k < maxSeeds; k++, s = (s + 1) >>> 0) {
    const r = make({ size, difficulty, seed: s });
    if (r.ok && !seen.has(signature(r.puzzle))) return r;
  }
  return { ok: false, reason: 'no-fresh-puzzle' };
}

// Returns {ok: true, puzzle, tier, attempts} or {ok: false, reason, attempts}.
export function generate({ size, difficulty, seed }, { maxAttempts = MAX_ATTEMPTS } = {}) {
  if (!Object.hasOwn(ISLANDS, size)) throw new RangeError(`unsupported size ${size}`);
  if (!Object.hasOwn(TIERS, difficulty)) throw new RangeError(`unsupported difficulty ${difficulty}`);
  if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) throw new RangeError('seed must be a uint32');
  const wanted = TIERS[difficulty];
  // Mix the level into the seed so one seed does not give related boards.
  const mix = Math.imul(seed ^ (size * 0x9e3779b1) ^ (Object.keys(TIERS).indexOf(difficulty) * 0x85ebca6b), 0x2545f491);
  const rng = mulberry32(mix);
  for (let attempts = 1; attempts <= maxAttempts; attempts++) {
    const islands = randomLayout(rng, size);
    if (islands === null) continue;
    const puzzle = {
      version: FORMAT_VERSION,
      genre: GENRE,
      width: size,
      height: size,
      islands,
      seed,
      generator_version: GENERATOR_VERSION,
    };
    const tier = reasoningTier(puzzle);
    if (!wanted.includes(tier)) continue;
    const proof = solve(puzzle, { nodeBudget: NODE_BUDGET });
    if (proof.status !== 'decided' || proof.count !== 1) continue;
    return { ok: true, puzzle, tier, attempts };
  }
  return { ok: false, reason: 'no-puzzle-found', attempts: maxAttempts };
}
