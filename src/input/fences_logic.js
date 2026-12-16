// Input logic for Fences. Pure: no DOM, no Three.js, no events. The browser
// wiring (wire.js) only translates Pointer Events into calls here.
//
// Coordinates are fractional DOT coordinates: the dots of a board of `size`
// cells are the integer pairs 0..size, and the cell (x, y) spans x..x+1.
//
// Dragging from dot to dot draws the edges on the way; a step over an edge that
// already has a line erases it. A tap anywhere cycles the NEAREST edge:
// empty -> line -> x (no line here) -> empty.

import { canonicalState } from '../core/pearls/save.js';
import { toggleLine } from './pearls_logic.js';

// The finger must be this far (in cells) from the current dot before the stroke
// moves on. More than half a cell, so a shaky finger does not flicker.
export const STEP_AT = 0.65;
// How far a finger may move and still be a tap. No edge is drawn before this, so
// a wobbly tap on the middle of an edge stays a tap.
export const TAP_SLOP = 0.25;
export const REACH = 0.5; // how far outside the outer dots a touch still counts

const inReach = (size, x, y) => x >= -REACH && y >= -REACH && x <= size + REACH && y <= size + REACH;
const clamp = (v, max) => Math.min(Math.max(v, 0), max);

// The dot under the point, or null when the point is off the board.
export function dotAt(size, x, y) {
  if (!inReach(size, x, y)) return null;
  return { x: clamp(Math.round(x), size), y: clamp(Math.round(y), size) };
}

// The id of the edge (as in topology.js) nearest the point, or null when the
// point is off the board. So each edge owns a diamond one cell across.
export function edgeAt(size, x, y) {
  if (!inReach(size, x, y)) return null;
  const cx = clamp(x, size);
  const cy = clamp(y, size);
  const row = Math.round(cy);
  const column = Math.round(cx);
  if (Math.abs(cy - row) <= Math.abs(cx - column)) {
    const i = Math.min(Math.floor(cx), size - 1);
    return `${i},${row}|${i + 1},${row}`;
  }
  const j = Math.min(Math.floor(cy), size - 1);
  return `${column},${j}|${column},${j + 1}`;
}

// A tap on `edge`: empty -> line -> x -> empty.
export function cycleEdge(state, edge) {
  const without = (list) => list.filter((e) => e !== edge);
  if (state.lines.includes(edge)) return canonicalState({ lines: without(state.lines), marks: [...state.marks, edge] });
  if (state.marks.includes(edge)) return canonicalState({ lines: state.lines, marks: without(state.marks) });
  return canonicalState({ lines: [...state.lines, edge], marks: state.marks });
}

const edgeBetweenDots = (a, b) => {
  const [p, q] = a.y < b.y || (a.y === b.y && a.x < b.x) ? [a, b] : [b, a];
  return `${p.x},${p.y}|${q.x},${q.y}`;
};

// Moves the stroke's current dot towards the point, one neighbouring dot at a
// time (a fast drag can jump several), toggling each edge it runs along.
function advance(size, dot, state, x, y) {
  let here = dot;
  let next = state;
  let steps = 0;
  for (;;) {
    const dx = x - here.x;
    const dy = y - here.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= STEP_AT) break;
    const to =
      Math.abs(dx) >= Math.abs(dy) ? { x: here.x + Math.sign(dx), y: here.y } : { x: here.x, y: here.y + Math.sign(dy) };
    if (to.x < 0 || to.y < 0 || to.x > size || to.y > size) break; // the finger left the board
    next = toggleLine(next, edgeBetweenDots(here, to));
    here = to;
    steps += 1;
  }
  return { dot: here, state: next, steps };
}

// ---- Stroke state machine ---------------------------------------------------
//
// Phases: 'idle'; 'down' (no line yet, may still be a tap); 'drawing';
// 'abandoned' (a second pointer landed, the pointer was cancelled, or the stroke
// started off the board; stays so until every pointer is lifted).
//
// fenceStroke(stroke, size, state, event) -> {stroke, effect}. Never mutates its
// arguments. size is the number of cells on a side; state is the board before
// the stroke. Events: {type: 'down'|'move'|'up'|'cancel', id, x, y}. Effects:
//   {type: 'none'}
//   {type: 'preview', state}   the board as it would be; not yet committed
//   {type: 'commit', state}    finger lifted: one undo step for the whole stroke
//   {type: 'abandon'}          stroke dropped; nothing changed

export const initialFenceStroke = Object.freeze({
  phase: 'idle',
  active: [],
  primary: null,
  start: null, // the down point
  dot: null, // the dot the line has reached
  work: null, // the board with this stroke applied
  moved: false, // the finger left TAP_SLOP, so this is not a tap
});

const NONE = Object.freeze({ type: 'none' });
const live = (stroke) => stroke.phase === 'down' || stroke.phase === 'drawing';

export function fenceStroke(stroke, size, state, ev) {
  const { type, id } = ev;
  if (type === 'down') {
    if (stroke.active.includes(id)) return { stroke, effect: NONE };
    const active = [...stroke.active, id];
    const dropped = { ...initialFenceStroke, phase: 'abandoned', active };
    if (active.length > 1) return { stroke: dropped, effect: live(stroke) ? { type: 'abandon' } : NONE };
    const dot = dotAt(size, ev.x, ev.y);
    if (dot === null) return { stroke: dropped, effect: NONE };
    const start = { x: ev.x, y: ev.y };
    return {
      stroke: { ...initialFenceStroke, phase: 'down', active, primary: id, start, dot, work: state },
      effect: NONE,
    };
  }

  if (!stroke.active.includes(id)) return { stroke, effect: NONE };
  const active = stroke.active.filter((i) => i !== id);
  const after = active.length === 0 ? initialFenceStroke : { ...initialFenceStroke, phase: 'abandoned', active };

  if (type === 'cancel') return { stroke: after, effect: live(stroke) ? { type: 'abandon' } : NONE };

  if (type !== 'move' && type !== 'up') return { stroke, effect: NONE };
  if (id !== stroke.primary || !live(stroke)) {
    return { stroke: type === 'up' ? after : stroke, effect: NONE };
  }

  const moved = stroke.moved || Math.hypot(ev.x - stroke.start.x, ev.y - stroke.start.y) > TAP_SLOP;
  const r = moved ? advance(size, stroke.dot, stroke.work, ev.x, ev.y) : { dot: stroke.dot, state: stroke.work, steps: 0 };
  const drawing = stroke.phase === 'drawing' || r.steps > 0;

  if (type === 'move') {
    const next = { ...stroke, phase: drawing ? 'drawing' : 'down', dot: r.dot, work: r.state, moved };
    return { stroke: next, effect: r.steps > 0 ? { type: 'preview', state: r.state } : NONE };
  }

  if (drawing) return { stroke: after, effect: { type: 'commit', state: r.state } };
  const edge = moved ? null : edgeAt(size, stroke.start.x, stroke.start.y);
  return { stroke: after, effect: edge === null ? NONE : { type: 'commit', state: cycleEdge(state, edge) } };
}
