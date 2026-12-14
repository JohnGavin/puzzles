// The committed pool of Shapes boards (data/shapes_pool.json, written by
// tools/generate_shapes.mjs). Pure: the pool data is passed in.

export const POOL_SIZES = Object.freeze([5, 6, 7, 8]);
export const POOL_LEVELS = Object.freeze(['easy', 'medium', 'hard', 'expert']);

export const poolKey = ({ size, difficulty }) => `${size}.${difficulty}`;

export function poolFor(pool, level) {
  const list = pool?.levels?.[poolKey(level)];
  return Array.isArray(list) ? list : [];
}

// Two boards with the same signature are the same puzzle to a player.
export function signature(puzzle) {
  return `${puzzle.size}:${[...puzzle.pieces].sort().join(' ')}`;
}

// The level to use when `wanted` has nothing: the nearest difficulty at the
// same size (easier first), else null.
export function nearestLevel(pool, wanted) {
  const at = POOL_LEVELS.indexOf(wanted.difficulty);
  const distance = (d) => Math.abs(POOL_LEVELS.indexOf(d) - at);
  const order = [...POOL_LEVELS].sort((a, b) => distance(a) - distance(b));
  const difficulty = order.find((d) => poolFor(pool, { size: wanted.size, difficulty: d }).length > 0);
  return difficulty === undefined ? null : { size: wanted.size, difficulty };
}
