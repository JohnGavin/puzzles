// The committed pool of Lamps boards (data/lamps_pool.json, written by
// tools/generate_lamps.mjs). Pure: the pool data is passed in.

// Cells on a side. 10 cells are about 34 px on a 360 px screen.
export const POOL_SIZES = Object.freeze([5, 7, 10]);
export const POOL_LEVELS = Object.freeze(['easy', 'medium', 'hard', 'expert']);

export const poolKey = ({ size, difficulty }) => `${size}.${difficulty}`;

export function poolFor(pool, level) {
  const list = pool?.levels?.[poolKey(level)];
  return Array.isArray(list) ? list : [];
}

// Two boards with the same signature are the same puzzle to a player.
export function signature(puzzle) {
  const walls = puzzle.walls.map((w) => `${w.cell}:${w.n ?? '-'}`).sort();
  return `${puzzle.width}x${puzzle.height}:${walls.join(';')}`;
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
