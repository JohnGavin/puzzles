// The board as a graph (issue #1, Phase 2). Rules and solvers see only this
// interface, never coordinates, so a cube surface or layered board can be added
// later as another topology. Pure: no DOM, no Three.js.
//
//   nodes()               node ids (opaque strings), in a fixed order
//   neighbours(node)      joined nodes, in a fixed order ([] for an unknown id)
//   edgeBetween(a, b)     edge id (the same for (b, a)), or null
//   isStraight(a, n, b)   true when a line a - n - b goes straight through n
//
// The iteration order is part of generator_version.

import { neighbours } from './grid.js';

export function squareTopology(w, h) {
  const order = [];
  const coords = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const id = `${x},${y}`;
      order.push(id);
      coords.set(id, { x, y, index: order.length - 1 });
    }
  }
  const adjacent = new Map(
    order.map((id) => {
      const c = coords.get(id);
      return [id, Object.freeze(neighbours(w, h, c.x, c.y).map((n) => `${n.x},${n.y}`))];
    }),
  );
  Object.freeze(order);
  const none = Object.freeze([]);

  const edgeBetween = (a, b) => {
    if (!adjacent.get(a)?.includes(b)) return null;
    return coords.get(a).index < coords.get(b).index ? `${a}|${b}` : `${b}|${a}`;
  };

  return Object.freeze({
    nodes: () => order,
    neighbours: (node) => adjacent.get(node) || none,
    edgeBetween,
    isStraight: (a, node, b) => {
      if (a === b || edgeBetween(a, node) === null || edgeBetween(node, b) === null) return false;
      const p = coords.get(a);
      const n = coords.get(node);
      const q = coords.get(b);
      return p.x + q.x === 2 * n.x && p.y + q.y === 2 * n.y;
    },
  });
}

// Builds the topology named by a puzzle's `topology` field (already validated).
export function topologyFor(spec) {
  if (spec.kind !== 'square') throw new RangeError(`unknown topology kind "${spec.kind}"`);
  return squareTopology(spec.w, spec.h);
}
