// Versioned JSON format for a Fences puzzle, and the board arithmetic every
// Fences module shares. Pure: no DOM, no Three.js.
//
// {
//   "version": 1, "genre": "fences",
//   "width": 5, "height": 5,
//   "clues": [{"cell": "0,0", "n": 2}, ...],
//   "seed": 12345, "generator_version": "fences-pool-1"
// }
//
// A board of width x height CELLS has (width + 1) x (height + 1) DOTS. Dot ids
// are "x,y" as in topology.js (squareTopology(width + 1, height + 1)); an edge
// joins two neighbouring dots and has the id the topology gives it ("a|b", the
// earlier dot first). A cell is named "x,y" too. A clue n is how many of the
// cell's four sides carry a line, 0 to 3.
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
import { squareTopology } from '../topology.js';

export { MAX_SEED };
// Cells on a side. The solver recurses once per decision, so the board is bounded.
export const MAX_SIZE = 16;
export const FORMAT_VERSION = 1;
export const GENRE = 'fences';
export const MAX_CLUE = 3;

const TOP_KEYS = ['version', 'genre', 'width', 'height', 'clues', 'seed', 'generator_version'];
const CLUE_KEYS = ['cell', 'n'];
const CELL_ID = /^(0|[1-9][0-9]*),(0|[1-9][0-9]*)$/;

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// "x,y" -> {x, y}, or null when the text is not a cell id.
export function parseCell(id) {
  if (typeof id !== 'string' || !CELL_ID.test(id)) return null;
  const [x, y] = id.split(',').map(Number);
  return { x, y };
}

// The dot graph of a board of `width` x `height` cells.
export const dotsFor = ({ width, height }) => squareTopology(width + 1, height + 1);

// The ids of the four edges round cell (x, y): top, bottom, left, right.
export function cellSides(topology, x, y) {
  const dot = (i, j) => `${i},${j}`;
  return [
    topology.edgeBetween(dot(x, y), dot(x + 1, y)),
    topology.edgeBetween(dot(x, y + 1), dot(x + 1, y + 1)),
    topology.edgeBetween(dot(x, y), dot(x, y + 1)),
    topology.edgeBetween(dot(x + 1, y), dot(x + 1, y + 1)),
  ];
}

// "x,y|x,y" -> {a, b}, the form check() takes.
export function segmentOf(edge) {
  const [a, b] = edge.split('|');
  return { a, b };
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
  if (has(puzzle, 'clues')) {
    if (!Array.isArray(puzzle.clues)) {
      out.push(problem('clues', 'clues', 'clues must be an array'));
    } else {
      if (puzzle.clues.length === 0) out.push(problem('clues', 'clues', 'clues must not be empty'));
      const seen = new Set();
      puzzle.clues.forEach((clue, i) => {
        const path = `clues[${i}]`;
        if (!isPlainObject(clue)) {
          out.push(problem('clue-shape', path, 'clue must be an object {cell, n}'));
          return;
        }
        checkKeys(out, clue, CLUE_KEYS, path);
        if (!Number.isInteger(clue.n) || clue.n < 0 || clue.n > MAX_CLUE) {
          out.push(problem('clue-number', `${path}.n`, `n must be an integer from 0 to ${MAX_CLUE}`));
        }
        const cell = parseCell(clue.cell);
        if (cell === null) {
          out.push(problem('clue-shape', `${path}.cell`, 'cell must be a string "x,y"'));
          return;
        }
        if (wOk && hOk && (cell.x >= puzzle.width || cell.y >= puzzle.height)) {
          out.push(problem('clue-off-board', `${path}.cell`, `cell "${clue.cell}" is not on the board`));
        }
        if (seen.has(clue.cell)) out.push(problem('clue-duplicate', path, `two clues on cell "${clue.cell}"`));
        seen.add(clue.cell);
      });
    }
  }
  return out;
}

// Canonical text: fixed key order, one clue per line, trailing newline. Throws
// if the puzzle is not valid (so a bad puzzle is never written out).
export function serialise(puzzle) {
  const problems = validate(puzzle);
  if (problems.length > 0) {
    throw new Error(`cannot serialise an invalid puzzle: ${problems.map((p) => p.message).join('; ')}`);
  }
  const clues = puzzle.clues.map((c) => `    {"cell": ${JSON.stringify(c.cell)}, "n": ${c.n}}`).join(',\n');
  return [
    '{',
    `  "version": ${puzzle.version},`,
    `  "genre": ${JSON.stringify(puzzle.genre)},`,
    `  "width": ${puzzle.width},`,
    `  "height": ${puzzle.height},`,
    '  "clues": [',
    clues,
    '  ],',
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
