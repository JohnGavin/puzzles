// The committed pool of Bridges boards (data/bridges_pool.json, written by
// tools/generate_bridges.mjs). Pure: the pool data is passed in.

import { SIZES, DIFFICULTIES } from './difficulty.js';

export const POOL_SIZES = SIZES;
export const POOL_LEVELS = DIFFICULTIES;

export const poolKey = ({ size, difficulty }) => `${size}.${difficulty}`;

export function poolFor(pool, level) {
  const list = pool?.levels?.[poolKey(level)];
  return Array.isArray(list) ? list : [];
}

// Two boards with the same signature are the same puzzle to a player, whatever
// seed made them.
export function signature(puzzle) {
  const islands = puzzle.islands.map((i) => `${i.x},${i.y},${i.n}`).sort();
  return `${puzzle.width}x${puzzle.height}:${islands.join(';')}`;
}

// The level to use when `wanted` has nothing: the nearest difficulty at the
// same size (easier first), else null.
export function nearestLevel(pool, wanted) {
  const at = POOL_LEVELS.indexOf(wanted.difficulty);
  const distance = (d) => Math.abs(POOL_LEVELS.indexOf(d) - at);
  // The sort is stable, so of two equally near levels the easier one wins.
  const order = [...POOL_LEVELS].sort((a, b) => distance(a) - distance(b));
  const difficulty = order.find((d) => poolFor(pool, { size: wanted.size, difficulty: d }).length > 0);
  return difficulty === undefined ? null : { size: wanted.size, difficulty };
}
