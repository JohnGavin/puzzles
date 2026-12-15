// TESTS ONLY. Independent cross-check for the Fences solver.
//
// Lists every simple cycle of the dot grid by depth-first search (the cycle
// lister is the one the Pearls brute force uses: it knows nothing about Fences)
// and counts, for each clue, how many of the cell's four sides the cycle uses,
// from coordinates written out here. It imports neither the solver nor
// rules.js. A 5 x 5 dot grid (4 x 4 cells) has 9349 cycles; larger boards are
// too slow.

import { cycles } from './pearls_bruteforce.js';
import { squareTopology } from '../../src/core/topology.js';

// The edge between two dots, named by the dot that comes first (row by row).
function key(p, q) {
  const [x1, y1] = p.split(',').map(Number);
  const [x2, y2] = q.split(',').map(Number);
  return y1 < y2 || (y1 === y2 && x1 < x2) ? `${p}|${q}` : `${q}|${p}`;
}

// The four sides of cell (x, y) as edge keys.
function sides(x, y) {
  const d = (i, j) => `${i},${j}`;
  return [
    key(d(x, y), d(x + 1, y)),
    key(d(x, y + 1), d(x + 1, y + 1)),
    key(d(x, y), d(x, y + 1)),
    key(d(x + 1, y), d(x + 1, y + 1)),
  ];
}

const cache = new Map();

function loopsOf(width, height) {
  const id = `${width}x${height}`;
  if (!cache.has(id)) {
    const list = cycles(squareTopology(width + 1, height + 1)).map((c) => ({
      segments: c.segments,
      edges: new Set(c.segments.map(({ a, b }) => key(a, b))),
    }));
    cache.set(id, list);
  }
  return cache.get(id);
}

// Returns {count: 0 | 1 | 'many', solutions}. Stops counting at 2.
export function bruteForce(puzzle) {
  const solutions = [];
  for (const loop of loopsOf(puzzle.width, puzzle.height)) {
    const fits = puzzle.clues.every(({ cell, n }) => {
      const [x, y] = cell.split(',').map(Number);
      return sides(x, y).filter((e) => loop.edges.has(e)).length === n;
    });
    if (!fits) continue;
    solutions.push(loop.segments);
    if (solutions.length === 2) break;
  }
  return { count: solutions.length === 0 ? 0 : solutions.length === 1 ? 1 : 'many', solutions };
}

// Canonical key for one solution so two answers can be compared.
export function solutionKey(segments) {
  return segments
    .map(({ a, b }) => key(a, b))
    .sort()
    .join(' ');
}
