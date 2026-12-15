// Writes the committed Bridges pool (data/bridges_pool.json). Our own seeded
// generator (src/core/bridges/generator.js): nothing published is used. No
// clock and no Math.random decide anything, so the same code writes the same
// bytes on any machine.
//
//   node tools/generate_bridges.mjs            write the pool
//   node tools/generate_bridges.mjs --check    exit 1 if the committed pool differs
//
// For each size and difficulty, seeds 1, 2, 3, ... are tried until PER_LEVEL
// different boards are found or MAX_SEEDS seeds are used up. One seed is kept
// only when the solver DECIDES exactly one solution (within a node budget, never
// a time limit) and difficultyLabel() is exactly the wanted name.

import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serialise } from '../src/core/format.js';
import { generate, NODE_BUDGET } from '../src/core/bridges/generator.js';
import { solve } from '../src/core/bridges/solver.js';
import { difficultyLabel } from '../src/core/bridges/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolKey, signature } from '../src/core/bridges/pool.js';

export const GENERATOR_VERSION = 'bridges-pool-1';
export const PER_LEVEL = 5;
export const MAX_SEEDS = 200;
export const POOL_PATH = fileURLToPath(new URL('../data/bridges_pool.json', import.meta.url));

// The puzzle of one seed, or null when that seed does not give this difficulty
// with a proven single solution. `make` is for tests only.
export function candidate(size, difficulty, seed, make = generate) {
  const r = make({ size, difficulty, seed });
  if (!r.ok) return null;
  const proof = solve(r.puzzle, { nodeBudget: NODE_BUDGET });
  if (proof.status !== 'decided' || proof.count !== 1) return null;
  return difficultyLabel(r.puzzle) === difficulty ? r.puzzle : null;
}

export function levelBoards(size, difficulty, { perLevel = PER_LEVEL, maxSeeds = MAX_SEEDS, make = generate } = {}) {
  const out = [];
  const seen = new Set();
  for (let seed = 1; seed <= maxSeeds && out.length < perLevel; seed++) {
    const found = candidate(size, difficulty, seed, make);
    if (!found || seen.has(signature(found))) continue;
    seen.add(signature(found));
    out.push(found);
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
      report(size, difficulty, list.length, performance.now() - t);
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
    process.stderr.write('usage: node tools/generate_bridges.mjs [--check]\n');
    process.exit(2);
  }
  const start = performance.now();
  const text = buildPoolText((size, difficulty, count, ms) => {
    process.stderr.write(`PROGRESS: ${size}x${size} ${difficulty}: ${count} boards in ${(ms / 1000).toFixed(2)} s\n`);
  });
  process.stderr.write(`PROGRESS: total ${((performance.now() - start) / 1000).toFixed(1)} s\n`);
  if (args[0] === '--check') {
    const same = readFileSync(POOL_PATH, 'utf8') === text;
    process.stdout.write(same ? 'pool is up to date\n' : 'pool differs from the generator output\n');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(POOL_PATH, text);
}
