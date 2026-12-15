// Shapes rules. Pure. A state is the list of placed pieces, [piece, x, y] with
// (x, y) the board cell of the top left corner of the piece's box, sorted by
// piece. Solved: every piece is placed, inside the board, with no overlap. The
// areas add up to the board (format.validate), so that also means no gap.

import { shapeOf } from './format.js';

export const sortState = (state) => [...state].sort((a, b) => a[0] - b[0]);

// The board cells (y * size + x) of one piece at (x, y), or null if any is outside.
export function cellsAt(size, text, x, y) {
  const out = [];
  for (const [cx, cy] of shapeOf(text).cells) {
    const bx = x + cx;
    const by = y + cy;
    if (bx < 0 || by < 0 || bx >= size || by >= size) return null;
    out.push(by * size + bx);
  }
  return out;
}

// cell -> index of the piece on it. `except` leaves one piece out.
export function occupancy(puzzle, state, except = -1) {
  const out = new Map();
  for (const [piece, x, y] of state) {
    if (piece === except) continue;
    for (const cell of cellsAt(puzzle.size, puzzle.pieces[piece], x, y) ?? []) out.set(cell, piece);
  }
  return out;
}

// Whether `piece` may be put at (x, y): inside the board and on no other piece.
export function fits(puzzle, state, piece, x, y) {
  const cells = cellsAt(puzzle.size, puzzle.pieces[piece], x, y);
  if (cells === null) return false;
  const taken = occupancy(puzzle, state, piece);
  return cells.every((c) => !taken.has(c));
}

// The state with `piece` moved to (x, y), or returned to the tray when at is null.
export function move(state, piece, at) {
  const rest = state.filter((p) => p[0] !== piece);
  return sortState(at === null ? rest : [...rest, [piece, at[0], at[1]]]);
}

// {status: 'solved' | 'unsolved' | 'invalid', violations, placed, total}
export function check(puzzle, state) {
  const violations = [];
  const seen = new Set();
  const taken = new Set();
  for (const [piece, x, y] of state) {
    if (puzzle.pieces[piece] === undefined || seen.has(piece)) {
      violations.push({ rule: 'once', piece });
      continue;
    }
    seen.add(piece);
    const cells = cellsAt(puzzle.size, puzzle.pieces[piece], x, y);
    if (cells === null) violations.push({ rule: 'inside', piece });
    else if (cells.some((c) => taken.has(c))) violations.push({ rule: 'overlap', piece });
    for (const c of cells ?? []) taken.add(c);
  }
  const total = puzzle.pieces.length;
  let status = 'unsolved';
  if (violations.length > 0) status = 'invalid';
  else if (total > 0 && seen.size === total && taken.size === puzzle.size * puzzle.size) status = 'solved';
  return { status, violations, placed: seen.size, total };
}
