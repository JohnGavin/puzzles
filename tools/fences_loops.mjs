// Seeded random loops for Fences, and the boards they give. Our own code. No
// clock: the same rng gives the same result.
//
// A loop is the outline of a set of cells (the "inside"). It is one simple loop
// exactly when the inside is connected, has no hole, and no two of its cells
// touch only at a corner with the other two cells of that corner outside (or
// the reverse).

import { dotsFor, cellSides } from '../src/core/fences/format.js';

// The outline of `region` (a Set of cell numbers, y * width + x) as a list of
// edge ids of the dot graph, or null unless it is one simple loop.
export function outline(region, width, height, topology = dotsFor({ width, height })) {
  const edges = new Set();
  for (const cell of region) {
    for (const e of cellSides(topology, cell % width, Math.floor(cell / width))) {
      if (edges.has(e)) edges.delete(e);
      else edges.add(e);
    }
  }
  if (edges.size < 4) return null;
  const links = new Map();
  for (const e of edges) {
    const [a, b] = e.split('|');
    for (const [p, q] of [[a, b], [b, a]]) {
      if (!links.has(p)) links.set(p, []);
      links.get(p).push(q);
    }
  }
  if ([...links.values()].some((l) => l.length !== 2)) return null;
  const start = links.keys().next().value;
  let [prev, here, steps] = [null, start, 0];
  do {
    const [p, q] = links.get(here);
    [prev, here] = [here, p === prev ? q : p];
    steps += 1;
  } while (here !== start);
  return steps === links.size ? [...edges] : null;
}

// Grows a set of cells one cell at a time, keeping its outline one simple loop,
// until it covers about `share` of the board or nothing more fits. `snaky` is
// the chance that a new cell must touch the inside along exactly one side, which
// gives long winding loops; otherwise any neighbouring cell may join.
export function growRegion(width, height, rng, share, snaky) {
  const topology = dotsFor({ width, height });
  const int = (n) => Math.floor(rng() * n);
  const target = Math.round(share * width * height);
  const region = new Set([int(width * height)]);
  const around = (cell) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => [(cell % width) + dx, Math.floor(cell / width) + dy])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < height)
      .map(([x, y]) => y * width + x);
  while (region.size < target) {
    const open = [];
    for (let c = 0; c < width * height; c++) {
      if (region.has(c)) continue;
      const touching = around(c).filter((n) => region.has(n)).length;
      if (touching > 0) open.push({ cell: c, touching });
    }
    const thin = open.filter((o) => o.touching === 1);
    const pool = rng() < snaky && thin.length > 0 ? thin : open;
    let added = false;
    while (pool.length > 0 && !added) {
      const { cell } = pool.splice(int(pool.length), 1)[0];
      region.add(cell);
      if (region.size === 1 || outline(region, width, height, topology)) added = true;
      else region.delete(cell);
    }
    if (!added) break;
  }
  return region.size > 1 ? region : null;
}

// The clue every cell would carry for the loop made of `edges`, as clues (the
// cells whose sides number 0 to 3).
export function cluesOfLoop(edges, width, height, topology = dotsFor({ width, height })) {
  const drawn = new Set(edges);
  const clues = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = cellSides(topology, x, y).filter((e) => drawn.has(e)).length;
      if (n <= 3) clues.push({ cell: `${x},${y}`, n });
    }
  }
  return clues;
}

// Removes clues one at a time, in a seeded order, while keep(puzzle) holds.
export function prune(puzzle, rng, keep) {
  let kept = puzzle.clues;
  const order = puzzle.clues.map((clue) => [rng(), clue]).sort((a, b) => a[0] - b[0]);
  for (const [, clue] of order) {
    const fewer = kept.filter((c) => c !== clue);
    if (fewer.length > 0 && keep({ ...puzzle, clues: fewer })) kept = fewer;
  }
  return { ...puzzle, clues: kept };
}
