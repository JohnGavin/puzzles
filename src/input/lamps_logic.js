// Input logic for Lamps. Pure: no DOM, no Three.js, no events. The browser
// wiring (wire.js) only translates Pointer Events into calls here.
//
// Coordinates are fractional CELL coordinates: cell (x, y) is centred on the
// integer pair and spans half a cell each way.
//
// There is no drag: a tap on a white cell cycles lamp -> cross (no lamp) ->
// empty. A finger that travels further than TAP_SLOP, a second finger or a
// cancelled pointer does nothing.

import { canonicalState } from '../core/lamps/save.js';

// How far (in cells) a finger may move and still be a tap.
export const TAP_SLOP = 0.35;

// The cell id under the point, or null when the point is off the board.
export function cellAt(width, height, x, y) {
  const i = Math.floor(x + 0.5);
  const j = Math.floor(y + 0.5);
  return i >= 0 && j >= 0 && i < width && j < height ? `${i},${j}` : null;
}

// A tap on `cell`: empty -> lamp -> cross -> empty.
export function cycleCell(state, cell) {
  const without = (list) => list.filter((c) => c !== cell);
  if (state.lamps.includes(cell)) return canonicalState({ lamps: without(state.lamps), marks: [...state.marks, cell] });
  if (state.marks.includes(cell)) return canonicalState({ lamps: state.lamps, marks: without(state.marks) });
  return canonicalState({ lamps: [...state.lamps, cell], marks: state.marks });
}

export const initialLampStroke = Object.freeze({ active: [], primary: null, start: null });

const NONE = Object.freeze({ type: 'none' });

// lampStroke(stroke, puzzle, state, event) -> {stroke, effect}. Never mutates
// its arguments. state is the board before the tap. Events:
// {type: 'down'|'move'|'up'|'cancel', id, x, y}. Effects: {type: 'none'} or
// {type: 'commit', state}. `primary` is null once the tap has been given up.
export function lampStroke(stroke, puzzle, state, ev) {
  const { type, id } = ev;
  if (type === 'down') {
    if (stroke.active.includes(id)) return { stroke, effect: NONE };
    const active = [...stroke.active, id];
    const next = active.length > 1 ? { active, primary: null, start: null } : { active, primary: id, start: { x: ev.x, y: ev.y } };
    return { stroke: next, effect: NONE };
  }
  if (!stroke.active.includes(id)) return { stroke, effect: NONE };
  const far = id === stroke.primary && type !== 'cancel' && Math.hypot(ev.x - stroke.start.x, ev.y - stroke.start.y) > TAP_SLOP;
  if (type === 'move') return { stroke: far ? { ...stroke, primary: null } : stroke, effect: NONE };
  if (type !== 'up' && type !== 'cancel') return { stroke, effect: NONE };

  const active = stroke.active.filter((i) => i !== id);
  const after = active.length === 0 ? initialLampStroke : { active, primary: null, start: null };
  if (type === 'cancel' || id !== stroke.primary || far) return { stroke: after, effect: NONE };
  const cell = cellAt(puzzle.width, puzzle.height, stroke.start.x, stroke.start.y);
  const tappable = cell !== null && !puzzle.walls.some((w) => w.cell === cell);
  return { stroke: after, effect: tappable ? { type: 'commit', state: cycleCell(state, cell) } : NONE };
}
