// Pearls board + lines and marks + check() result -> the plain view object the
// renderer draws, and the status line text. Pure: no DOM, no Three.js.

import { topologyFor } from '../core/topology.js';

const point = (node) => {
  const [x, y] = node.split(',').map(Number);
  return { x, y };
};

// Only fatal violations (a rule broken that more lines cannot repair) are
// highlighted. `result` belongs to the committed state; `state` may be a drag in
// progress.
export function buildPearlsView(puzzle, state, result, extras = {}) {
  const fatal = result.violations.filter((v) => v.fatal);
  const topology = topologyFor(puzzle.topology);
  const badNodes = new Set(fatal.flatMap((v) => v.nodes));
  const badEdges = new Set(fatal.flatMap((v) => v.segments.map((s) => topology.edgeBetween(s.a, s.b))));
  const solved = result.status === 'solved';
  const pearlAt = new Map(puzzle.pearls.map((p) => [p.node, p.colour]));
  const ends = (edge) => {
    const [a, b] = edge.split('|');
    return { from: point(a), to: point(b) };
  };
  return {
    width: puzzle.topology.w,
    height: puzzle.topology.h,
    showGrid: extras.showGrid === true,
    showCircles: false,
    islands: [],
    bridges: [],
    preview: null,
    flash: null,
    solved,
    // A dot marks the centre of every cell without a pearl: where lines go.
    dots: topology.nodes().filter((n) => !pearlAt.has(n)).map(point),
    pearls: puzzle.pearls.map((p) => ({ ...point(p.node), color: p.colour, bad: badNodes.has(p.node) })),
    lines: state.lines.map((edge) => ({ ...ends(edge), tone: badEdges.has(edge) ? 'bad' : solved ? 'good' : 'line' })),
    marks: state.marks.map((edge) => {
      const { from, to } = ends(edge);
      return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    }),
  };
}

// What a player reads for each broken rule (the board shows where).
const WRONG = {
  branch: 'a line branches or crosses',
  'extra-line': 'there is a closed loop and also other lines',
  'loop-misses': 'the closed loop misses a pearl',
  'white-turn': 'the line turns on a white pearl',
  'white-no-turn': 'the line must turn just before or just after a white pearl',
  'black-straight': 'the line goes straight through a black pearl',
  'black-arm': 'the line must go straight for one more cell beside a black pearl',
};

export function pearlsStatusText(result, { checked = false } = {}) {
  if (result.status === 'solved') return 'Solved. One loop passes through every pearl.';
  if (result.status === 'invalid') {
    const first = result.violations.find((v) => v.fatal);
    return `Something is wrong: ${WRONG[first?.kind] ?? 'a rule is broken'}.`;
  }
  const missed = result.violations.filter((v) => v.kind === 'not-reached').length;
  const parts = [];
  if (missed > 0) parts.push(`${missed} pearl${missed === 1 ? '' : 's'} not reached yet`);
  if (result.violations.some((v) => v.kind === 'open-end')) parts.push('the loop is not closed yet');
  const text = parts.length > 0 ? parts.join('; ') : 'draw one loop through every pearl';
  return checked ? `No rule is broken so far; ${text}.` : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
