// Shapes state to what the renderer draws, and the status line. Pure.
//
// The view is {kind: 'shapes', width, height, draw(cssW, cssH)}; draw returns
// rectangles {x, y, w, h, color, opacity, z} in CSS pixels from the top left.
// Every piece is outlined, so pieces are told apart without relying on colour.

import { shapeOf } from '../core/shapes/format.js';
import { layoutShapes } from './shapes_layout.js';
import { floating } from '../input/shapes_logic.js';

export const COLOURS = 6;

// The squares of one piece with their outline. left, top: its box in pixels.
function drawPiece(out, text, { left, top, unit, color, line, weight, z, opacity = 1 }) {
  const { cells } = shapeOf(text);
  const has = new Set(cells.map(([x, y]) => `${x},${y}`));
  for (const [cx, cy] of cells) {
    const x = left + cx * unit;
    const y = top + cy * unit;
    out.push({ x, y, w: unit, h: unit, color, opacity, z });
    const edge = (rx, ry, w, h) => out.push({ x: rx, y: ry, w, h, color: line, opacity, z: z + 0.1 });
    if (!has.has(`${cx},${cy - 1}`)) edge(x, y, unit, weight);
    if (!has.has(`${cx},${cy + 1}`)) edge(x, y + unit - weight, unit, weight);
    if (!has.has(`${cx - 1},${cy}`)) edge(x, y, weight, unit);
    if (!has.has(`${cx + 1},${cy}`)) edge(x + unit - weight, y, weight, unit);
    // Fill the notch where the outline turns inwards.
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (has.has(`${cx + dx},${cy}`) && has.has(`${cx},${cy + dy}`) && !has.has(`${cx + dx},${cy + dy}`)) {
        edge(dx < 0 ? x : x + unit - weight, dy < 0 ? y : y + unit - weight, weight, weight);
      }
    }
  }
}

const colourOf = (piece) => `piece${(piece % COLOURS) + 1}`;

export function drawShapes(puzzle, state, result, drag, width, height) {
  const layout = layoutShapes(width, height, puzzle);
  const { cell, board, unit, slots } = layout;
  const n = puzzle.size;
  const out = [];

  // The board: its squares on a darker ground.
  out.push({ x: board.x - 2, y: board.y - 2, w: board.side + 4, h: board.side + 4, color: 'grid', opacity: 1, z: 0 });
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const at = { x: board.x + x * cell + 1, y: board.y + y * cell + 1, w: cell - 2, h: cell - 2 };
      out.push({ ...at, color: 'island', opacity: 1, z: 0.1 });
    }
  }

  const weight = Math.max(2, Math.round(cell * 0.08));
  const line = result.status === 'solved' ? 'good' : 'ink';
  const placed = new Set();
  for (const [piece, x, y] of state) {
    placed.add(piece);
    if (drag?.piece === piece) continue;
    const left = board.x + x * cell;
    const top = board.y + y * cell;
    drawPiece(out, puzzle.pieces[piece], { left, top, unit: cell, color: colourOf(piece), line, weight, z: 1 });
  }

  // The tray: waiting pieces; a placed or dragged one leaves a faint shadow.
  puzzle.pieces.forEach((text, piece) => {
    const slot = slots[piece];
    const shape = shapeOf(text);
    const left = slot.x + (slot.w - shape.w * unit) / 2;
    const top = slot.y + (slot.h - shape.h * unit) / 2;
    const away = placed.has(piece) || drag?.piece === piece;
    if (away) {
      for (const [cx, cy] of shape.cells) {
        const at = { x: left + cx * unit + 1, y: top + cy * unit + 1, w: unit - 2, h: unit - 2 };
        out.push({ ...at, color: 'grid', opacity: 0.35, z: 1 });
      }
    } else {
      const thin = Math.max(1.5, unit * 0.12);
      drawPiece(out, text, { left, top, unit, color: colourOf(piece), line: 'ink', weight: thin, z: 1 });
    }
  });

  if (drag) {
    const f = floating({ puzzle, state, layout }, drag.piece, drag.x, drag.y);
    const style = { unit: cell, color: colourOf(drag.piece), weight };
    const text = puzzle.pieces[drag.piece];
    if (f.legal) {
      const left = board.x + f.at[0] * cell;
      const top = board.y + f.at[1] * cell;
      drawPiece(out, text, { ...style, left, top, line: 'accent', z: 2, opacity: 0.55 });
    }
    drawPiece(out, text, { ...style, left: f.left, top: f.top, line: 'ink', z: 3, opacity: 0.92 });
  }
  return out;
}

export function buildShapesView(puzzle, state, result, { preview = null } = {}) {
  return {
    kind: 'shapes',
    width: puzzle.size,
    height: puzzle.size,
    draw: (w, h) => drawShapes(puzzle, state, result, preview, w, h),
  };
}

export const DOES_NOT_FIT = 'That piece does not fit there.';

export function shapesStatusText(result, { checked = false } = {}) {
  if (result.status === 'solved') return 'Solved! Every piece is in and the board is full.';
  if (result.status === 'invalid') return 'Something is wrong: pieces overlap or stick out.';
  const left = result.total - result.placed;
  const pieces = `${left} ${left === 1 ? 'piece' : 'pieces'}`;
  if (checked) return `No rule is broken so far. ${pieces} still to place.`;
  return `${pieces} to place. Drag from the tray; pieces do not turn.`;
}
