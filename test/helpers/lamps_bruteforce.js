// TESTS ONLY. Every solution of a small Lamps board by plain enumeration,
// written separately from the solver and the rule checker (it shares nothing
// with them, not even the board arithmetic).

export function bruteForce(puzzle) {
  const { width, height } = puzzle;
  const wall = new Map(puzzle.walls.map((w) => [w.cell, w.n]));
  const white = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (!wall.has(`${x},${y}`)) white.push([x, y]);
  }
  if (white.length > 16) throw new Error('brute force stops at 16 white cells');

  // Two cells see each other when they share a line with no wall between.
  const sees = (a, b) => {
    if (a[0] !== b[0] && a[1] !== b[1]) return false;
    const dx = Math.sign(b[0] - a[0]);
    const dy = Math.sign(b[1] - a[1]);
    for (let x = a[0], y = a[1]; x !== b[0] || y !== b[1]; x += dx, y += dy) {
      if (wall.has(`${x},${y}`)) return false;
    }
    return true;
  };

  const solutions = [];
  for (let mask = 0; mask < 1 << white.length; mask++) {
    const lamps = white.filter((_, i) => mask & (1 << i));
    if (lamps.some((a, i) => lamps.some((b, j) => j > i && sees(a, b)))) continue;
    if (!white.every((c) => lamps.some((l) => sees(l, c)))) continue;
    const met = [...wall].every(([cell, n]) => {
      if (n === undefined) return true;
      const [x, y] = cell.split(',').map(Number);
      return lamps.filter(([i, j]) => Math.abs(i - x) + Math.abs(j - y) === 1).length === n;
    });
    if (met) solutions.push(lamps.map(([x, y]) => `${x},${y}`));
  }
  return { count: solutions.length === 0 ? 0 : solutions.length === 1 ? 1 : 'many', solutions };
}
