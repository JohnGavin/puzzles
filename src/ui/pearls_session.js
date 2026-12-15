// Which Pearls board each level is on, and its lines and marks. Pure: storage
// and the pool are passed in.

import { poolFor, signature } from '../core/pearls/pool.js';
import { levelKey, readLevel, serialiseLevel, EMPTY_STATE } from '../core/pearls/save.js';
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

export const createPearlsSession = (deps) => createPoolSession(deps, CODEC);
