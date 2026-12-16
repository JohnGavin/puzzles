// Which Fences board each level is on, and its lines and marks. Pure: storage
// and the pool are passed in.

import { poolFor, signature } from '../core/fences/pool.js';
import { levelKey, readLevel, serialiseLevel, EMPTY_STATE } from '../core/fences/save.js';
import { createPoolSession } from './pool_session.js';

const CODEC = {
  poolFor,
  signature,
  levelKey,
  readLevel,
  serialiseLevel,
  empty: EMPTY_STATE,
  lost: 'Saved lines could not be read, so the board is empty.',
};

export const createFencesSession = (deps) => createPoolSession(deps, CODEC);
