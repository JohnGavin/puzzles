// Shapes solver: exact cover by search. Pure; the limit is a node budget only.
//
// Identical pieces are interchangeable: the search places a SHAPE (with a count
// of how many are left), never a particular piece, so two tilings differ only if
// some square holds a different shape or a shape in a different place.

import { shapeOf } from './format.js';

export const DEFAULT_NODE_BUDGET = 200000;

// {size, types: [{text, pieces: [index]}], placements: [{type, x, y, lo, hi, cells}]}
// lo and hi are the squares covered, as bits 0-31 and 32-63 of y * size + x.
export function createModel(puzzle) {
  const { size } = puzzle;
  const byText = new Map();
  puzzle.pieces.forEach((text, i) => {
    if (!byText.has(text)) byText.set(text, []);
    byText.get(text).push(i);
  });
  const types = [...byText].map(([text, pieces]) => ({ text, pieces }));
  const placements = [];
  types.forEach(({ text }, type) => {
    const shape = shapeOf(text);
    for (let y = 0; y + shape.h <= size; y++) {
      for (let x = 0; x + shape.w <= size; x++) {
        let lo = 0;
        let hi = 0;
        const cells = shape.cells.map(([cx, cy]) => {
          const cell = (y + cy) * size + x + cx;
          if (cell < 32) lo |= 1 << cell;
          else hi |= 1 << (cell - 32);
          return cell;
        });
        placements.push({ type, x, y, lo, hi, cells });
      }
    }
  });
  return { size, types, placements };
}

// {count: 0 | 1 | 'many' | null, status: 'decided' | 'indeterminate', solutions,
// nodes}. count is null when the budget ran out. solutions holds up to two
// states (see rules.js). `puzzle` must be valid.
export function solve(puzzle, { nodeBudget = DEFAULT_NODE_BUDGET } = {}) {
  const model = createModel(puzzle);
  const { placements, types } = model;
  const area = model.size * model.size;
  const left = types.map((t) => t.pieces.length);
  const chosen = [];
  const solutions = [];
  const counts = new Int32Array(area);
  let nodes = 0;
  let out = false;

  const record = () => {
    const used = types.map(() => 0);
    solutions.push(
      chosen
        .map((p) => [types[p.type].pieces[used[p.type]++], p.x, p.y])
        .sort((a, b) => a[0] - b[0]),
    );
  };

  const search = (live, covered) => {
    if (out || solutions.length >= 2) return;
    if (++nodes > nodeBudget) {
      out = true;
      return;
    }
    if (covered === area) return record();
    // Branch on the empty square with the fewest ways to fill it.
    counts.fill(0);
    let lo = 0;
    let hi = 0;
    for (const p of chosen) {
      lo |= p.lo;
      hi |= p.hi;
    }
    for (const p of live) for (const c of p.cells) counts[c]++;
    let cell = -1;
    for (let c = 0; c < area; c++) {
      const taken = c < 32 ? lo & (1 << c) : hi & (1 << (c - 32));
      if (taken) continue;
      if (cell < 0 || counts[c] < counts[cell]) cell = c;
    }
    if (counts[cell] === 0) return;
    for (const p of live) {
      if (!p.cells.includes(cell)) continue;
      left[p.type]--;
      chosen.push(p);
      const next = live.filter((q) => (q.lo & p.lo) === 0 && (q.hi & p.hi) === 0 && left[q.type] > 0);
      search(next, covered + p.cells.length);
      chosen.pop();
      left[p.type]++;
    }
  };

  search(placements, 0);
  // Two solutions settle "many" even if the budget ran out afterwards.
  if (solutions.length >= 2) return { count: 'many', status: 'decided', solutions, nodes };
  if (out) return { count: null, status: 'indeterminate', solutions, nodes };
  return { count: solutions.length, status: 'decided', solutions, nodes };
}
