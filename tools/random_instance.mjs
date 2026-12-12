// Seeded random Bridges instance maker, for the solver cross-check.
//
// There is NO uniqueness filter: instances may have 0, 1 or many solutions.
// Same seed (and options) gives byte-identical output.
//
//   node tools/random_instance.mjs <seed>        prints the puzzle JSON
//
// Modes (the default 'mixed' picks one per instance from the seed):
//   'derived'  grow a random legal set of bridges, take each island's number
//              from it, sometimes nudge one number (reaches counts 1, many, 0)
//   'random'   independent random numbers (mostly reaches count 0)

import { pathToFileURL } from 'node:url';
import { serialise } from '../src/core/format.js';
import { check, eligiblePairs } from '../src/core/bridges/rules.js';

export const GENERATOR_VERSION = 'random-instance-1';

// mulberry32: small seeded PRNG, uint32 state.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const seed = Number(process.argv[2]);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
    process.stderr.write('usage: node tools/random_instance.mjs <seed 0..4294967295>\n');
    process.exit(2);
  }
  process.stdout.write(randomInstanceText(seed));
}
