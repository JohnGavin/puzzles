// Fences board + lines and marks + check() result -> the plain view object the
// renderer draws, and the status line text. Pure: no DOM, no Three.js.
//
// The view is in DOT coordinates, so it is one unit wider than the board has
// cells; clue numbers sit at half-integer cell centres.

import { dotsFor, parseCell } from '../core/fences/format.js';

const point = (dot) => {
  const [x, y] = dot.split(',').map(Number);
  return { x, y };
};

// Only fatal violations (a rule broken that more lines cannot repair) are
// highlighted, each with a shape as well as a colour: thicker lines, a ring
// round a branching dot, an underline below a wrong number. `result` belongs to
// the committed state; `state` may be a drag in progress.
export function buildFencesView(puzzle, state, result, extras = {}) {
  const fatal = result.violations.filter((v) => v.fatal);
  const topology = dotsFor(puzzle);
  const badEdges = new Set(fatal.flatMap((v) => v.segments.map((s) => topology.edgeBetween(s.a, s.b))));
  const badCells = new Set(fatal.flatMap((v) => v.cells));
  const branches = fatal.filter((v) => v.kind === 'branch').flatMap((v) => v.nodes);
  const solved = result.status === 'solved';
  const ends = (edge) => {
    const [a, b] = edge.split('|');
    return { from: point(a), to: point(b) };
  };
  return {
    width: puzzle.width + 1,
    height: puzzle.height + 1,
    showGrid: false,
    showCircles: false,
    islands: [],
    bridges: [],
    preview: null,
    flash: null,
    solved,
    dotTone: 'ink',
    dots: topology.nodes().map(point),
    clues: puzzle.clues.map(({ cell, n }) => {
      const { x, y } = parseCell(cell);
      return { x: x + 0.5, y: y + 0.5, n, tone: badCells.has(cell) ? 'bad' : solved ? 'good' : 'text' };
    }),
    rings: branches.map(point),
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
  'clue-exceeded': 'a number has too many lines round it',
  'clue-short': 'the loop is closed but a number still needs more lines',
};

export function fencesStatusText(result, { checked = false } = {}) {
  if (result.status === 'solved') return 'Solved. One loop, and every number is right.';
  if (result.status === 'invalid') {
    const first = result.violations.find((v) => v.fatal);
    return `Something is wrong: ${WRONG[first?.kind] ?? 'a rule is broken'}.`;
  }
  const short = result.violations.filter((v) => v.kind === 'clue-short').length;
  const parts = [];
  if (short > 0) parts.push(`${short} number${short === 1 ? '' : 's'} not met yet`);
  if (result.violations.some((v) => v.kind === 'open-end')) parts.push('the loop is not closed yet');
  const text = parts.length > 0 ? parts.join('; ') : 'draw one closed loop';
  return checked ? `No rule is broken so far; ${text}.` : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
