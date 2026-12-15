// Saved settings and progress as text. Pure: no DOM, no Three.js, no
// localStorage (the UI layer does the storage call, inside try/catch).
//
// Settings: {"v":2,"grid":false,"circles":false,"size":7,"difficulty":"easy"}
// One record per level (size and difficulty):
//   {"v":2,"size":7,"difficulty":"easy","puzzle":{...},"bridges":[[a,b,n],...],"shown":["..."]}
// The whole puzzle is stored, so a later change to the generator cannot swap the
// board under saved bridges. Version 1 data used other keys and is ignored.
// `shown` lists the pool boards already seen at this level (see ui/pool_session.js).
// A record from before the pool has `recent` instead: its puzzle and bridges load
// as before, and `shown` starts empty.
//
// The readers never throw, whatever text they are given.

import { validate } from './format.js';
import { eligiblePairs, pairKey } from './bridges/rules.js';
import { SIZES, DIFFICULTIES } from './bridges/difficulty.js';

export const SAVE_VERSION = 2;
export const SHOWN_LIMIT = 50;
const MAX_BRIDGES = 400;

export const SETTINGS_KEY = `puzzles.bridges.v${SAVE_VERSION}.settings`;
export const DEFAULT_SETTINGS = Object.freeze({ grid: false, circles: false, size: 7, difficulty: 'easy' });

export function levelKey({ size, difficulty }) {
  return `puzzles.bridges.v${SAVE_VERSION}.level.${size}.${difficulty}`;
}

// Canonical bridge list: a < b, count 1 or 2, sorted by (a, b).
export function canonicalBridges(bridges) {
  return bridges
    .filter((b) => b.count > 0)
    .map((b) => ({ a: Math.min(b.a, b.b), b: Math.max(b.a, b.b), count: b.count }))
    .sort((p, q) => p.a - q.a || p.b - q.b);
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

export function serialiseSettings({ grid, circles, size, difficulty }) {
  return JSON.stringify({ v: SAVE_VERSION, grid, circles, size, difficulty });
}

// Always returns usable settings: any field that is missing or wrong takes its default.
export function readSettings(text) {
  const data = readObject(text);
  const out = { ...DEFAULT_SETTINGS };
  if (data === null || data.v !== SAVE_VERSION) return out;
  if (typeof data.grid === 'boolean') out.grid = data.grid;
  if (typeof data.circles === 'boolean') out.circles = data.circles;
  if (SIZES.includes(data.size)) out.size = data.size;
  if (DIFFICULTIES.includes(data.difficulty)) out.difficulty = data.difficulty;
  return out;
}

export function serialiseLevel({ size, difficulty }, { puzzle, bridges, shown = [] }) {
  return JSON.stringify({
    v: SAVE_VERSION,
    size,
    difficulty,
    puzzle,
    bridges: canonicalBridges(bridges).map((b) => [b.a, b.b, b.count]),
    shown: shown.slice(-SHOWN_LIMIT),
  });
}

// The bridge list, or null when any entry is malformed or not allowed (H-R1).
function readBridges(list, puzzle) {
  if (!Array.isArray(list) || list.length > MAX_BRIDGES) return null;
  const allowed = new Set(eligiblePairs(puzzle).map((p) => pairKey(p.a, p.b)));
  const out = [];
  for (const entry of list) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [a, b, count] = entry;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a >= b) return null;
    if (count !== 1 && count !== 2) return null;
    // delete: a pair may appear only once.
    if (!allowed.delete(pairKey(a, b))) return null;
    out.push({ a, b, count });
  }
  return canonicalBridges(out);
}

// {ok: true, puzzle, bridges, shown, bridgesLost} or {ok: false, reason}.
// A good puzzle with bad bridges keeps the puzzle and sets bridgesLost.
export function readLevel(text, { size, difficulty }) {
  const fail = (reason) => ({ ok: false, reason });
  const data = readObject(text);
  if (data === null) return fail('not-an-object');
  if (data.v !== SAVE_VERSION) return fail('wrong-version');
  if (data.size !== size || data.difficulty !== difficulty) return fail('wrong-level');
  const { puzzle } = data;
  if (puzzle?.width !== size || puzzle?.height !== size) return fail('bad-puzzle');
  if (!Array.isArray(puzzle.islands) || puzzle.islands.length > size * size) return fail('bad-puzzle');
  if (validate(puzzle).length > 0) return fail('bad-puzzle');
  const bridges = readBridges(data.bridges, puzzle);
  const shown = Array.isArray(data.shown) ? data.shown.filter((s) => typeof s === 'string').slice(-SHOWN_LIMIT) : [];
  return { ok: true, puzzle, bridges: bridges ?? [], shown, bridgesLost: bridges === null };
}
