// Versioned JSON format for a Lamps puzzle, and the board arithmetic every Lamps
// module shares. Pure: no DOM, no Three.js.
//
// {
//   "version": 1, "genre": "lamps",
//   "width": 7, "height": 7,
//   "walls": [{"cell": "1,0"}, {"cell": "3,2", "n": 2}],
//   "seed": 12345, "generator_version": "lamps-pool-1"
// }
//
// A cell is named "x,y", x growing right and y down. A wall is black; its
// optional n (0 to 4) is how many lamps touch it on its four sides. Every other
// cell is white.
//
// validate() reports problems and never throws on bad input.

import {
  MAX_SEED,
  isPlainObject,
  problem,
  checkSize,
  checkKeys,
  checkProvenance,
  parseWith,
} from '../format_common.js';

export { MAX_SEED };
// Cells on a side. The solver recurses once per decision, so the board is bounded.
export const MAX_SIZE = 16;
export const FORMAT_VERSION = 1;
export const GENRE = 'lamps';
export const MAX_CLUE = 4;

const TOP_KEYS = ['version', 'genre', 'width', 'height', 'walls', 'seed', 'generator_version'];
const CELL_ID = /^(0|[1-9][0-9]*),(0|[1-9][0-9]*)$/;
const STEPS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// "x,y" -> {x, y}, or null when the text is not a cell id.
export function parseCell(id) {
  if (typeof id !== 'string' || !CELL_ID.test(id)) return null;
  const [x, y] = id.split(',').map(Number);
  return { x, y };
}

// The white cells of a valid puzzle and what touches what.
//   white      cell ids, row by row
//   walls      Map: wall cell id -> n or null
//   sight      Map: white id -> the other white ids in its row and column, up to
//              the first wall or edge
//   beside     Map: wall id -> the white ids on its four sides
export function boardOf(puzzle) {
  const { width, height } = puzzle;
  const walls = new Map(puzzle.walls.map((w) => [w.cell, w.n ?? null]));
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const open = (x, y) => inside(x, y) && !walls.has(`${x},${y}`);
  const white = [];
  const sight = new Map();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!open(x, y)) continue;
      const seen = [];
      for (const [dx, dy] of STEPS) {
        for (let i = 1; open(x + dx * i, y + dy * i); i++) seen.push(`${x + dx * i},${y + dy * i}`);
      }
      white.push(`${x},${y}`);
      sight.set(`${x},${y}`, seen);
    }
  }
  const beside = new Map();
  for (const cell of walls.keys()) {
    const { x, y } = parseCell(cell);
    beside.set(cell, STEPS.filter(([dx, dy]) => open(x + dx, y + dy)).map(([dx, dy]) => `${x + dx},${y + dy}`));
  }
  return { white, walls, sight, beside };
}

// Returns a list of {code, path, message}. Empty list means valid.
export function validate(puzzle) {
  const out = [];
  if (!isPlainObject(puzzle)) {
    out.push(problem('not-object', '', 'puzzle must be an object'));
    return out;
  }
  checkKeys(out, puzzle, TOP_KEYS, '');
  if (has(puzzle, 'version') && puzzle.version !== FORMAT_VERSION) {
    out.push(problem('version', 'version', `version must be ${FORMAT_VERSION}`));
  }
  if (has(puzzle, 'genre') && puzzle.genre !== GENRE) {
    out.push(problem('genre', 'genre', `genre must be "${GENRE}"`));
  }
  checkProvenance(out, puzzle);
  const wOk = has(puzzle, 'width') && checkSize(out, puzzle.width, 'width', MAX_SIZE);
  const hOk = has(puzzle, 'height') && checkSize(out, puzzle.height, 'height', MAX_SIZE);
  if (has(puzzle, 'walls')) {
    if (!Array.isArray(puzzle.walls)) {
      out.push(problem('walls', 'walls', 'walls must be an array'));
    } else {
      const seen = new Set();
      puzzle.walls.forEach((wall, i) => {
        const path = `walls[${i}]`;
        if (!isPlainObject(wall) || !Object.keys(wall).every((k) => k === 'cell' || k === 'n')) {
          out.push(problem('wall-shape', path, 'wall must be an object {cell} or {cell, n}'));
          return;
        }
        if (has(wall, 'n') && (!Number.isInteger(wall.n) || wall.n < 0 || wall.n > MAX_CLUE)) {
          out.push(problem('wall-number', `${path}.n`, `n must be an integer from 0 to ${MAX_CLUE}`));
        }
        const cell = parseCell(wall.cell);
        if (cell === null) {
          out.push(problem('wall-shape', `${path}.cell`, 'cell must be a string "x,y"'));
          return;
        }
        if (wOk && hOk && (cell.x >= puzzle.width || cell.y >= puzzle.height)) {
          out.push(problem('wall-off-board', `${path}.cell`, `cell "${wall.cell}" is not on the board`));
        }
        if (seen.has(wall.cell)) out.push(problem('wall-duplicate', path, `two walls on cell "${wall.cell}"`));
        seen.add(wall.cell);
      });
      if (wOk && hOk && seen.size >= puzzle.width * puzzle.height) {
        out.push(problem('walls', 'walls', 'at least one cell must be white'));
      }
    }
  }
  return out;
}

// Canonical text: fixed key order, one wall per line, trailing newline. Throws
// if the puzzle is not valid (so a bad puzzle is never written out).
export function serialise(puzzle) {
  const problems = validate(puzzle);
  if (problems.length > 0) {
    throw new Error(`cannot serialise an invalid puzzle: ${problems.map((p) => p.message).join('; ')}`);
  }
  const walls = puzzle.walls
    .map((w) => `    {"cell": ${JSON.stringify(w.cell)}${w.n === undefined ? '' : `, "n": ${w.n}`}}`)
    .join(',\n');
  return [
    '{',
    `  "version": ${puzzle.version},`,
    `  "genre": ${JSON.stringify(puzzle.genre)},`,
    `  "width": ${puzzle.width},`,
    `  "height": ${puzzle.height},`,
    walls === '' ? '  "walls": [],' : `  "walls": [\n${walls}\n  ],`,
    `  "seed": ${puzzle.seed},`,
    `  "generator_version": ${JSON.stringify(puzzle.generator_version)}`,
    '}',
    '',
  ].join('\n');
}

// Returns {puzzle, problems}. puzzle is null when anything is wrong.
export function parse(text) {
  return parseWith((data) => validate(data), text);
}
