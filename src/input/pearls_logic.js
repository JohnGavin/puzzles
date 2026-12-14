// Input logic for Pearls. Pure: no DOM, no Three.js, no events. The browser
// wiring (wire.js) only translates Pointer Events into calls here.
//
// Coordinates are fractional grid coordinates (see src/core/view.js): the centre
// of cell (x, y) is the integer pair.
//
// Dragging from cell to cell draws a line between their centres; a step over an
// edge that already has a line erases it. A tap near the edge between two cells
// puts an "x" (no line here) on it, or takes off the x or line that is there.

import { canonicalState } from '../core/pearls/save.js';

// The finger must be this far (in cells) from the current cell's centre before
// the stroke moves on. More than half a cell, so a shaky finger on a boundary
// does not draw and erase again and again.
export const STEP_AT = 0.65;
export const TAP_REACH = 0.35; // how near an edge's midpoint a tap must be
export const TAP_SLOP = 0.25; // how far a finger may move and still be a tap

const edgeId = (width, a, b) => {
  const first = a.y * width + a.x < b.y * width + b.x ? a : b;
  const second = first === a ? b : a;
  return `${first.x},${first.y}|${second.x},${second.y}`;
};

// The cell under the point, or null outside the board.
export function cellAt(size, x, y) {
  const cx = Math.round(x);
  const cy = Math.round(y);
  return cx >= 0 && cy >= 0 && cx < size.width && cy < size.height ? { x: cx, y: cy } : null;
}

// The id of the edge whose midpoint is nearest the point, or null when none is
// within TAP_REACH.
export function edgeNear(size, x, y) {
  let best = null;
  let bestDist = TAP_REACH;
  const consider = (ax, ay, bx, by) => {
    if (ax < 0 || ay < 0 || bx >= size.width || by >= size.height) return;
    const d = Math.hypot(x - (ax + bx) / 2, y - (ay + by) / 2);
    if (d <= bestDist) {
      best = edgeId(size.width, { x: ax, y: ay }, { x: bx, y: by });
      bestDist = d;
    }
  };
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  consider(fx, Math.round(y), fx + 1, Math.round(y));
  consider(Math.round(x), fy, Math.round(x), fy + 1);
  return best;
}

const without = (list, item) => list.filter((e) => e !== item);

// A drag step over `edge`: erase the line there, else draw one (removing an x).
export function toggleLine(state, edge) {
  if (state.lines.includes(edge)) return canonicalState({ lines: without(state.lines, edge), marks: state.marks });
  return canonicalState({ lines: [...state.lines, edge], marks: without(state.marks, edge) });
}

// A tap on `edge`: empty -> x; x or line -> empty.
export function tapEdge(state, edge) {
  if (state.lines.includes(edge) || state.marks.includes(edge)) {
    return canonicalState({ lines: without(state.lines, edge), marks: without(state.marks, edge) });
  }
  return canonicalState({ lines: state.lines, marks: [...state.marks, edge] });
}

// Moves the stroke's current cell towards the point, one neighbouring cell at a
// time (a fast drag can jump several), toggling each edge it crosses.
function advance(size, cell, state, x, y) {
  let here = cell;
  let next = state;
  let steps = 0;
  for (;;) {
    const dx = x - here.x;
    const dy = y - here.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= STEP_AT) break;
    const to =
      Math.abs(dx) >= Math.abs(dy) ? { x: here.x + Math.sign(dx), y: here.y } : { x: here.x, y: here.y + Math.sign(dy) };
    if (cellAt(size, to.x, to.y) === null) break; // the finger left the board
    next = toggleLine(next, edgeId(size.width, here, to));
    here = to;
    steps += 1;
  }
  return { cell: here, state: next, steps };
}

// ---- Stroke state machine ---------------------------------------------------
//
// Phases: 'idle'; 'down' (no line yet, may still be a tap); 'drawing';
// 'abandoned' (a second pointer landed, the pointer was cancelled, or the stroke
// started off the board; stays so until every pointer is lifted).
//
// pearlStroke(stroke, size, state, event) -> {stroke, effect}. Never mutates its
// arguments. size is {width, height}; state is the board before the stroke.
// Events: {type: 'down'|'move'|'up'|'cancel', id, x, y}. Effects:
//   {type: 'none'}
//   {type: 'preview', state}   the board as it would be; not yet committed
//   {type: 'commit', state}    finger lifted: one undo step for the whole stroke
//   {type: 'abandon'}          stroke dropped; nothing changed

export const initialPearlStroke = Object.freeze({
  phase: 'idle',
  active: [],
  primary: null,
  start: null, // the down point
  cell: null, // the cell the line has reached
  work: null, // the board with this stroke applied
  moved: false, // the finger left TAP_SLOP, so this is not a tap
});

const NONE = Object.freeze({ type: 'none' });
const live = (stroke) => stroke.phase === 'down' || stroke.phase === 'drawing';

export function pearlStroke(stroke, size, state, ev) {
  const { type, id } = ev;
  if (type === 'down') {
    if (stroke.active.includes(id)) return { stroke, effect: NONE };
    const active = [...stroke.active, id];
    const dropped = { ...initialPearlStroke, phase: 'abandoned', active };
    if (active.length > 1) return { stroke: dropped, effect: live(stroke) ? { type: 'abandon' } : NONE };
    const cell = cellAt(size, ev.x, ev.y);
    if (cell === null) return { stroke: dropped, effect: NONE };
    const start = { x: ev.x, y: ev.y };
    return {
      stroke: { ...initialPearlStroke, phase: 'down', active, primary: id, start, cell, work: state },
      effect: NONE,
    };
  }

  if (!stroke.active.includes(id)) return { stroke, effect: NONE };
  const active = stroke.active.filter((i) => i !== id);
  const after = active.length === 0 ? initialPearlStroke : { ...initialPearlStroke, phase: 'abandoned', active };

  if (type === 'cancel') return { stroke: after, effect: live(stroke) ? { type: 'abandon' } : NONE };

  if (type !== 'move' && type !== 'up') return { stroke, effect: NONE };
  if (id !== stroke.primary || !live(stroke)) {
    return { stroke: type === 'up' ? after : stroke, effect: NONE };
  }

  const r = advance(size, stroke.cell, stroke.work, ev.x, ev.y);
  const moved = stroke.moved || Math.hypot(ev.x - stroke.start.x, ev.y - stroke.start.y) > TAP_SLOP;
  const drawing = stroke.phase === 'drawing' || r.steps > 0;

  if (type === 'move') {
    const next = { ...stroke, phase: drawing ? 'drawing' : 'down', cell: r.cell, work: r.state, moved };
    return { stroke: next, effect: r.steps > 0 ? { type: 'preview', state: r.state } : NONE };
  }

  if (drawing) return { stroke: after, effect: { type: 'commit', state: r.state } };
  const edge = moved ? null : edgeNear(size, stroke.start.x, stroke.start.y);
  return { stroke: after, effect: edge === null ? NONE : { type: 'commit', state: tapEdge(state, edge) } };
}
