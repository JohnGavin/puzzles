// Pearls rule checker. Pure: no DOM, no Three.js, and no coordinates (the board
// is seen only through the topology interface).
//
// Rules (normative text is in issue #1):
//   M-R1  the segments form exactly one closed loop; every node on it has two
//         segments; no branching, no crossing
//   M-R2  every pearl lies on the loop
//   M-R3  white: the loop goes straight through, and turns at one (or both) of
//         the nodes before and after it
//   M-R4  black: the loop turns on it and goes straight through the next node on
//         both arms
//
// State: an array of segments {a, b}, a and b neighbouring node ids. A segment
// listed twice counts once.
//
// check(puzzle, state) returns {status, violations}:
//   solved    every rule holds
//   invalid   a rule is broken and drawing more segments cannot repair it
//   unsolved  otherwise (no lines yet, open ends, pearls not reached)
// Each violation is {rule, kind, fatal, nodes, segments, message} so a renderer
// can highlight it. The fatal cases are: a branch (or crossing); a closed loop
// that is not the only line or misses a pearl; a turn on a white pearl; a white
// pearl with straight runs on both sides; a black pearl with a straight line
// through it; a black pearl with an arm that turns at the next node.

import { validate } from './format.js';
import { topologyFor } from '../topology.js';

const STATUS_SOLVED = 'solved';
const STATUS_INVALID = 'invalid';
const STATUS_UNSOLVED = 'unsolved';

function violation(rule, kind, message, { nodes = [], segments = [], fatal = true } = {}) {
  return { rule, kind, fatal, nodes, segments, message };
}

// Turn a raw state into a context the rule functions share.
function buildContext(puzzle, state, topology) {
  const links = new Map(); // node -> Set of nodes joined to it by a segment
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

  // Connected groups of segments. A group is a loop when every node has two.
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
  const linked = (node) => [...(links.get(node) || [])];
  return { puzzle, topology, segments, bad, components, linked };
}

const spokes = (node, others) => others.map((o) => ({ a: node, b: o }));

// M-R1: one closed loop, no branches.
function ruleR1(ctx) {
  const out = [];
  for (const entry of ctx.bad) {
    out.push(violation('M-R1', 'bad-segment', `segment ${JSON.stringify(entry)} does not join two neighbouring nodes`));
  }
  const ends = [];
  for (const { nodes } of ctx.components) {
    for (const node of nodes) {
      const next = ctx.linked(node);
      if (next.length > 2) {
        out.push(violation('M-R1', 'branch', `the line branches or crosses at ${node}`, { nodes: [node], segments: spokes(node, next) }));
      } else if (next.length === 1) {
        ends.push(node);
      }
    }
  }
  if (ctx.components.length > 1 && ctx.components.some((c) => c.loop)) {
    out.push(violation('M-R1', 'extra-line', 'there is a closed loop and also other lines', { nodes: ctx.components.flatMap((c) => c.nodes), segments: ctx.segments }));
  }
  if (ctx.segments.length === 0) {
    out.push(violation('M-R1', 'no-line', 'no loop yet', { fatal: false }));
  } else if (ends.length > 0) {
    out.push(violation('M-R1', 'open-end', 'the line is not closed yet', { nodes: ends, fatal: false }));
  }
  return out;
}

// M-R2: every pearl on the loop. Once a loop is closed, a pearl off it is stuck.
function ruleR2(ctx) {
  const loops = ctx.components.filter((c) => c.loop);
  const onLoop = new Set(loops.flatMap((c) => c.nodes));
  const out = [];
  for (const { node } of ctx.puzzle.pearls) {
    if (loops.length > 0) {
      if (!onLoop.has(node)) out.push(violation('M-R2', 'loop-misses', `the closed loop misses the pearl at ${node}`, { nodes: [node] }));
    } else if (ctx.linked(node).length === 0) {
      out.push(violation('M-R2', 'not-reached', `no line through the pearl at ${node} yet`, { nodes: [node], fatal: false }));
    }
  }
  return out;
}

// True when the line has two segments at `node` and goes on straight from `from`.
function straightOn(ctx, from, node) {
  const next = ctx.linked(node);
  if (next.length !== 2 || !next.includes(from)) return false;
  return ctx.topology.isStraight(from, node, next[0] === from ? next[1] : next[0]);
}

// M-R3: white.
function ruleR3(ctx) {
  const out = [];
  for (const { node, colour } of ctx.puzzle.pearls) {
    if (colour !== 'white') continue;
    const next = ctx.linked(node);
    if (next.length !== 2) continue;
    const [a, b] = next;
    if (!ctx.topology.isStraight(a, node, b)) {
      out.push(violation('M-R3', 'white-turn', `the line turns on the white pearl at ${node}`, { nodes: [node], segments: spokes(node, next) }));
    } else if (straightOn(ctx, node, a) && straightOn(ctx, node, b)) {
      out.push(violation('M-R3', 'white-no-turn', `the line must turn next to the white pearl at ${node}`, { nodes: [node, a, b], segments: spokes(node, next) }));
    }
  }
  return out;
}

// M-R4: black.
function ruleR4(ctx) {
  const out = [];
  for (const { node, colour } of ctx.puzzle.pearls) {
    if (colour !== 'black') continue;
    const next = ctx.linked(node);
    if (next.length === 2 && ctx.topology.isStraight(next[0], node, next[1])) {
      out.push(violation('M-R4', 'black-straight', `the line goes straight through the black pearl at ${node}`, { nodes: [node], segments: spokes(node, next) }));
    }
    for (const arm of next) {
      if (ctx.linked(arm).length === 2 && !straightOn(ctx, node, arm)) {
        out.push(violation('M-R4', 'black-arm', `the arm from the black pearl at ${node} turns at ${arm}`, { nodes: [node, arm], segments: spokes(arm, ctx.linked(arm)) }));
      }
    }
  }
  return out;
}

// The rule functions, keyed by rule id. check() accepts a replacement table
// (tests inject faulty rule functions to prove each rule is actually checked).
export const RULES = Object.freeze({
  'M-R1': ruleR1,
  'M-R2': ruleR2,
  'M-R3': ruleR3,
  'M-R4': ruleR4,
});

export function check(puzzle, state, rules = RULES, topology = undefined) {
  const problems = validate(puzzle, topology);
  if (problems.length > 0) {
    return {
      status: STATUS_INVALID,
      violations: problems.map((p) => violation('PUZZLE', p.code, p.message)),
    };
  }
  if (!Array.isArray(state)) {
    return { status: STATUS_INVALID, violations: [violation('STATE', 'not-array', 'state must be an array of segments')] };
  }
  const ctx = buildContext(puzzle, state, topology || topologyFor(puzzle.topology));
  const violations = [];
  for (const id of Object.keys(rules)) violations.push(...rules[id](ctx));
  let status = STATUS_SOLVED;
  if (violations.length > 0) status = violations.some((v) => v.fatal) ? STATUS_INVALID : STATUS_UNSOLVED;
  return { status, violations };
}
