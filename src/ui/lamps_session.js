// Which Lamps board each level is on, and its lamps and crosses. Pure: storage
// and the pool are passed in.

import { poolFor, signature } from '../core/lamps/pool.js';
import { levelKey, readLevel, serialiseLevel, EMPTY_STATE } from '../core/lamps/save.js';
import { createPoolSession } from './pool_session.js';

const CODEC = {
  poolFor,
  signature,
  levelKey,
  readLevel,
  serialiseLevel,
  empty: EMPTY_STATE,
  lost: 'Saved lamps could not be read, so the board is empty.',
};

export const createLampsSession = (deps) => createPoolSession(deps, CODEC);
