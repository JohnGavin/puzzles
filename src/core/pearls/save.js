// Saved Pearls settings and progress as text. Pure: no DOM, no localStorage (the
// UI layer does the storage call). Bridges keeps its own keys (../save.js).
//
// Settings: {"v":1,"grid":false,"size":7,"difficulty":"easy"}
// One record per level (size and difficulty):
//   {"v":1,"size":7,"difficulty":"easy","puzzle":{...},"lines":[edge,...],"marks":[edge,...],"shown":["..."]}
// The whole puzzle is stored, so a later change to the pool cannot swap the
// board under saved lines.
//
// A board state is {lines, marks}: two sorted lists of edge ids (topology.js).
// An edge is in at most one of them.
//
// The readers never throw, whatever text they are given.

import { validate } from './format.js';
import { topologyFor } from '../topology.js';
import { POOL_SIZES, POOL_LEVELS } from './pool.js';

export const SAVE_VERSION = 1;
export const SHOWN_LIMIT = 50;
export const SETTINGS_KEY = `pearls.v${SAVE_VERSION}.settings`;
export const DEFAULT_SETTINGS = Object.freeze({ grid: false, size: 7, difficulty: 'easy' });
export const EMPTY_STATE = Object.freeze({ lines: Object.freeze([]), marks: Object.freeze([]) });

export const levelKey = ({ size, difficulty }) => `pearls.v${SAVE_VERSION}.level.${size}.${difficulty}`;

export const canonicalState = ({ lines, marks }) => ({ lines: [...lines].sort(), marks: [...marks].sort() });

// "x,y|x,y" -> {a, b}, the form check() takes.
export function segmentOf(edge) {
  const [a, b] = edge.split('|');
  return { a, b };
}

function readObject(text) {
  if (typeof text !== 'string') return null;
  try {
    const data = JSON.parse(text);
    return data !== null && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export function serialiseSettings({ grid, size, difficulty }) {
  return JSON.stringify({ v: SAVE_VERSION, grid, size, difficulty });
}

// Always returns usable settings: any field that is missing or wrong takes its default.
export function readSettings(text) {
  const data = readObject(text);
  const out = { ...DEFAULT_SETTINGS };
  if (data === null || data.v !== SAVE_VERSION) return out;
  if (typeof data.grid === 'boolean') out.grid = data.grid;
  if (POOL_SIZES.includes(data.size)) out.size = data.size;
  if (POOL_LEVELS.includes(data.difficulty)) out.difficulty = data.difficulty;
  return out;
}

export function serialiseLevel({ size, difficulty }, { puzzle, state, shown = [] }) {
  const { lines, marks } = canonicalState(state);
  return JSON.stringify({ v: SAVE_VERSION, size, difficulty, puzzle, lines, marks, shown: shown.slice(-SHOWN_LIMIT) });
}

// The state, or null when any entry is not an edge of the board or is repeated.
function readState(data, puzzle) {
  const topology = topologyFor(puzzle.topology);
  const free = new Set();
  for (const node of topology.nodes()) {
    for (const other of topology.neighbours(node)) free.add(topology.edgeBetween(node, other));
  }
  for (const list of [data.lines, data.marks]) {
    // delete: each edge may be used only once, in one list.
    if (!Array.isArray(list) || !list.every((edge) => free.delete(edge))) return null;
  }
  return canonicalState(data);
}

// {ok: true, puzzle, state, shown, stateLost} or {ok: false, reason}.
// A good puzzle with a bad state keeps the puzzle and sets stateLost.
export function readLevel(text, { size, difficulty }) {
  const fail = (reason) => ({ ok: false, reason });
  const data = readObject(text);
  if (data === null) return fail('not-an-object');
  if (data.v !== SAVE_VERSION) return fail('wrong-version');
  if (data.size !== size || data.difficulty !== difficulty) return fail('wrong-level');
  const { puzzle } = data;
  if (puzzle?.topology?.w !== size || puzzle?.topology?.h !== size) return fail('bad-puzzle');
  if (validate(puzzle).length > 0) return fail('bad-puzzle');
  const state = readState(data, puzzle);
  const shown = Array.isArray(data.shown) ? data.shown.filter((s) => typeof s === 'string').slice(-SHOWN_LIMIT) : [];
  return { ok: true, puzzle, state: state ?? EMPTY_STATE, shown, stateLost: state === null };
}
