// Which Bridges board each level is on, and its bridges. Pure: storage and the
// pool are passed in. Saved records keep the key and shape of earlier builds
// (core/save.js), so progress made before the pool still loads.

import { poolFor, signature } from '../core/bridges/pool.js';
import { levelKey, readLevel, serialiseLevel } from '../core/save.js';
import { createPoolSession } from './pool_session.js';

// The pool session speaks of a "state"; for Bridges that is the bridge list.
const CODEC = {
  poolFor,
  signature,
  levelKey,
  readLevel(text, level) {
    const r = readLevel(text, level);
    return r.ok ? { ok: true, puzzle: r.puzzle, state: r.bridges, shown: r.shown, stateLost: r.bridgesLost } : r;
  },
  serialiseLevel: (level, { puzzle, state, shown }) => serialiseLevel(level, { puzzle, bridges: state, shown }),
  empty: [],
  lost: 'Saved bridges could not be read, so the board is empty.',
};

export const createBridgesSession = (deps) => createPoolSession(deps, CODEC);
