// Fences rule checker. Pure: no DOM, no Three.js.
//
// Rules (normative text is in issue #1 and the Fences task):
//   F-R1  the drawn edges form exactly one closed loop: every dot has 0 or 2
//         edges; no branching, no crossing, no second loop
//   F-R2  a clued cell has exactly that many of its four sides drawn
//
// State: an array of segments {a, b}, a and b neighbouring dot ids. A segment
// listed twice counts once. "No line" marks are not part of the state here:
// they never affect checking.
//
// check(puzzle, state) returns {status, violations}:
//   solved    every rule holds
//   invalid   a rule is broken and drawing more edges cannot repair it
//   unsolved  otherwise (no lines yet, open ends, clues not yet met)
// Each violation is {rule, kind, fatal, nodes, segments, cells, message} so a
// renderer can highlight it. The fatal cases are: a dot with three or four edges;
// a closed loop that is not the only line; a clue already exceeded; a clue that
// is short while a closed loop leaves no room to add edges.

import { validate, dotsFor, cellSides, parseCell } from './format.js';

const STATUS_SOLVED = 'solved';
const STATUS_INVALID = 'invalid';
const STATUS_UNSOLVED = 'unsolved';

function violation(rule, kind, message, { nodes = [], segments = [], cells = [], fatal = true } = {}) {
  return { rule, kind, fatal, nodes, segments, cells, message };
}

// Turn a raw state into a context the rule functions share.
function buildContext(puzzle, state, topology) {
  const links = new Map(); // dot -> Set of dots joined to it by a segment
  const segments = [];
  const bad = [];
  const seen = new Set();
  const link = (from, to) => {
    if (!links.has(from)) links.set(from, new Set());
    links.get(from).add(to);
  };
  for (const entry of state) {
    const edge =
      entry !== null && typeof entry === 'object' && typeof entry.a === 'string' && typeof entry.b === 'string'
        ? topology.edgeBetween(entry.a, entry.b)
        : null;
    if (edge === null) {
      bad.push(entry);
      continue;
    }
    if (seen.has(edge)) continue;
    seen.add(edge);
    segments.push({ a: entry.a, b: entry.b });
    link(entry.a, entry.b);
    link(entry.b, entry.a);
  }

  // Connected groups of segments. A group is a loop when every dot has two.
  const components = [];
  const visited = new Set();
  for (const start of links.keys()) {
    if (visited.has(start)) continue;
    const nodes = [start];
    visited.add(start);
    for (let i = 0; i < nodes.length; i++) {
      for (const next of links.get(nodes[i])) {
        if (!visited.has(next)) {
          visited.add(next);
          nodes.push(next);
        }
      }
    }
    components.push({ nodes, loop: nodes.every((n) => links.get(n).size === 2) });
  }
  const linked = (dot) => [...(links.get(dot) || [])];
  return { puzzle, topology, segments, drawn: seen, bad, components, linked };
}

const spokes = (dot, others) => others.map((o) => ({ a: dot, b: o }));

// F-R1: one closed loop, no branches.
function ruleR1(ctx) {
  const out = [];
  for (const entry of ctx.bad) {
    out.push(violation('F-R1', 'bad-segment', `segment ${JSON.stringify(entry)} does not join two neighbouring dots`));
  }
  const ends = [];
  for (const { nodes } of ctx.components) {
    for (const node of nodes) {
      const next = ctx.linked(node);
      if (next.length > 2) {
        out.push(violation('F-R1', 'branch', `the line branches or crosses at ${node}`, { nodes: [node], segments: spokes(node, next) }));
      } else if (next.length === 1) {
        ends.push(node);
      }
    }
  }
  if (ctx.components.length > 1 && ctx.components.some((c) => c.loop)) {
    out.push(violation('F-R1', 'extra-line', 'there is a closed loop and also other lines', { nodes: ctx.components.flatMap((c) => c.nodes), segments: ctx.segments }));
  }
  if (ctx.segments.length === 0) {
    out.push(violation('F-R1', 'no-line', 'no loop yet', { fatal: false }));
  } else if (ends.length > 0) {
    out.push(violation('F-R1', 'open-end', 'the line is not closed yet', { nodes: ends, fatal: false }));
  }
  return out;
}

// F-R2: every clue met. Too many sides is final; too few is final only once a
// closed loop leaves no room to add edges.
function ruleR2(ctx) {
  const closed = ctx.components.some((c) => c.loop);
  const out = [];
  for (const { cell, n } of ctx.puzzle.clues) {
    const { x, y } = parseCell(cell);
    const sides = cellSides(ctx.topology, x, y);
    const on = sides.filter((e) => ctx.drawn.has(e));
    const segments = on.map((e) => {
      const [a, b] = e.split('|');
      return { a, b };
    });
    if (on.length > n) {
      out.push(violation('F-R2', 'clue-exceeded', `cell ${cell} has ${on.length} sides drawn but its clue is ${n}`, { cells: [cell], segments }));
    } else if (on.length < n) {
      out.push(violation('F-R2', 'clue-short', `cell ${cell} has ${on.length} sides drawn but its clue is ${n}`, { cells: [cell], segments, fatal: closed }));
    }
  }
  return out;
}

// The rule functions, keyed by rule id. check() accepts a replacement table
// (tests inject faulty rule functions to prove each rule is actually checked).
export const RULES = Object.freeze({
  'F-R1': ruleR1,
  'F-R2': ruleR2,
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
    return { status: STATUS_INVALID, violations: [violation('STATE', 'not-array', 'state must be an array of segments')] };
  }
  const ctx = buildContext(puzzle, state, dotsFor(puzzle));
  const violations = [];
  for (const id of Object.keys(rules)) violations.push(...rules[id](ctx));
  let status = STATUS_SOLVED;
  if (violations.length > 0) status = violations.some((v) => v.fatal) ? STATUS_INVALID : STATUS_UNSOLVED;
  return { status, violations };
}
