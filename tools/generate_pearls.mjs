// Writes the committed Pearls pool (data/pearls_pool.json). Our own seeded
// generator: nothing published is used. No clock and no Math.random decide
// anything, so the same code writes the same bytes on any machine. The command
// line builds the levels in parallel, one worker thread each; a level does not
// depend on any other, and the file is assembled in a fixed order.
//
//   node tools/generate_pearls.mjs            write the pool
//   node tools/generate_pearls.mjs --check    exit 1 if the committed pool differs
//
// For each size and difficulty, seeds 1, 2, 3, ... are tried until PER_LEVEL
// boards are found or MAX_SEEDS seeds are used up. One seed:
//   1  a random loop, nudged until deduction alone settles it (pearls_loops.mjs)
//   2  pearls removed one at a time while the board stays within the wanted
//      reasoning tier (easy, medium, hard), or stays unique (expert)
//   3  kept only when the solver DECIDES one solution and difficultyLabel() is
//      exactly the wanted name

import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { mulberry32 } from '../src/core/rng.js';
import { squareTopology } from '../src/core/topology.js';
import { serialise } from '../src/core/pearls/format.js';
import { solve } from '../src/core/pearls/solver.js';
import { reasoningTier, difficultyLabel, TIER_LABELS } from '../src/core/pearls/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolKey, signature } from '../src/core/pearls/pool.js';
import { treeCells, nudge, prune } from './pearls_loops.mjs';

export const GENERATOR_VERSION = 'pearls-pool-1';
export const PER_LEVEL = 5;
// Only a rare level gets near this (5x5 expert); the others stop at PER_LEVEL.
export const MAX_SEEDS = 600;
export const POOL_PATH = fileURLToPath(new URL('../data/pearls_pool.json', import.meta.url));

const tierOf = (difficulty) => Number(Object.keys(TIER_LABELS).find((t) => TIER_LABELS[t] === difficulty));

// The puzzle of one seed, or null when that seed does not give this difficulty.
export function candidate(size, difficulty, seed) {
  const tier = tierOf(difficulty);
  const rng = mulberry32(Math.imul(seed ^ Math.imul(size, 0x9e3779b1) ^ Math.imul(tier, 0x85ebca6b), 0x2545f491));
  const topology = squareTopology(size, size);
  const full = nudge(treeCells(size, rng), size, topology, seed, rng);
  if (!full) return null;
  const keep =
    tier === 4
      ? (p) => solve(p).count === 1
      : (p) => {
          const t = reasoningTier(p, topology, tier);
          return t !== null && t <= tier;
        };
  const puzzle = { ...prune(full, rng, keep), generator_version: GENERATOR_VERSION };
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

const LEVELS = POOL_SIZES.flatMap((size) => POOL_LEVELS.map((difficulty) => ({ size, difficulty })));

// The pool file's text, given the boards of every level.
export function poolText(boardsOf) {
  const rows = LEVELS.map((level) => {
    // serialise() validates; one board per line keeps the file small.
    const lines = boardsOf(level).map((p) => `      ${JSON.stringify(JSON.parse(serialise(p)))}`);
    const body = lines.length > 0 ? `[\n${lines.join(',\n')}\n    ]` : '[]';
    return `    ${JSON.stringify(poolKey(level))}: ${body}`;
  });
  return `{\n  "version": 1,\n  "generator_version": ${JSON.stringify(GENERATOR_VERSION)},\n  "levels": {\n${rows.join(',\n')}\n  }\n}\n`;
}

// One level in its own thread. Rejects unless the thread sends its boards.
function levelInWorker(level) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { pearlsLevel: level } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => reject(new Error(`worker for ${poolKey(level)} stopped with code ${code} and no boards`)));
  });
}

// report(size, difficulty, count, ms) is for progress only.
export async function buildPoolText(report = () => {}, jobs = availableParallelism()) {
  const boards = new Map();
  // Larger boards first: they take longest.
  const waiting = [...LEVELS];
  const run = async () => {
    while (waiting.length > 0) {
      const level = waiting.pop();
      const t = performance.now();
      const list = await levelInWorker(level);
      boards.set(poolKey(level), list);
      report(level.size, level.difficulty, list.length, performance.now() - t);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, LEVELS.length)) }, run));
  return poolText((level) => boards.get(poolKey(level)));
}

if (!isMainThread && workerData?.pearlsLevel) {
  const { size, difficulty } = workerData.pearlsLevel;
  parentPort.postMessage(levelBoards(size, difficulty));
} else if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    process.stderr.write('usage: node tools/generate_pearls.mjs [--check]\n');
    process.exit(2);
  }
  const start = performance.now();
  let text;
  try {
    text = await buildPoolText((size, difficulty, count, ms) => {
      process.stderr.write(`PROGRESS: ${size}x${size} ${difficulty}: ${count} boards in ${(ms / 1000).toFixed(2)} s\n`);
    });
  } catch (error) {
    // Not the same as "the pool differs" (1): nothing was compared or written.
    process.stderr.write(`ERROR: the pool could not be built: ${error.stack}\n`);
    process.exit(3);
  }
  process.stderr.write(`PROGRESS: total ${((performance.now() - start) / 1000).toFixed(1)} s\n`);
  if (args[0] === '--check') {
    const same = readFileSync(POOL_PATH, 'utf8') === text;
    process.stdout.write(same ? 'pool is up to date\n' : 'pool differs from the generator output\n');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(POOL_PATH, text);
}
