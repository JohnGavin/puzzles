// Bridges rule checker. Pure: no DOM, no Three.js.
//
// Rules (normative text is in issue #1):
//   H-R1  bridges run horizontally or vertically between two islands that are
//         next to each other in a row or column with no island between
//   H-R2  at most 2 bridges per island pair
//   H-R3  bridges do not cross each other and do not pass over an island
//   H-R4  each island's bridge count equals its number
//   H-R5  all islands form one connected group
//
// State: an array of bridges {a, b, count}, a and b island indices, count 1 or 2.
// (An entry with count 0 means "no bridge" and is ignored. Two entries for the
// same pair are added together.)
//
// check(puzzle, state) returns {status, violations}:
//   solved    every rule holds
//   invalid   a rule is broken and adding bridges cannot repair it
//   unsolved  otherwise (under-counts, a group that can still join the others)
// Each violation is {rule, kind, fatal, islands, bridges, message}; `islands`
// are island indices and `bridges` are {a, b} pairs (a < b), so a renderer can
// highlight them.
//
// A bridge between two aligned islands with another island in between breaks
// H-R1 (not adjacent) and H-R3 (it passes over that island); both are reported.

import { validate } from '../format.js';

const STATUS_SOLVED = 'solved';
const STATUS_INVALID = 'invalid';
const STATUS_UNSOLVED = 'unsolved';

export function pairKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

// All island pairs that may carry a bridge under H-R1: the nearest island to
// the right in the same row, and the nearest island below in the same column.
// Each pair is {a, b} with a being the left/upper island.
export function eligiblePairs(puzzle) {
  const { islands } = puzzle;
  const pairs = [];
  for (let i = 0; i < islands.length; i++) {
    let right = -1;
    let down = -1;
    for (let j = 0; j < islands.length; j++) {
      if (j === i) continue;
      const a = islands[i];
      const b = islands[j];
      if (b.y === a.y && b.x > a.x && (right === -1 || b.x < islands[right].x)) right = j;
      if (b.x === a.x && b.y > a.y && (down === -1 || b.y < islands[down].y)) down = j;
    }
    if (right !== -1) pairs.push({ a: i, b: right });
    if (down !== -1) pairs.push({ a: i, b: down });
  }
  return pairs;
}

function violation(rule, kind, message, { islands = [], bridges = [], fatal = true, groups } = {}) {
  const v = { rule, kind, fatal, islands, bridges, message };
  if (groups) v.groups = groups;
  return v;
}

// Turn a raw state into a context the rule functions share.
function buildContext(puzzle, state) {
  const eligible = new Set(eligiblePairs(puzzle).map((p) => pairKey(p.a, p.b)));
  const n = puzzle.islands.length;
  const merged = new Map();
  const bad = [];
  for (const entry of state) {
    const ok =
      entry !== null &&
      typeof entry === 'object' &&
      Number.isInteger(entry.a) &&
      Number.isInteger(entry.b) &&
      entry.a >= 0 &&
      entry.b >= 0 &&
      entry.a < n &&
      entry.b < n &&
      entry.a !== entry.b;
    if (!ok) {
      bad.push(entry);
      continue;
    }
    if (entry.count === 0) continue;
    const key = pairKey(entry.a, entry.b);
    let slot = merged.get(key);
    if (!slot) {
      slot = { a: Math.min(entry.a, entry.b), b: Math.max(entry.a, entry.b), count: 0, raw: [] };
      merged.set(key, slot);
    }
    slot.raw.push(entry.count);
    slot.count += Number.isInteger(entry.count) && entry.count > 0 ? entry.count : 0;
  }
  const bridges = [...merged.values()];
  const islandCount = new Array(n).fill(0);
  for (const br of bridges) {
    islandCount[br.a] += br.count;
    islandCount[br.b] += br.count;
  }
  return { puzzle, bridges, bad, eligible, islandCount };
}

const ref = (br) => ({ a: br.a, b: br.b });

function aligned(puzzle, br) {
  const p = puzzle.islands[br.a];
  const q = puzzle.islands[br.b];
  return p.x === q.x || p.y === q.y;
}

// H-R1: aligned, adjacent, no island between.
function ruleH1(ctx) {
  const out = [];
  for (const entry of ctx.bad) {
    out.push(violation('H-R1', 'bad-endpoints', `bridge ${JSON.stringify(entry)} does not join two different islands`));
  }
  for (const br of ctx.bridges) {
    if (!aligned(ctx.puzzle, br)) {
      out.push(violation('H-R1', 'not-aligned', `bridge ${br.a}-${br.b} is neither horizontal nor vertical`, { islands: [br.a, br.b], bridges: [ref(br)] }));
    } else if (!ctx.eligible.has(pairKey(br.a, br.b))) {
      out.push(violation('H-R1', 'island-between', `bridge ${br.a}-${br.b} skips over another island`, { islands: [br.a, br.b], bridges: [ref(br)] }));
    }
  }
  return out;
}

// H-R2: at most 2 per pair.
function ruleH2(ctx) {
  const out = [];
  for (const br of ctx.bridges) {
    const badRaw = br.raw.some((c) => !Number.isInteger(c) || c < 1);
    if (badRaw) {
      out.push(violation('H-R2', 'bad-count', `bridge ${br.a}-${br.b} has a count that is not a whole number of bridges`, { islands: [br.a, br.b], bridges: [ref(br)] }));
    } else if (br.count > 2) {
      out.push(violation('H-R2', 'too-many', `bridge ${br.a}-${br.b} has ${br.count} bridges; at most 2`, { islands: [br.a, br.b], bridges: [ref(br)] }));
    }
  }
  return out;
}

// H-R3: no crossings, no bridge over an island.
function ruleH3(ctx) {
  const out = [];
  const { islands } = ctx.puzzle;
  const horizontals = [];
  const verticals = [];
  for (const br of ctx.bridges) {
    const p = islands[br.a];
    const q = islands[br.b];
    if (p.y === q.y) horizontals.push({ br, y: p.y, x1: Math.min(p.x, q.x), x2: Math.max(p.x, q.x) });
    else if (p.x === q.x) verticals.push({ br, x: p.x, y1: Math.min(p.y, q.y), y2: Math.max(p.y, q.y) });
  }
  for (const h of horizontals) {
    for (const v of verticals) {
      if (h.x1 < v.x && v.x < h.x2 && v.y1 < h.y && h.y < v.y2) {
        out.push(
          violation('H-R3', 'crossing', `bridges ${h.br.a}-${h.br.b} and ${v.br.a}-${v.br.b} cross`, {
            islands: [h.br.a, h.br.b, v.br.a, v.br.b],
            bridges: [ref(h.br), ref(v.br)],
          }),
        );
      }
    }
  }
  const covers = (s, idx) => {
    const t = islands[idx];
    const p = islands[s.a];
    const q = islands[s.b];
    if (p.y === q.y && t.y === p.y) return Math.min(p.x, q.x) < t.x && t.x < Math.max(p.x, q.x);
    if (p.x === q.x && t.x === p.x) return Math.min(p.y, q.y) < t.y && t.y < Math.max(p.y, q.y);
    return false;
  };
  for (const br of ctx.bridges) {
    for (let k = 0; k < islands.length; k++) {
      if (k !== br.a && k !== br.b && covers(br, k)) {
        out.push(violation('H-R3', 'over-island', `bridge ${br.a}-${br.b} passes over island ${k}`, { islands: [br.a, br.b, k], bridges: [ref(br)] }));
      }
    }
  }
  return out;
}

// H-R4: each island's count equals its number. Over is fatal, under is not.
function ruleH4(ctx) {
  const out = [];
  ctx.puzzle.islands.forEach((island, i) => {
    const have = ctx.islandCount[i];
    if (have > island.n) {
      out.push(violation('H-R4', 'over', `island ${i} has ${have} bridges but needs ${island.n}`, { islands: [i] }));
    } else if (have < island.n) {
      out.push(violation('H-R4', 'under', `island ${i} has ${have} bridges but needs ${island.n}`, { islands: [i], fatal: false }));
    }
  });
  return out;
}

// H-R5: one connected group. A group that is full (every island at its number)
// and is not everything can never join the rest: fatal.
function ruleH5(ctx) {
  const n = ctx.puzzle.islands.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (const br of ctx.bridges) {
    if (br.count >= 1) parent[find(br.a)] = find(br.b);
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(i);
  }
  const list = [...groups.values()];
  if (list.length <= 1) return [];
  const out = [violation('H-R5', 'disconnected', `islands form ${list.length} separate groups`, { islands: list.flat(), groups: list, fatal: false })];
  for (const g of list) {
    if (g.every((i) => ctx.islandCount[i] === ctx.puzzle.islands[i].n)) {
      out.push(violation('H-R5', 'closed-group', `islands ${g.join(', ')} are all full but are not every island`, { islands: g }));
    }
  }
  return out;
}

// The rule functions, keyed by rule id. check() accepts a replacement table
// (tests inject faulty rule functions to prove each rule is actually checked).
export const RULES = Object.freeze({
  'H-R1': ruleH1,
  'H-R2': ruleH2,
  'H-R3': ruleH3,
  'H-R4': ruleH4,
  'H-R5': ruleH5,
});

export function check(puzzle, state, rules = RULES) {
  const problems = validate(puzzle);
  if (problems.length > 0) {
    return {
      status: STATUS_INVALID,
      violations: problems.map((p) => violation('PUZZLE', p.code, p.message)),
    };
  }
  if (!Array.isArray(state)) {
    return { status: STATUS_INVALID, violations: [violation('STATE', 'not-array', 'state must be an array of bridges')] };
  }
  const ctx = buildContext(puzzle, state);
  const violations = [];
  for (const id of Object.keys(rules)) violations.push(...rules[id](ctx));
  let status = STATUS_SOLVED;
  if (violations.length > 0) status = violations.some((v) => v.fatal) ? STATUS_INVALID : STATUS_UNSOLVED;
  return { status, violations };
}
