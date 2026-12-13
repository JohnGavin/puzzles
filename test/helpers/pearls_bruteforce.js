// TESTS ONLY. Independent cross-check for the Pearls solver.
//
// Lists every simple cycle of the board by depth-first search and asks
// rules.check whether that loop solves the puzzle. It does NOT import the
// solver. A 5x5 board has 9349 cycles; larger boards are too slow.

import { check, RULES } from '../../src/core/pearls/rules.js';
import { squareTopology } from '../../src/core/topology.js';

// Every simple cycle once: it starts at its earliest node, and of its two
// directions only the one whose second node is earlier than its last is kept.
export function cycles(topology) {
  const nodes = topology.nodes();
  const index = new Map(nodes.map((n, i) => [n, i]));
  const out = [];
  nodes.forEach((start, s) => {
    const trail = [start];
    const used = new Set(trail);
    const walk = (here) => {
      for (const next of topology.neighbours(here)) {
        if (next === start) {
          if (trail.length > 2 && index.get(trail[1]) < index.get(here)) {
            out.push({ nodes: new Set(trail), segments: trail.map((a, i) => ({ a, b: trail[(i + 1) % trail.length] })) });
          }
          continue;
        }
        if (index.get(next) <= s || used.has(next)) continue;
        used.add(next);
        trail.push(next);
        walk(next);
        trail.pop();
        used.delete(next);
      }
    };
    walk(start);
  });
  return out;
}

const cache = new Map();

function squareCycles(w, h) {
  const key = `${w}x${h}`;
  if (!cache.has(key)) {
    const topology = squareTopology(w, h);
    cache.set(key, { topology, list: cycles(topology) });
  }
  return cache.get(key);
}

// Returns {count: 0 | 1 | 'many', solutions}. Stops counting at 2.
export function bruteForce(puzzle) {
  const { topology, list } = squareCycles(puzzle.topology.w, puzzle.topology.h);
  const solutions = [];
  for (const cycle of list) {
    if (!puzzle.pearls.every((p) => cycle.nodes.has(p.node))) continue;
    if (check(puzzle, cycle.segments, RULES, topology).status === 'solved') {
      solutions.push(cycle.segments);
      if (solutions.length === 2) break;
    }
  }
  return { count: solutions.length === 0 ? 0 : solutions.length === 1 ? 1 : 'many', solutions };
}

// Canonical key for one solution so two answers can be compared.
export function solutionKey(segments) {
  return segments
    .map(({ a, b }) => (a < b ? `${a}|${b}` : `${b}|${a}`))
    .sort()
    .join(' ');
}
