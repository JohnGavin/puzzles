// Input logic for Bridges. Pure: no DOM, no Three.js, no events. The browser
// wiring (src/input/wire.js) only translates Pointer Events into calls here.
//
// Coordinates are fractional grid coordinates (see src/core/view.js): an island
// at (x, y) is centred on the integer pair.
//
// Bridge state is an array of {a, b, count} (a < b island indices, count 1 or 2).

import { eligiblePairs, pairKey } from '../core/bridges/rules.js';
import { canonicalBridges } from '../core/save.js';

export const BRIDGE_HIT = 0.3; // how far (in cells) from a bridge line still counts as on it

// How far (in cells) from an island's centre still hits it. Islands are never in
// orthogonally neighbouring cells, so this can exceed half a cell; between
// diagonal neighbours the nearer one wins.
export const ISLAND_REACH = 0.75;

// The nearest island within reach of the point, or -1.
export function islandAt(puzzle, gx, gy) {
  let best = -1;
  let bestDist = ISLAND_REACH;
  puzzle.islands.forEach((island, i) => {
    const d = Math.hypot(gx - island.x, gy - island.y);
    if (d <= bestDist) {
      best = i;
      bestDist = d;
    }
  });
  return best;
}

function countOf(bridges, a, b) {
  const key = pairKey(a, b);
  const hit = bridges.find((br) => br.count > 0 && pairKey(br.a, br.b) === key);
  return hit ? hit.count : 0;
}

// Do the straight segments of pairs p and q cross? Crossing means strictly
// inside both spans, so bridges that meet at an island do not cross.
export function pairsCross(puzzle, p, q) {
  const seg = (s) => {
    const u = puzzle.islands[s.a];
    const v = puzzle.islands[s.b];
    return u.y === v.y
      ? { horizontal: true, fixed: u.y, from: Math.min(u.x, v.x), to: Math.max(u.x, v.x) }
      : { horizontal: false, fixed: u.x, from: Math.min(u.y, v.y), to: Math.max(u.y, v.y) };
  };
  const s = seg(p);
  const t = seg(q);
  if (s.horizontal === t.horizontal) return false;
  const h = s.horizontal ? s : t;
  const v = s.horizontal ? t : s;
  return h.from < v.fixed && v.fixed < h.to && v.from < h.fixed && h.fixed < v.to;
}

// Pair of island indices (a < b) -> true when a bridge may run between them (H-R1).
export function isEligible(puzzle, a, b) {
  const key = pairKey(a, b);
  return eligiblePairs(puzzle).some((p) => pairKey(p.a, p.b) === key);
}

// Cycle the bridge between islands a and b: 0 -> 1 -> 2 -> 0.
// Returns {ok: true, bridges, count} or {ok: false, reason, ...}.
// Refusals: 'bad-endpoints', 'not-aligned', 'over-island' (another island lies
// between), 'crossing' (a new bridge would cross an existing one; `with` names it).
// Going from 2 to 0 and from 1 to 2 can never create a crossing, so only a new
// bridge (0 -> 1) is tested. `crossFn` is injectable so a test can prove the
// crossing refusal is what blocks the move.
export function cycleBridge(puzzle, bridges, a, b, crossFn = pairsCross) {
  const n = puzzle.islands.length;
  if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 0 || b < 0 || a >= n || b >= n) {
    return { ok: false, reason: 'bad-endpoints' };
  }
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (!isEligible(puzzle, lo, hi)) {
    const p = puzzle.islands[lo];
    const q = puzzle.islands[hi];
    return { ok: false, reason: p.x === q.x || p.y === q.y ? 'over-island' : 'not-aligned', a: lo, b: hi };
  }
  const current = countOf(bridges, lo, hi);
  const next = (current + 1) % 3;
  if (next === 1) {
    for (const br of bridges) {
      if (br.count > 0 && crossFn(puzzle, { a: lo, b: hi }, br)) {
        return { ok: false, reason: 'crossing', a: lo, b: hi, with: { a: br.a, b: br.b } };
      }
    }
  }
  const rest = bridges.filter((br) => pairKey(br.a, br.b) !== pairKey(lo, hi));
  if (next > 0) rest.push({ a: lo, b: hi, count: next });
  return { ok: true, bridges: canonicalBridges(rest), count: next, a: lo, b: hi };
}

// The bridge (as {a, b}) whose line lies within BRIDGE_HIT of the point and
// strictly between its two islands, or null.
export function bridgeAt(puzzle, bridges, gx, gy) {
  let best = null;
  let bestDist = BRIDGE_HIT;
  for (const br of bridges) {
    if (!(br.count > 0)) continue;
    const p = puzzle.islands[br.a];
    const q = puzzle.islands[br.b];
    let along;
    let across;
    let lo;
    let hi;
    if (p.y === q.y) {
      along = gx;
      across = Math.abs(gy - p.y);
      lo = Math.min(p.x, q.x);
      hi = Math.max(p.x, q.x);
    } else {
      along = gy;
      across = Math.abs(gx - p.x);
      lo = Math.min(p.y, q.y);
      hi = Math.max(p.y, q.y);
    }
    if (along > lo + 0.5 && along < hi - 0.5 && across < bestDist) {
      best = { a: br.a, b: br.b };
      bestDist = across;
    }
  }
  return best;
}

// ---- Stroke state machine ---------------------------------------------------
//
// Phases: 'idle'; 'drawing' (started on an island); 'tapping' (started on a
// bridge); 'abandoned' (a second pointer landed, or the pointer was cancelled;
// stays so until every pointer is lifted).
//
// strokeEvent(stroke, puzzle, bridges, event) -> {stroke, effect}. Never mutates
// its arguments. Events: {type: 'down'|'move'|'up'|'cancel', id, x, y} with x, y
// grid coordinates (not needed for 'cancel'). Effects:
//   {type: 'none'}
//   {type: 'preview', from, to}      drag is over an island that may take a bridge
//                                    (to is null: the drag left it, clear the preview)
//   {type: 'cycle', a, b}            lift over the target island / tap on a bridge
//   {type: 'refused', reason, ...}   lift over an island that may not take one
//   {type: 'abandon'}                stroke dropped; nothing changed
// A 'cycle' effect is only a request: the caller applies cycleBridge(), which
// may still refuse (crossing).

export const initialStroke = Object.freeze({ phase: 'idle', active: [], primary: null, from: -1, over: -1, bridge: null });

const NONE = Object.freeze({ type: 'none' });

function without(list, id) {
  return list.filter((x) => x !== id);
}

export function strokeEvent(stroke, puzzle, bridges, ev) {
  const { type, id } = ev;
  if (type === 'down') {
    if (stroke.active.includes(id)) return { stroke, effect: NONE };
    const active = [...stroke.active, id];
    if (active.length > 1) {
      const wasLive = stroke.phase === 'drawing' || stroke.phase === 'tapping';
      return {
        stroke: { ...initialStroke, phase: 'abandoned', active },
        effect: wasLive ? { type: 'abandon' } : NONE,
      };
    }
    const island = islandAt(puzzle, ev.x, ev.y);
    const bridge = bridgeAt(puzzle, bridges, ev.x, ev.y);
    // The island's own cell always wins; beyond it, an existing bridge does.
    const inCell =
      island >= 0 && Math.max(Math.abs(ev.x - puzzle.islands[island].x), Math.abs(ev.y - puzzle.islands[island].y)) <= 0.5;
    if (island >= 0 && (inCell || !bridge)) {
      return { stroke: { ...initialStroke, phase: 'drawing', active, primary: id, from: island }, effect: NONE };
    }
    if (bridge) {
      return { stroke: { ...initialStroke, phase: 'tapping', active, primary: id, bridge }, effect: NONE };
    }
    return { stroke: { ...initialStroke, phase: 'abandoned', active }, effect: NONE };
  }

  if (!stroke.active.includes(id)) return { stroke, effect: NONE };

  if (type === 'cancel') {
    const active = without(stroke.active, id);
    const wasLive = stroke.phase === 'drawing' || stroke.phase === 'tapping';
    const next = active.length === 0 ? initialStroke : { ...initialStroke, phase: 'abandoned', active };
    return { stroke: next, effect: wasLive ? { type: 'abandon' } : NONE };
  }

  if (type === 'move') {
    if (stroke.phase !== 'drawing' || id !== stroke.primary) return { stroke, effect: NONE };
    const over = islandAt(puzzle, ev.x, ev.y);
    const target = over >= 0 && over !== stroke.from ? over : -1;
    if (target === stroke.over) return { stroke, effect: NONE };
    const next = { ...stroke, over: target };
    if (target >= 0 && isEligible(puzzle, Math.min(stroke.from, target), Math.max(stroke.from, target))) {
      return { stroke: next, effect: { type: 'preview', from: stroke.from, to: target } };
    }
    // Target changed to something that cannot take a bridge: clear any preview.
    return { stroke: next, effect: { type: 'preview', from: stroke.from, to: null } };
  }

  if (type === 'up') {
    const active = without(stroke.active, id);
    const next = active.length === 0 ? initialStroke : { ...initialStroke, phase: 'abandoned', active };
    if (id !== stroke.primary) return { stroke: next, effect: NONE };
    if (stroke.phase === 'drawing') {
      const over = islandAt(puzzle, ev.x, ev.y);
      if (over >= 0 && over !== stroke.from) {
        const a = Math.min(stroke.from, over);
        const b = Math.max(stroke.from, over);
        if (isEligible(puzzle, a, b)) return { stroke: next, effect: { type: 'cycle', a, b } };
        const p = puzzle.islands[a];
        const q = puzzle.islands[b];
        return {
          stroke: next,
          effect: { type: 'refused', reason: p.x === q.x || p.y === q.y ? 'over-island' : 'not-aligned', a, b },
        };
      }
      return { stroke: next, effect: NONE };
    }
    if (stroke.phase === 'tapping') {
      const still = bridgeAt(puzzle, bridges, ev.x, ev.y);
      if (still && pairKey(still.a, still.b) === pairKey(stroke.bridge.a, stroke.bridge.b)) {
        return { stroke: next, effect: { type: 'cycle', a: still.a, b: still.b } };
      }
    }
    return { stroke: next, effect: NONE };
  }

  return { stroke, effect: NONE };
}
