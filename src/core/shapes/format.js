// The data format of a Shapes board. Pure.
//
//   {"version":1,"type":"shapes","size":5,"pieces":["###/.#.", ...], ...}
//
// A piece is its rows joined by "/", "#" a square and "." a gap, in the one
// orientation it must be placed: pieces are never turned or flipped. It has no
// empty row or column round it and its squares are joined edge to edge.

import { MAX_SIZE, MIN_SIZE, MAX_PIECES } from './limits.js';

export const FORMAT_VERSION = 1;

// "##/#." -> {cells: [[x, y], ...], w, h}. Cells are listed row by row.
export function shapeOf(text) {
  const rows = text.split('/');
  const cells = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') cells.push([x, y]);
  });
  return { cells, w: rows[0].length, h: rows.length };
}

// The text of a set of cells, moved so that it starts at column 0 and row 0.
export function textOf(cells) {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  const w = Math.max(...cells.map((c) => c[0])) - minX + 1;
  const h = Math.max(...cells.map((c) => c[1])) - minY + 1;
  const grid = Array.from({ length: h }, () => new Array(w).fill('.'));
  for (const [x, y] of cells) grid[y - minY][x - minX] = '#';
  return grid.map((row) => row.join('')).join('/');
}

function joined(cells) {
  const left = new Set(cells.map(([x, y]) => `${x},${y}`));
  const stack = [cells[0]];
  left.delete(`${cells[0][0]},${cells[0][1]}`);
  while (stack.length > 0) {
    const [x, y] = stack.pop();
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (left.delete(`${a},${b}`)) stack.push([a, b]);
    }
  }
  return left.size === 0;
}

function pieceProblem(text, size) {
  if (typeof text !== 'string' || !/^[#.]+(\/[#.]+)*$/.test(text)) return 'is not rows of # and .';
  const rows = text.split('/');
  if (rows.some((r) => r.length !== rows[0].length)) return 'has rows of different lengths';
  if (rows.length > size || rows[0].length > size) return 'does not fit the board';
  const { cells } = shapeOf(text);
  if (cells.length === 0) return 'has no square';
  if (textOf(cells) !== text) return 'has an empty row or column';
  if (!joined(cells)) return 'is in separate parts';
  return null;
}

// A list of problems; empty when the puzzle is valid. Never throws.
export function validate(puzzle) {
  if (puzzle === null || typeof puzzle !== 'object') return ['not an object'];
  const out = [];
  if (puzzle.version !== FORMAT_VERSION) out.push('wrong version');
  if (puzzle.type !== 'shapes') out.push('wrong type');
  const { size, pieces } = puzzle;
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) return [...out, 'bad size'];
  if (!Array.isArray(pieces) || pieces.length === 0 || pieces.length > MAX_PIECES) return [...out, 'bad piece list'];
  pieces.forEach((text, i) => {
    const problem = pieceProblem(text, size);
    if (problem) out.push(`piece ${i} ${problem}`);
  });
  if (out.length > 0) return out;
  const area = pieces.reduce((sum, text) => sum + shapeOf(text).cells.length, 0);
  if (area !== size * size) out.push(`the pieces have ${area} squares, the board ${size * size}`);
  return out;
}
