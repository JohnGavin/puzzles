// Which Shapes board each level is on, and the pieces placed on it. Pure:
// storage and the pool are passed in.

import { poolFor, signature } from '../core/shapes/pool.js';
import { levelKey, readLevel, serialiseLevel, EMPTY_STATE } from '../core/shapes/save.js';
import { createPoolSession } from './pool_session.js';

const CODEC = {
  poolFor,
  signature,
  levelKey,
  readLevel,
  serialiseLevel,
  empty: EMPTY_STATE,
  lost: 'Saved pieces could not be read, so the board is empty.',
};

export const createShapesSession = (deps) => createPoolSession(deps, CODEC);
