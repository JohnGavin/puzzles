// Undo/redo over immutable states. Pure: no DOM, no Three.js.
//
// A history is a plain value {past, present, future, limit}. Every function
// returns a new history and never changes its argument, so a caller can keep an
// old one. States are treated as values: callers must not mutate a state after
// pushing it.
//
// push() of a state equal to the present is a no-op (a refused or repeated move
// must not add an undo step). Equality defaults to JSON text; pass `equal` to
// override. push() clears the redo list. The undo list is capped at `limit`
// states; the oldest are dropped first.

export const DEFAULT_LIMIT = 200;

const jsonEqual = (x, y) => JSON.stringify(x) === JSON.stringify(y);

export function createHistory(initial, { limit = DEFAULT_LIMIT } = {}) {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError('limit must be a positive integer');
  }
  return { past: [], present: initial, future: [], limit };
}

export function canUndo(h) {
  return h.past.length > 0;
}

export function canRedo(h) {
  return h.future.length > 0;
}

export function push(h, next, equal = jsonEqual) {
  if (equal(h.present, next)) return h;
  const past = [...h.past, h.present];
  while (past.length > h.limit) past.shift();
  return { past, present: next, future: [], limit: h.limit };
}

export function undo(h) {
  if (!canUndo(h)) return h;
  const past = h.past.slice(0, -1);
  return { past, present: h.past[h.past.length - 1], future: [h.present, ...h.future], limit: h.limit };
}

export function redo(h) {
  if (!canRedo(h)) return h;
  const [next, ...future] = h.future;
  return { past: [...h.past, h.present], present: next, future, limit: h.limit };
}
