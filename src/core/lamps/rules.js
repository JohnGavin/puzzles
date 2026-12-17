// Lamps rule checker. Pure: no DOM, no Three.js.
//
// Rules:
//   L-R1  no lamp lights another lamp (same row or column with no wall between);
//         a lamp stands only on a white cell
//   L-R2  a numbered wall has exactly that many lamps on its four sides
//   L-R3  every white cell is lit
//
// State: an array of lamp cell ids "x,y". A cell listed twice counts once. The
// "no lamp" crosses are not part of the state here: they never affect checking.
//
// check(puzzle, state) returns {status, violations}:
//   solved    every rule holds
//   invalid   a rule is broken and adding lamps cannot repair it
//   unsolved  otherwise (dark cells, numbers not yet met)
// Each violation is {rule, kind, fatal, cells, message} so a renderer can
// highlight it. A lamp "can still go" on a cell that is dark and not next to a
// wall that already has its number. The fatal cases are: two lamps in sight of
// each other; a number exceeded; a number that the cells still free beside its
// wall cannot reach; a dark cell that no lamp can still light.

import { validate, boardOf } from './format.js';

const STATUS_SOLVED = 'solved';
const STATUS_INVALID = 'invalid';
const STATUS_UNSOLVED = 'unsolved';

function violation(rule, kind, message, { cells = [], fatal = true } = {}) {
  return { rule, kind, fatal, cells, message };
}

// Turn a raw state into a context the rule functions share.
function buildContext(puzzle, state) {
  const board = boardOf(puzzle);
  const lamps = new Set();
  const bad = [];
  for (const entry of state) {
    if (board.sight.has(entry)) lamps.add(entry);
    else bad.push(entry);
  }
  const lit = new Set();
  for (const lamp of lamps) {
    lit.add(lamp);
    for (const cell of board.sight.get(lamp)) lit.add(cell);
  }
  // Cells next to a wall that already has its number (or more).
  const full = new Set();
  for (const [wall, n] of board.walls) {
    if (n === null) continue;
    const beside = board.beside.get(wall);
    if (beside.filter((c) => lamps.has(c)).length >= n) for (const c of beside) full.add(c);
  }
  const free = (cell) => !lit.has(cell) && !full.has(cell);
  return { puzzle, board, lamps, lit, bad, free };
}

// L-R1: no lamp in sight of another.
function ruleR1(ctx) {
  const out = [];
  for (const entry of ctx.bad) {
    out.push(violation('L-R1', 'bad-lamp', `${JSON.stringify(entry)} is not a white cell`));
  }
  const clashing = [...ctx.lamps].filter((lamp) => ctx.board.sight.get(lamp).some((c) => ctx.lamps.has(c)));
  if (clashing.length > 0) {
    out.push(violation('L-R1', 'clash', 'two lamps light each other', { cells: clashing }));
  }
  return out;
}

// L-R2: every number met.
function ruleR2(ctx) {
  const out = [];
  for (const [wall, n] of ctx.board.walls) {
    if (n === null) continue;
    const beside = ctx.board.beside.get(wall);
    const on = beside.filter((c) => ctx.lamps.has(c)).length;
    if (on > n) {
      out.push(violation('L-R2', 'clue-exceeded', `wall ${wall} has ${on} lamps beside it but its number is ${n}`, { cells: [wall] }));
    } else if (on < n) {
      const possible = on + beside.filter(ctx.free).length;
      out.push(violation('L-R2', 'clue-short', `wall ${wall} has ${on} lamps beside it but its number is ${n}`, { cells: [wall], fatal: possible < n }));
    }
  }
  return out;
}

// L-R3: every white cell lit.
function ruleR3(ctx) {
  const dark = ctx.board.white.filter((c) => !ctx.lit.has(c));
  const stuck = dark.filter((c) => ![c, ...ctx.board.sight.get(c)].some(ctx.free));
  const waiting = dark.filter((c) => !stuck.includes(c));
  const out = [];
  if (stuck.length > 0) out.push(violation('L-R3', 'unlightable', 'a dark cell can no longer be lit', { cells: stuck }));
  if (waiting.length > 0) out.push(violation('L-R3', 'dark', 'some cells are still dark', { cells: waiting, fatal: false }));
  return out;
}

// The rule functions, keyed by rule id. check() accepts a replacement table
// (tests inject faulty rule functions to prove each rule is actually checked).
export const RULES = Object.freeze({
  'L-R1': ruleR1,
  'L-R2': ruleR2,
  'L-R3': ruleR3,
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
    return { status: STATUS_INVALID, violations: [violation('STATE', 'not-array', 'state must be an array of cells')] };
  }
  const ctx = buildContext(puzzle, state);
  const violations = [];
  for (const id of Object.keys(rules)) violations.push(...rules[id](ctx));
  let status = STATUS_SOLVED;
  if (violations.length > 0) status = violations.some((v) => v.fatal) ? STATUS_INVALID : STATUS_UNSOLVED;
  return { status, violations };
}
