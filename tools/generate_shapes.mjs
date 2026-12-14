// Writes the committed Shapes pool (data/shapes_pool.json). Our own seeded
// generator: nothing published is used. No clock and no Math.random decide
// anything, so the same code writes the same bytes on any machine.
//
//   node tools/generate_shapes.mjs            write the pool
//   node tools/generate_shapes.mjs --check    exit 1 if the committed pool differs
//
// For each size and difficulty, seeds 1, 2, 3, ... are tried until PER_LEVEL
// boards are found or the level's work budget is spent (solver nodes and
// grading positions, never the clock). One seed:
//   1  the board is cut into random pieces (RECIPES says which sizes and how
//      stretched: mostly 2 to 5 squares, larger for easy boards of 6x6 up)
//   2  while the solver finds a second tiling, the pieces where the two differ,
//      and one neighbour, are cut again
//   3  easy and medium only: pieces round a square where the reasoning of that
//      level stalls are cut again, as long as it does not stall on more
//   4  kept only when the solver DECIDES one solution and the grading tier is
//      exactly the wanted one

import { readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mulberry32 } from '../src/core/rng.js';
import { textOf, validate, shapeOf } from '../src/core/shapes/format.js';
import { cellsAt } from '../src/core/shapes/rules.js';
import { solve } from '../src/core/shapes/solver.js';
import { reason, TIER_LABELS } from '../src/core/shapes/difficulty.js';
import { POOL_SIZES, POOL_LEVELS, poolKey, signature } from '../src/core/shapes/pool.js';

export const GENERATOR_VERSION = 'shapes-pool-1';
export const PER_LEVEL = 5;
export const POOL_PATH = fileURLToPath(new URL('../data/shapes_pool.json', import.meta.url));

const MIN_PIECE = 2;
const MAX_SAME = 2; // pieces of one shape
const MAX_SMALL = 2; // pieces of two squares
const REPAIRS = 60;
const EASE_STEPS = 600;
const SEARCH_NODES = 20000; // a board the solver cannot decide within this is dropped
export const LEVEL_BUDGET = 40e6; // work units per size and level
// Levels that yield slowly, but do yield.
const BUDGETS = { '7.expert': 120e6, '8.easy': 180e6, '8.medium': 120e6, '8.hard': 60e6, '8.expert': 150e6 };
export const budgetFor = (size, difficulty) => BUDGETS[`${size}.${difficulty}`] ?? LEVEL_BUDGET;

// bag: how often each piece size is aimed at; max: the largest piece. stretch:
// how often a piece grows outwards (long and crooked pieces have fewer
// positions, so more is forced).
const LONG = { bag: [4, 5, 5, 5, 5], max: 5, stretch: 0.8 };
const BIG = { bag: [4, 5, 5, 6], max: 6, stretch: 0.8 };
const MIXED = { bag: [2, 3, 4, 5, 5, 5], max: 5, stretch: 0.5 };
const SMALL = { bag: [2, 3, 3, 4, 5], max: 5, stretch: 0.7 };
export function recipeFor(size, difficulty) {
  if (difficulty === 'easy') {
    if (size >= 7) return { bag: [6, 6, 7], max: 7, stretch: 0.9 };
    return size === 6 ? BIG : LONG;
  }
  if (difficulty === 'medium') return size === 8 ? BIG : LONG;
  if (difficulty === 'hard' && size === 8) return LONG;
  // Small pieces give up too slowly at 7x7 and 8x8.
  return difficulty === 'hard' || size >= 7 ? MIXED : SMALL;
}

const tierOf = (difficulty) => Number(Object.keys(TIER_LABELS).find((t) => TIER_LABELS[t] === difficulty));

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

function neighbours(size, cell) {
  const x = cell % size;
  const y = Math.floor(cell / size);
  const out = [];
  if (x > 0) out.push(cell - 1);
  if (x < size - 1) out.push(cell + 1);
  if (y > 0) out.push(cell - size);
  if (y < size - 1) out.push(cell + size);
  return out;
}

// The squares of `edge` that make the piece's box largest.
function outwards(size, piece, edge) {
  const reach = (cell) => {
    const xs = [...piece, cell].map((c) => c % size);
    const ys = [...piece, cell].map((c) => Math.floor(c / size));
    return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
  };
  const best = Math.max(...edge.map(reach));
  return edge.filter((c) => reach(c) === best);
}

// Cuts `region` (a set of squares) into pieces, or null when a single square
// is left over that no neighbouring piece has room for.
function cut(size, region, rng, recipe) {
  const free = new Set(region);
  const pieces = [];
  while (free.size > 0) {
    // Start at the most hemmed-in square, so fewer squares are stranded.
    let best = [];
    let degree = 5;
    for (const cell of free) {
      const d = neighbours(size, cell).filter((n) => free.has(n)).length;
      if (d < degree) [best, degree] = [[cell], d];
      else if (d === degree) best.push(cell);
    }
    const piece = [pick(rng, best)];
    free.delete(piece[0]);
    const want = Math.min(pick(rng, recipe.bag), recipe.max);
    while (piece.length < want) {
      const edge = piece.flatMap((c) => neighbours(size, c)).filter((c) => free.has(c));
      if (edge.length === 0) break;
      const next = rng() < recipe.stretch ? pick(rng, outwards(size, piece, edge)) : pick(rng, edge);
      piece.push(next);
      free.delete(next);
    }
    if (piece.length < MIN_PIECE) {
      const room = pieces.filter(
        (p) => p.length < recipe.max && p.some((c) => neighbours(size, c).includes(piece[0])),
      );
      if (room.length === 0) return null;
      pick(rng, room).push(piece[0]);
    } else pieces.push(piece);
  }
  return pieces;
}

const textFor = (size, cells) => textOf(cells.map((c) => [c % size, Math.floor(c / size)]));

function varied(size, pieces) {
  const same = new Map();
  for (const p of pieces) {
    const text = textFor(size, p);
    same.set(text, (same.get(text) ?? 0) + 1);
  }
  return [...same.values()].every((n) => n <= MAX_SAME) && pieces.filter((p) => p.length === 2).length <= MAX_SMALL;
}

// Taller and wider pieces first: the tray packs them in this order.
function toPuzzle(size, pieces, seed) {
  const texts = pieces.map((p) => textFor(size, p));
  texts.sort((a, b) => {
    const p = shapeOf(a);
    const q = shapeOf(b);
    return q.h - p.h || q.w - p.w || (a < b ? -1 : a > b ? 1 : 0);
  });
  return { version: 1, type: 'shapes', size, seed, generator_version: GENERATOR_VERSION, pieces: texts };
}

// The squares each shape covers in a solution, as text, for comparing tilings.
function covers(puzzle, state) {
  return state.map(([i, x, y]) => cellsAt(puzzle.size, puzzle.pieces[i], x, y).sort((a, b) => a - b));
}

function unique(puzzle, meter) {
  const r = solve(puzzle, { nodeBudget: SEARCH_NODES });
  meter.work += r.nodes * 10;
  return r;
}

function grade(puzzle, maxTier, meter) {
  const r = reason(puzzle, maxTier);
  meter.work += r.work;
  return r;
}

// The pieces that touch any of `group`, not counting the group itself.
const beside = (size, pieces, group) =>
  pieces.filter(
    (p) => !group.includes(p) && p.some((c) => neighbours(size, c).some((n) => group.some((q) => q.includes(n)))),
  );

// Cuts `redo` again; null when that leaves a square over or too many repeats.
function recut(size, pieces, redo, rng, recipe) {
  const fresh = cut(size, redo.flat(), rng, recipe);
  if (fresh === null) return null;
  const next = [...pieces.filter((p) => !redo.includes(p)), ...fresh];
  return varied(size, next) ? next : null;
}

// A random board with exactly one tiling, as a list of pieces, or null.
function singleTiling(size, seed, rng, recipe, meter) {
  const all = Array.from({ length: size * size }, (_, i) => i);
  let pieces = null;
  for (let i = 0; i < REPAIRS; i++) {
    while (pieces === null || !varied(size, pieces)) pieces = cut(size, all, rng, recipe);
    const puzzle = toPuzzle(size, pieces, seed);
    const r = unique(puzzle, meter);
    if (r.status === 'decided' && r.count === 1) return pieces;
    if (r.count !== 'many') {
      pieces = null;
      continue;
    }
    // Cut again where the two tilings differ, plus one neighbouring piece.
    const [a, b] = r.solutions.map((s) => new Set(covers(puzzle, s).map(String)));
    const other = a.difference(b).size > 0 ? b : a;
    const changed = pieces.filter((p) => !other.has(String([...p].sort((m, n) => m - n))));
    const near = beside(size, pieces, changed);
    const redo = near.length > 0 ? [...changed, pick(rng, near)] : changed;
    pieces = recut(size, pieces, redo, rng, recipe);
  }
  return null;
}

// Re-cuts round the squares where reasoning up to `tier` stalls, until it does
// not. A board it settles has one solution; one it leaves stalled may not, and
// candidate() checks either way.
function ease(size, pieces, seed, rng, recipe, tier, meter) {
  let stuck = grade(toPuzzle(size, pieces, seed), tier, meter).stuck;
  for (let i = 0; i < EASE_STEPS && stuck.length > 0 && meter.work < meter.budget; i++) {
    const square = pick(rng, stuck);
    const redo = [pieces.find((p) => p.includes(square))];
    for (let more = 1 + Math.floor(rng() * 2); more > 0; more--) {
      const near = beside(size, pieces, redo);
      if (near.length > 0) redo.push(pick(rng, near));
    }
    const next = recut(size, pieces, redo, rng, recipe);
    if (next === null) continue;
    const after = grade(toPuzzle(size, next, seed), tier, meter);
    // An empty list with no tier means the pieces cannot fit at all.
    if (after.tier !== null && after.stuck.length <= stuck.length) [pieces, stuck] = [next, after.stuck];
  }
  return pieces;
}

// The puzzle of one seed at this difficulty, or null when the seed gives none.
// meter: {work, budget}; the work done is added to it, and the easing step stops
// at the budget.
export function candidate(size, difficulty, seed, meter = { work: 0, budget: budgetFor(size, difficulty) }) {
  const tier = tierOf(difficulty);
  const recipe = recipeFor(size, difficulty);
  const rng = mulberry32(Math.imul(seed ^ Math.imul(size, 0x9e3779b1) ^ Math.imul(tier, 0x85ebca6b), 0x2545f491));
  let pieces = singleTiling(size, seed, rng, recipe, meter);
  if (pieces === null) return null;
  if (tier <= 2) pieces = ease(size, pieces, seed, rng, recipe, tier, meter);
  const puzzle = toPuzzle(size, pieces, seed);
  const proof = unique(puzzle, meter);
  if (validate(puzzle).length > 0 || proof.status !== 'decided' || proof.count !== 1) return null;
  // Grading only needs to go as far as the wanted tier (tier 4: what-if fails).
  return grade(puzzle, Math.min(tier, 3), meter).tier === tier ? puzzle : null;
}

export function levelBoards(size, difficulty, { perLevel = PER_LEVEL, budget = budgetFor(size, difficulty) } = {}) {
  const out = [];
  const seen = new Set();
  const meter = { work: 0, budget };
  for (let seed = 1; out.length < perLevel && meter.work < budget; seed++) {
    const puzzle = candidate(size, difficulty, seed, meter);
    if (!puzzle || seen.has(signature(puzzle))) continue;
    seen.add(signature(puzzle));
    out.push(puzzle);
  }
  return out;
}

// The pool file's text. report(size, boards, ms) is for progress only.
export function buildPoolText(report = () => {}) {
  const rows = [];
  for (const size of POOL_SIZES) {
    for (const difficulty of POOL_LEVELS) {
      const t = performance.now();
      const list = levelBoards(size, difficulty);
      report(size, difficulty, list, performance.now() - t);
      const lines = list.map((p) => `      ${JSON.stringify(p)}`);
      const body = lines.length > 0 ? `[\n${lines.join(',\n')}\n    ]` : '[]';
      rows.push(`    ${JSON.stringify(poolKey({ size, difficulty }))}: ${body}`);
    }
  }
  return `{\n  "version": 1,\n  "generator_version": ${JSON.stringify(GENERATOR_VERSION)},\n  "levels": {\n${rows.join(',\n')}\n  }\n}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
    process.stderr.write('usage: node tools/generate_shapes.mjs [--check]\n');
    process.exit(2);
  }
  const start = performance.now();
  const text = buildPoolText((size, difficulty, list, ms) => {
    const last = Math.max(0, ...list.map((p) => p.seed));
    process.stderr.write(
      `PROGRESS: ${size}x${size} ${difficulty}: ${list.length} boards (last seed ${last}) in ${(ms / 1000).toFixed(1)} s\n`,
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
