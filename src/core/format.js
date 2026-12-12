// Versioned JSON format for a Bridges puzzle. Pure: no DOM, no Three.js.
//
// {
//   "version": 1, "genre": "bridges", "width": 7, "height": 7,
//   "islands": [{"x": 0, "y": 0, "n": 3}, ...],
//   "seed": 12345, "generator_version": "random-instance-1"
// }
//
// validate() reports problems and never throws on bad input.
// serialise() writes keys in one fixed order, so parse -> serialise returns
// the same bytes for any text that serialise() itself produced.

import { inBounds } from './grid.js';

export const FORMAT_VERSION = 1;
export const GENRE = 'bridges';
export const MAX_SIZE = 64;
export const MAX_SEED = 4294967295;
export const MIN_N = 1;
export const MAX_N = 8;

const TOP_KEYS = ['version', 'genre', 'width', 'height', 'islands', 'seed', 'generator_version'];
const ISLAND_KEYS = ['x', 'y', 'n'];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function problem(code, path, message) {
  return { code, path, message };
}

function checkSize(out, value, key) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_SIZE) {
    out.push(problem('size', key, `${key} must be an integer from 1 to ${MAX_SIZE}`));
    return false;
  }
  return true;
}

function checkKeys(out, obj, allowed, path) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      out.push(problem('unknown-key', path ? `${path}.${key}` : key, `unknown key "${key}"`));
    }
  }
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      out.push(problem('missing-key', path ? `${path}.${key}` : key, `missing key "${key}"`));
    }
  }
}

// Returns a list of {code, path, message}. Empty list means valid.
export function validate(puzzle) {
  const out = [];
  if (!isPlainObject(puzzle)) {
    out.push(problem('not-object', '', 'puzzle must be an object'));
    return out;
  }
  checkKeys(out, puzzle, TOP_KEYS, '');
  if (Object.prototype.hasOwnProperty.call(puzzle, 'version') && puzzle.version !== FORMAT_VERSION) {
    out.push(problem('version', 'version', `version must be ${FORMAT_VERSION}`));
  }
  if (Object.prototype.hasOwnProperty.call(puzzle, 'genre') && puzzle.genre !== GENRE) {
    out.push(problem('genre', 'genre', `genre must be "${GENRE}"`));
  }
  const widthOk = Object.prototype.hasOwnProperty.call(puzzle, 'width') && checkSize(out, puzzle.width, 'width');
  const heightOk = Object.prototype.hasOwnProperty.call(puzzle, 'height') && checkSize(out, puzzle.height, 'height');
  if (Object.prototype.hasOwnProperty.call(puzzle, 'seed')) {
    if (!Number.isInteger(puzzle.seed) || puzzle.seed < 0 || puzzle.seed > MAX_SEED) {
      out.push(problem('seed', 'seed', `seed must be an integer from 0 to ${MAX_SEED}`));
    }
  }
  if (Object.prototype.hasOwnProperty.call(puzzle, 'generator_version')) {
    if (typeof puzzle.generator_version !== 'string' || puzzle.generator_version === '') {
      out.push(problem('generator_version', 'generator_version', 'generator_version must be a non-empty string'));
    }
  }
  if (Object.prototype.hasOwnProperty.call(puzzle, 'islands')) {
    if (!Array.isArray(puzzle.islands)) {
      out.push(problem('islands', 'islands', 'islands must be an array'));
    } else {
      if (puzzle.islands.length === 0) {
        out.push(problem('islands', 'islands', 'islands must not be empty'));
      }
      const seen = new Map();
      puzzle.islands.forEach((island, i) => {
        const path = `islands[${i}]`;
        if (!isPlainObject(island)) {
          out.push(problem('island-shape', path, 'island must be an object {x, y, n}'));
          return;
        }
        checkKeys(out, island, ISLAND_KEYS, path);
        if (!Number.isInteger(island.n) || island.n < MIN_N || island.n > MAX_N) {
          out.push(problem('island-n', `${path}.n`, `n must be an integer from ${MIN_N} to ${MAX_N}`));
        }
        if (!Number.isInteger(island.x) || !Number.isInteger(island.y)) {
          out.push(problem('island-shape', path, 'x and y must be integers'));
          return;
        }
        if (widthOk && heightOk && !inBounds(puzzle.width, puzzle.height, island.x, island.y)) {
          out.push(problem('island-out-of-bounds', path, `island (${island.x}, ${island.y}) is outside the grid`));
          return;
        }
        const key = `${island.x},${island.y}`;
        if (seen.has(key)) {
          out.push(problem('island-duplicate', path, `island ${i} is on the same cell as island ${seen.get(key)}`));
        } else {
          seen.set(key, i);
        }
      });
    }
  }
  return out;
}

// Canonical text: fixed key order, one island per line, trailing newline.
// Throws if the puzzle is not valid (so a bad puzzle is never written out).
export function serialise(puzzle) {
  const problems = validate(puzzle);
  if (problems.length > 0) {
    throw new Error(`cannot serialise an invalid puzzle: ${problems.map((p) => p.message).join('; ')}`);
  }
  const islands = puzzle.islands
    .map((i) => `    {"x": ${i.x}, "y": ${i.y}, "n": ${i.n}}`)
    .join(',\n');
  return [
    '{',
    `  "version": ${puzzle.version},`,
    `  "genre": ${JSON.stringify(puzzle.genre)},`,
    `  "width": ${puzzle.width},`,
    `  "height": ${puzzle.height},`,
    '  "islands": [',
    islands,
    '  ],',
    `  "seed": ${puzzle.seed},`,
    `  "generator_version": ${JSON.stringify(puzzle.generator_version)}`,
    '}',
    '',
  ].join('\n');
}

// Returns {puzzle, problems}. puzzle is null when anything is wrong.
export function parse(text) {
  if (typeof text !== 'string') {
    return { puzzle: null, problems: [problem('json', '', 'input must be a string')] };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { puzzle: null, problems: [problem('json', '', `not valid JSON: ${err.message}`)] };
  }
  const problems = validate(data);
  if (problems.length > 0) return { puzzle: null, problems };
  return { puzzle: data, problems };
}
