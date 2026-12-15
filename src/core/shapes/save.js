// Saved Shapes settings and progress as text. Pure: no DOM, no localStorage.
//
// Settings: {"v":1,"size":5,"difficulty":"easy"}
// One record per level (size and difficulty):
//   {"v":1,"size":5,"difficulty":"easy","puzzle":{...},"placed":[[piece,x,y],...],"shown":["..."]}
// The whole puzzle is stored, so a later change to the pool cannot swap the
// board under saved pieces.
//
// The readers never throw, whatever text they are given.

import { validate } from './format.js';
import { check, sortState } from './rules.js';
import { POOL_SIZES, POOL_LEVELS } from './pool.js';

export const SAVE_VERSION = 1;
export const SHOWN_LIMIT = 50;
export const SETTINGS_KEY = `shapes.v${SAVE_VERSION}.settings`;
export const DEFAULT_SETTINGS = Object.freeze({ size: 5, difficulty: 'easy' });
export const EMPTY_STATE = Object.freeze([]);

export const levelKey = ({ size, difficulty }) => `shapes.v${SAVE_VERSION}.level.${size}.${difficulty}`;

function readObject(text) {
  if (typeof text !== 'string') return null;
  try {
    const data = JSON.parse(text);
    return data !== null && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export function serialiseSettings({ size, difficulty }) {
  return JSON.stringify({ v: SAVE_VERSION, size, difficulty });
}

// Always returns usable settings: any field that is missing or wrong takes its default.
export function readSettings(text) {
  const data = readObject(text);
  const out = { ...DEFAULT_SETTINGS };
  if (data === null || data.v !== SAVE_VERSION) return out;
  if (POOL_SIZES.includes(data.size)) out.size = data.size;
  if (POOL_LEVELS.includes(data.difficulty)) out.difficulty = data.difficulty;
  return out;
}

export function serialiseLevel({ size, difficulty }, { puzzle, state, shown = [] }) {
  const placed = sortState(state);
  return JSON.stringify({ v: SAVE_VERSION, size, difficulty, puzzle, placed, shown: shown.slice(-SHOWN_LIMIT) });
}

// The state, or null when any entry is malformed or breaks a rule.
function readState(list, puzzle) {
  const entry = (p) => Array.isArray(p) && p.length === 3 && p.every(Number.isInteger) && p[0] >= 0;
  if (!Array.isArray(list) || list.length > puzzle.pieces.length || !list.every(entry)) return null;
  return check(puzzle, list).status === 'invalid' ? null : sortState(list);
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
  if (puzzle?.size !== size || validate(puzzle).length > 0) return fail('bad-puzzle');
  const state = readState(data.placed, puzzle);
  const shown = Array.isArray(data.shown) ? data.shown.filter((s) => typeof s === 'string').slice(-SHOWN_LIMIT) : [];
  return { ok: true, puzzle, state: state ?? EMPTY_STATE, shown, stateLost: state === null };
}
