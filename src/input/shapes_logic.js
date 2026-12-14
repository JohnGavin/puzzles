// Dragging pieces, as a pure stroke machine. Points are CSS pixels on the canvas.
//
// context: {puzzle, state, layout}; event: {type: down|move|up|cancel, id, x, y}.
// Returns {stroke, effect}. Effects:
//   {type: 'none'}
//   {type: 'preview', drag}   what is being dragged (null: nothing)
//   {type: 'commit', state, refused?}   refused: it was dropped on the board
//                             where it does not fit
//   {type: 'refused'}         a tray piece dropped where it does not fit
// One finger at a time: others are ignored until the first lifts.

import { shapeOf } from '../core/shapes/format.js';
import { fits, move, occupancy } from '../core/shapes/rules.js';
import { TOUCH } from '../ui/shapes_layout.js';

// Clear space between the finger and the bottom of the floating piece, so the
// lowest squares are centred about 70 px above it.
export const LIFT = 45;
export const SLOP = 8; // less movement than this is a tap

// The dragged piece: its top left corner in pixels, the board square it would
// snap to, and whether it may be put there.
export function floating({ puzzle, state, layout }, piece, x, y) {
  const { cell, board } = layout;
  const shape = shapeOf(puzzle.pieces[piece]);
  const left = x - (shape.w * cell) / 2;
  const top = y - LIFT - shape.h * cell;
  // || 0: rounding a little below zero gives -0.
  const at = [Math.round((left - board.x) / cell) || 0, Math.round((top - board.y) / cell) || 0];
  const legal = fits(puzzle, state, piece, at[0], at[1]);
  // Whether the piece's middle is over the board at all.
  const over = [left + (shape.w * cell) / 2 - board.x, top + (shape.h * cell) / 2 - board.y].every(
    (v) => v >= 0 && v <= board.side,
  );
  return { left, top, at, legal, over };
}

// The piece under the finger: {piece, from: 'board' | 'tray'} or null.
export function hit({ puzzle, state, layout }, x, y) {
  const { cell, board, slots } = layout;
  const placed = new Set(state.map((p) => p[0]));
  const slot = slots.findIndex((s, i) => !placed.has(i) && x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
  if (slot >= 0) return { piece: slot, from: 'tray' };
  // A placed piece: the nearest of its squares, so that a small square is still
  // a full-sized target.
  let best = null;
  let near = Math.max(TOUCH / 2, cell / 2);
  for (const [square, piece] of occupancy(puzzle, state)) {
    const dx = Math.abs(x - board.x - ((square % puzzle.size) + 0.5) * cell);
    const dy = Math.abs(y - board.y - (Math.floor(square / puzzle.size) + 0.5) * cell);
    const d = Math.max(dx, dy);
    if (d <= near) [best, near] = [{ piece, from: 'board' }, d];
  }
  return best;
}

const NONE = { type: 'none' };
const dragOf = (s) => (s?.moved ? { piece: s.piece, x: s.x, y: s.y } : null);

export function shapesStroke(stroke, context, event) {
  const { puzzle, state } = context;
  if (stroke && event.id !== stroke.id) return { stroke, effect: { type: 'preview', drag: dragOf(stroke) } };
  if (event.type === 'down') {
    const found = stroke ? null : hit(context, event.x, event.y);
    if (!found) return { stroke, effect: NONE };
    const started = { ...found, id: event.id, x0: event.x, y0: event.y, x: event.x, y: event.y, moved: false };
    return { stroke: started, effect: NONE };
  }
  if (!stroke) return { stroke, effect: NONE };
  if (event.type === 'cancel') return { stroke: null, effect: { type: 'preview', drag: null } };

  const moved = stroke.moved || Math.hypot(event.x - stroke.x0, event.y - stroke.y0) > SLOP;
  const next = { ...stroke, x: event.x, y: event.y, moved };
  if (event.type === 'move') return { stroke: next, effect: { type: 'preview', drag: dragOf(next) } };

  // Lifted. A tap on a placed piece returns it to the tray.
  const { piece, from } = stroke;
  if (!moved) {
    const effect = from === 'board' ? { type: 'commit', state: move(state, piece, null) } : NONE;
    return { stroke: null, effect };
  }
  const f = floating(context, piece, event.x, event.y);
  if (f.legal) return { stroke: null, effect: { type: 'commit', state: move(state, piece, f.at) } };
  if (from === 'tray') return { stroke: null, effect: f.over ? { type: 'refused' } : NONE };
  return { stroke: null, effect: { type: 'commit', state: move(state, piece, null), refused: f.over } };
}
