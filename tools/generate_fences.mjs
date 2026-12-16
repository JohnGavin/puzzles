// Writes the committed Fences pool (data/fences_pool.json). Our own seeded
// generator: nothing published is used. No clock and no Math.random decide
// anything, so the same code writes the same bytes on any machine.
//
//   node tools/generate_fences.mjs            write the pool
//   node tools/generate_fences.mjs --check    exit 1 if the committed pool differs
//
// For each size and difficulty, seeds 1, 2, 3, ... are tried until PER_LEVEL
// boards are found or MAX_SEEDS seeds are used up. One seed:
//   1  a random single loop on the dot grid (the outline of a random set of
//      cells, fences_loops.mjs), with every cell's clue read off it; dropped
//      unless the solver DECIDES it has exactly one solution
//   2  clues removed one at a time, in a seeded order, while the board stays
//      within the wanted reasoning tier (easy, medium, hard), or stays unique
//      (expert)
//   3  kept only when the solver DECIDES one solution and difficultyLabel() is
//      exactly the wanted name, and the board is not a repeat

import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mulberry32 } from '../src/core/rng.js';
import { serialise } from '../src/core/fences/format.js';
import { solve } from '../src/core/fences/solver.js';
import { reasoningTier, difficultyLabel, TIER_LABELS } from '../src/core/fences/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolKey, signature } from '../src/core/fences/pool.js';
import { outline, growRegion, cluesOfLoop, prune } from './fences_loops.mjs';

export const GENERATOR_VERSION = 'fences-pool-1';
export const PER_LEVEL = 5;
// The most seeds tried for one level before it is reported as not producible.
export const MAX_SEEDS = 400;
// Search nodes the expert filter may spend deciding one board; a board it cannot
// decide within this is dropped (a node budget, never the clock).
export const SEARCH_NODES = 10000;
export const POOL_PATH = fileURLToPath(new URL('../data/fences_pool.json', import.meta.url));

const tierOf = (difficulty) => Number(Object.keys(TIER_LABELS).find((t) => TIER_LABELS[t] === difficulty));

// The board of one seed, or null when that seed does not give this difficulty.
export function candidate(size, difficulty, seed) {
  const tier = tierOf(difficulty);
  const rng = mulberry32(Math.imul(seed ^ Math.imul(size, 0x9e3779b1) ^ Math.imul(tier, 0x85ebca6b), 0x2545f491));
  const share = 0.45 + 0.3 * rng();
  const snaky = 0.4 + 0.6 * rng();
  const region = growRegion(size, size, rng, share, snaky);
  if (!region) return null;
  const loop = outline(region, size, size);
  if (!loop) return null;
  const full = {
    version: 1,
    genre: 'fences',
    width: size,
    height: size,
    clues: cluesOfLoop(loop, size, size),
    seed,
    generator_version: GENERATOR_VERSION,
  };
  // Every clue present, the board must already have one solution.
  if (solve(full).count !== 1) return null;
  const keep =
    tier === 4
      ? (p) => solve(p, { nodeBudget: SEARCH_NODES }).count === 1
      : (p) => {
          const t = reasoningTier(p, tier);
          return t !== null && t <= tier;
        };
  if (tier < 4 && !keep(full)) return null;
  const puzzle = prune(full, rng, keep);
  const proof = solve(puzzle);
  if (proof.status !== 'decided' || proof.count !== 1) return null;
  return difficultyLabel(puzzle) === difficulty ? puzzle : null;
}

export function levelBoards(size, difficulty, { perLevel = PER_LEVEL, maxSeeds = MAX_SEEDS } = {}) {
  const out = [];
  const seen = new Set();
  for (let seed = 1; seed <= maxSeeds && out.length < perLevel; seed++) {
    const puzzle = candidate(size, difficulty, seed);
    if (!puzzle || seen.has(signature(puzzle))) continue;
    seen.add(signature(puzzle));
    out.push(puzzle);
  }
  return out;
}

// The pool file's text. report(size, difficulty, count, ms) is for progress only.
export function buildPoolText(report = () => {}) {
  const rows = [];
  for (const size of POOL_SIZES) {
    for (const difficulty of POOL_LEVELS) {
      const t = performance.now();
      const list = levelBoards(size, difficulty);
      report(size, difficulty, list, performance.now() - t);
      // serialise() validates; one board per line keeps the file small.
      const lines = list.map((p) => `      ${JSON.stringify(JSON.parse(serialise(p)))}`);
      const body = lines.length > 0 ? `[\n${lines.join(',\n')}\n    ]` : '[]';
      rows.push(`    ${JSON.stringify(poolKey({ size, difficulty }))}: ${body}`);
    }
  }
  return `{\n  "version": 1,\n  "generator_version": ${JSON.stringify(GENERATOR_VERSION)},\n  "levels": {\n${rows.join(',\n')}\n  }\n}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    process.stderr.write('usage: node tools/generate_fences.mjs [--check]\n');
    process.exit(2);
  }
  const start = performance.now();
  const text = buildPoolText((size, difficulty, list, ms) => {
    const last = Math.max(0, ...list.map((p) => p.seed));
    process.stderr.write(
      `PROGRESS: ${size}x${size} ${difficulty}: ${list.length} boards (last seed ${last}) in ${(ms / 1000).toFixed(2)} s\n`,
    );
  });
  process.stderr.write(`PROGRESS: total ${((performance.now() - start) / 1000).toFixed(1)} s\n`);
  if (args[0] === '--check') {
    const same = readFileSync(POOL_PATH, 'utf8') === text;
    process.stdout.write(same ? 'pool is up to date\n' : 'pool differs from the generator output\n');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(POOL_PATH, text);
}
