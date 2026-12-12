// Saved progress as text. Pure: no DOM, no Three.js, no localStorage (the UI
// layer does the storage call, inside try/catch).
//
// Text form: {"v":1,"id":"<puzzle id>","islands":<count>,"bridges":[[a,b,count],...]}
// keyed in storage by saveKey(id), which includes the format version, so a
// future format never reads this one's data.
//
// deserialise() never throws. It returns {ok:true, bridges} or
// {ok:false, reason}. It rejects: text that is not JSON, the wrong version, an
// id that differs from the one asked for, a malformed bridge list, an island
// count that no longer matches the puzzle, and (when a puzzle is given) a
// bridge between two islands that may not carry one (H-R1).

import { eligiblePairs, pairKey } from './bridges/rules.js';

export const SAVE_VERSION = 1;
const MAX_BRIDGES = 400;

export function saveKey(id) {
  return `puzzles.bridges.v${SAVE_VERSION}.${id}`;
}

// Canonical bridge list: a < b, count 1 or 2, sorted by (a, b).
export function canonicalBridges(bridges) {
  return bridges
    .filter((b) => b.count > 0)
    .map((b) => ({ a: Math.min(b.a, b.b), b: Math.max(b.a, b.b), count: b.count }))
    .sort((p, q) => p.a - q.a || p.b - q.b);
}

export function serialiseSave(id, islandCount, bridges) {
  if (typeof id !== 'string' || id === '') throw new TypeError('id must be a non-empty string');
  if (!Number.isInteger(islandCount) || islandCount < 1) throw new TypeError('islandCount must be a positive integer');
  const list = canonicalBridges(bridges).map((b) => [b.a, b.b, b.count]);
  return JSON.stringify({ v: SAVE_VERSION, id, islands: islandCount, bridges: list });
}

function fail(reason) {
  return { ok: false, reason };
}

export function deserialiseSave(text, id, puzzle) {
  if (typeof text !== 'string') return fail('not-text');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('not-json');
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return fail('not-object');
  if (data.v !== SAVE_VERSION) return fail('wrong-version');
  if (data.id !== id) return fail('wrong-id');
  if (!Number.isInteger(data.islands) || data.islands < 1) return fail('bad-island-count');
  if (puzzle && puzzle.islands.length !== data.islands) return fail('island-count-changed');
  if (!Array.isArray(data.bridges) || data.bridges.length > MAX_BRIDGES) return fail('bad-bridges');
  const allowed = puzzle ? new Set(eligiblePairs(puzzle).map((p) => pairKey(p.a, p.b))) : null;
  const seen = new Set();
  const out = [];
  for (const entry of data.bridges) {
    if (!Array.isArray(entry) || entry.length !== 3) return fail('bad-bridges');
    const [a, b, count] = entry;
    if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(count)) return fail('bad-bridges');
    if (a < 0 || b < 0 || a >= data.islands || b >= data.islands || a >= b) return fail('bad-bridges');
    if (count !== 1 && count !== 2) return fail('bad-bridges');
    const key = pairKey(a, b);
    if (seen.has(key)) return fail('bad-bridges');
    seen.add(key);
    if (allowed && !allowed.has(key)) return fail('bridge-not-allowed');
    out.push({ a, b, count });
  }
  return { ok: true, bridges: canonicalBridges(out) };
}
