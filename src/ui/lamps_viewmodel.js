// Lamps board + lamps and crosses + check() result -> the plain view object the
// renderer draws, and the status line text. Pure: no DOM, no Three.js.

import { boardOf, parseCell } from '../core/lamps/format.js';

// Only fatal violations (a rule broken that more lamps cannot repair) are
// highlighted, each with a shape as well as a colour: a ring round a lamp that
// lights another, a frame and underline on a wrong number, a hollow square on a
// cell nothing can light. `result` belongs to `state`.
export function buildLampsView(puzzle, state, result) {
  const fatal = result.violations.filter((v) => v.fatal);
  const badCells = (rule) => new Set(fatal.filter((v) => v.rule === rule).flatMap((v) => v.cells));
  const clash = badCells('L-R1');
  const badWalls = badCells('L-R2');
  const stuck = badCells('L-R3');
  const solved = result.status === 'solved';
  const { sight } = boardOf(puzzle);
  const lit = new Set(state.lamps.flatMap((c) => [c, ...(sight.get(c) ?? [])]));
  return {
    width: puzzle.width,
    height: puzzle.height,
    showGrid: true,
    showCircles: false,
    islands: [],
    bridges: [],
    preview: null,
    flash: null,
    solved,
    walls: puzzle.walls.map(({ cell, n }) => ({ ...parseCell(cell), n: n ?? null, bad: badWalls.has(cell) })),
    lit: [...lit].map(parseCell),
    lamps: state.lamps.map((c) => ({ ...parseCell(c), tone: clash.has(c) ? 'bad' : solved ? 'good' : 'lamp' })),
    stuck: [...stuck].map(parseCell),
    marks: state.marks.map(parseCell),
  };
}

export function lampsStatusText(result, { checked = false } = {}) {
  if (result.status === 'solved') return 'Solved. Every cell is lit and every number is right.';
  if (result.status === 'invalid') {
    const kinds = new Set(result.violations.filter((v) => v.fatal).map((v) => v.kind));
    const wrong = [
      ['clash', 'two lamps light each other'],
      ['clue-exceeded', 'a number has too many lamps beside it'],
      ['clue-short', 'a number can no longer get enough lamps'],
      ['unlightable', 'a dark cell can no longer be lit'],
    ].find(([kind]) => kinds.has(kind));
    return `Something is wrong: ${wrong?.[1] ?? 'a rule is broken'}.`;
  }
  const short = result.violations.filter((v) => v.kind === 'clue-short').length;
  const dark = result.violations.filter((v) => v.kind === 'dark').reduce((sum, v) => sum + v.cells.length, 0);
  const parts = [];
  if (dark > 0) parts.push(`${dark} cell${dark === 1 ? '' : 's'} still dark`);
  if (short > 0) parts.push(`${short} number${short === 1 ? '' : 's'} not met yet`);
  const text = parts.join('; ') || 'not solved yet';
  return checked ? `No rule is broken so far; ${text}.` : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
