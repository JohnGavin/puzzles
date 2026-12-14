// Where the Shapes board and tray sit on the canvas, in CSS pixels. The drawing
// (shapes_viewmodel.js) and the pointer logic (input/shapes_logic.js) both use
// this, so they cannot drift apart. Pure.

import { shapeOf } from '../core/shapes/format.js';

export const TOUCH = 44; // smallest hit target
const EDGE = 4; // round the board
const GAP = 8; // between board and tray
const MIN_CELL = 24;

// Rows of boxes, one per piece in piece order, each at least a touch target.
export function packTray(pieces, width, unit) {
  const boxes = pieces.map((text) => {
    const { w, h } = shapeOf(text);
    return { w: Math.max(TOUCH, w * unit + 8), h: Math.max(TOUCH, h * unit + 8) };
  });
  const rows = [];
  for (const box of boxes) {
    const row = rows.at(-1);
    if (row && row.w + box.w <= width) {
      row.boxes.push(box);
      row.w += box.w;
      row.h = Math.max(row.h, box.h);
    } else rows.push({ boxes: [box], w: box.w, h: box.h });
  }
  const slots = [];
  let y = 0;
  for (const row of rows) {
    let x = (width - row.w) / 2;
    for (const box of row.boxes) {
      slots.push({ x, y, w: box.w, h: row.h });
      x += box.w;
    }
    y += row.h;
  }
  return { slots, height: y };
}

// {cell, board: {x, y, side}, unit, slots}. The tray's squares are kept readable
// first (10 px, then 8, 6, 4), then the board's squares are made as large as they
// can be, then the tray takes what room is left.
export function layoutShapes(width, height, puzzle) {
  const n = puzzle.size;
  const widest = Math.max(MIN_CELL, Math.floor((width - 2 * EDGE) / n));
  const room = (cell) => height - n * cell - GAP - 2 * EDGE;
  let cell = widest;
  let unit = 0;
  for (const wanted of [10, 8, 6, 4]) {
    for (let c = widest; c >= MIN_CELL && unit === 0; c--) {
      if (packTray(puzzle.pieces, width, wanted).height <= room(c)) [cell, unit] = [c, wanted];
    }
    if (unit !== 0) break;
  }
  // A canvas too short even for that (the page then scrolls): smallest of both.
  if (unit === 0) [cell, unit] = [MIN_CELL, 4];
  while (unit < Math.min(18, cell) && packTray(puzzle.pieces, width, unit + 1).height <= room(cell)) unit++;
  const side = n * cell;
  const board = { x: Math.round((width - side) / 2), y: EDGE, side };
  const top = board.y + side + GAP;
  const slots = packTray(puzzle.pieces, width, unit).slots.map((s) => ({ ...s, y: s.y + top }));
  return { cell, board, unit, slots };
}
