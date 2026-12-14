// Counts tilings the slow way, sharing no code with the solver: take the pieces
// one by one and try every place on a plain grid. Two tilings are the same when
// the same shapes sit in the same places.

export function bruteForce({ size, pieces }) {
  const shapes = pieces.map((text) => {
    const squares = [];
    text.split('/').forEach((row, y) => [...row].forEach((c, x) => c === '#' && squares.push([x, y])));
    return squares;
  });
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const found = new Set();
  const placed = [];

  const go = (i) => {
    if (i === pieces.length) {
      if (grid.every((row) => row.every(Boolean))) found.add([...placed].sort().join(' '));
      return;
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const ok = shapes[i].every(([dx, dy]) => x + dx < size && y + dy < size && !grid[y + dy][x + dx]);
        if (!ok) continue;
        for (const [dx, dy] of shapes[i]) grid[y + dy][x + dx] = true;
        placed.push(`${pieces[i]}@${x},${y}`);
        go(i + 1);
        placed.pop();
        for (const [dx, dy] of shapes[i]) grid[y + dy][x + dx] = false;
      }
    }
  };
  go(0);
  return { count: found.size, tilings: found };
}
