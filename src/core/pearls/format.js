// Versioned JSON format for a Pearls puzzle. Pure: no DOM, no Three.js.
//
// {
//   "version": 1, "genre": "pearls",
//   "topology": {"kind": "square", "w": 5, "h": 5},
//   "pearls": [{"node": "0,0", "colour": "black"}, ...],
//   "seed": 12345, "generator_version": "random-pearls-1"
// }
//
// Node ids are opaque strings issued by the topology (see ../topology.js).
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
import { topologyFor } from '../topology.js';

export { MAX_SEED };
// Smaller than the shared limit: the solver recurses once per node, and a 50x50
// board overflowed the stack.
export const MAX_SIZE = 32;
export const FORMAT_VERSION = 1;
export const GENRE = 'pearls';
export const COLOURS = Object.freeze(['white', 'black']);

const TOP_KEYS = ['version', 'genre', 'topology', 'pearls', 'seed', 'generator_version'];
const TOPOLOGY_KEYS = ['kind', 'w', 'h'];
const PEARL_KEYS = ['node', 'colour'];

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// Returns the topology named by `spec`, or null after reporting what is wrong.
function buildTopology(out, spec) {
  if (!isPlainObject(spec)) {
    out.push(problem('topology', 'topology', 'topology must be an object {kind, w, h}'));
    return null;
  }
  checkKeys(out, spec, TOPOLOGY_KEYS, 'topology');
  if (spec.kind !== 'square') {
    out.push(problem('topology', 'topology.kind', 'topology kind must be "square"'));
    return null;
  }
  const wOk = has(spec, 'w') && checkSize(out, spec.w, 'topology.w', MAX_SIZE);
  const hOk = has(spec, 'h') && checkSize(out, spec.h, 'topology.h', MAX_SIZE);
  return wOk && hOk ? topologyFor(spec) : null;
}

// Returns a list of {code, path, message}. Empty list means valid. Passing a
// `topology` object uses it instead of the one named by the puzzle (for tests
// and for topologies with no name yet).
export function validate(puzzle, topology) {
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
  let board = topology || null;
  if (!board && has(puzzle, 'topology')) board = buildTopology(out, puzzle.topology);
  if (topology && topology.nodes().length > MAX_SIZE * MAX_SIZE) {
    out.push(problem('size', 'topology', `the board must have at most ${MAX_SIZE * MAX_SIZE} nodes`));
  }
  if (has(puzzle, 'pearls')) {
    if (!Array.isArray(puzzle.pearls)) {
      out.push(problem('pearls', 'pearls', 'pearls must be an array'));
    } else {
      if (puzzle.pearls.length === 0) out.push(problem('pearls', 'pearls', 'pearls must not be empty'));
      const nodes = board ? new Set(board.nodes()) : null;
      const seen = new Set();
      puzzle.pearls.forEach((pearl, i) => {
        const path = `pearls[${i}]`;
        if (!isPlainObject(pearl)) {
          out.push(problem('pearl-shape', path, 'pearl must be an object {node, colour}'));
          return;
        }
        checkKeys(out, pearl, PEARL_KEYS, path);
        if (!COLOURS.includes(pearl.colour)) {
          out.push(problem('pearl-colour', `${path}.colour`, 'colour must be "white" or "black"'));
        }
        if (typeof pearl.node !== 'string') {
          out.push(problem('pearl-shape', `${path}.node`, 'node must be a string'));
          return;
        }
        if (nodes && !nodes.has(pearl.node)) {
          out.push(problem('pearl-off-board', `${path}.node`, `node "${pearl.node}" is not on the board`));
        }
        if (seen.has(pearl.node)) {
          out.push(problem('pearl-duplicate', path, `two pearls on node "${pearl.node}"`));
        }
        seen.add(pearl.node);
      });
    }
  }
  return out;
}

// Canonical text: fixed key order, one pearl per line, trailing newline.
// Throws if the puzzle is not valid (so a bad puzzle is never written out).
export function serialise(puzzle) {
  const problems = validate(puzzle);
  if (problems.length > 0) {
    throw new Error(`cannot serialise an invalid puzzle: ${problems.map((p) => p.message).join('; ')}`);
  }
  const t = puzzle.topology;
  const pearls = puzzle.pearls
    .map((p) => `    {"node": ${JSON.stringify(p.node)}, "colour": ${JSON.stringify(p.colour)}}`)
    .join(',\n');
  return [
    '{',
    `  "version": ${puzzle.version},`,
    `  "genre": ${JSON.stringify(puzzle.genre)},`,
    `  "topology": {"kind": ${JSON.stringify(t.kind)}, "w": ${t.w}, "h": ${t.h}},`,
    '  "pearls": [',
    pearls,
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
