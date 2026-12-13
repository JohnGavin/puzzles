// Puzzle + bridge state + check() result -> the plain view object the renderer
// draws, and the status line text. Pure: no DOM, no Three.js.

import { pairKey } from '../core/bridges/rules.js';

// Only fatal violations (a rule broken that more bridges cannot repair) are
// highlighted; an island that is merely short of its number is not an error.
export function buildView(puzzle, bridges, result, extras = {}) {
  const fatal = result.violations.filter((v) => v.fatal);
  const badIslands = new Set(fatal.flatMap((v) => v.islands));
  const badBridges = new Set(fatal.flatMap((v) => v.bridges.map((b) => pairKey(b.a, b.b))));
  const pos = (i) => ({ x: puzzle.islands[i].x, y: puzzle.islands[i].y });
  const flashed = new Set((extras.flash ?? []).flatMap((f) => [f.a, f.b]));
  const solved = result.status === 'solved';
  // The number's colour carries the state, so it shows with circles off too.
  const tone = (i) => (badIslands.has(i) || flashed.has(i) ? 'bad' : solved ? 'good' : 'text');
  return {
    width: puzzle.width,
    height: puzzle.height,
    showGrid: extras.showGrid === true,
    showCircles: extras.showCircles === true,
    pearls: [],
    islands: puzzle.islands.map((isl, i) => ({
      x: isl.x,
      y: isl.y,
      n: isl.n,
      state: badIslands.has(i) ? 'bad' : 'ok',
      tone: tone(i),
    })),
    bridges: bridges
      .filter((b) => b.count > 0)
      .map((b) => ({ from: pos(b.a), to: pos(b.b), count: b.count, bad: badBridges.has(pairKey(b.a, b.b)) })),
    solved,
    preview: extras.preview ? { from: pos(extras.preview.from), to: pos(extras.preview.to) } : null,
    flash: extras.flash ? extras.flash.map((f) => ({ from: pos(f.a), to: pos(f.b) })) : null,
  };
}

const REFUSALS = {
  crossing: 'Not allowed: that bridge would cross another one.',
  'over-island': 'Not allowed: a bridge cannot pass over an island.',
  'not-aligned': 'Not allowed: bridges run straight along a row or column.',
  'bad-endpoints': 'Not allowed: pick two different islands.',
};

export function refusalText(reason) {
  return REFUSALS[reason] ?? 'That move is not allowed.';
}

// Status line shown in the aria-live region.
export function statusText(result, { checked = false } = {}) {
  if (result.status === 'solved') return 'Solved. Every island has its number and all islands are connected.';
  if (result.status === 'invalid') {
    const first = result.violations.find((v) => v.fatal);
    return `Something is wrong: ${first ? first.message : 'a rule is broken'}.`;
  }
  const under = result.violations.filter((v) => v.kind === 'under').length;
  const groups = result.violations.some((v) => v.kind === 'disconnected');
  const parts = [];
  if (under > 0) parts.push(`${under} island${under === 1 ? '' : 's'} still need bridges`);
  if (groups) parts.push('the islands are not all connected yet');
  const text = parts.length > 0 ? parts.join('; ') : 'not solved yet';
  return checked ? `No rule is broken so far; ${text}.` : `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
