import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGames, readGame } from '../src/ui/games.js';
import { createHistory, push, undo } from '../src/core/history.js';
import { dotsFor } from '../src/core/fences/format.js';
import { solve } from '../src/core/fences/solver.js';
import { signature, poolFor } from '../src/core/fences/pool.js';
import { levelKey, readLevel, serialiseLevel, readSettings, serialiseSettings, DEFAULT_SETTINGS } from '../src/core/fences/save.js';
import { dotAt, edgeAt, cycleEdge, fenceStroke, initialFenceStroke, TAP_SLOP } from '../src/input/fences_logic.js';
import { viewMetrics, pointToGrid, MARGIN } from '../src/core/view.js';

const pool = JSON.parse(readFileSync(new URL('../data/fences_pool.json', import.meta.url), 'utf8'));
const LEVEL = { size: 5, difficulty: 'easy' };
const EMPTY = { lines: [], marks: [] };

function setup(store = new Map(), fencesPool = pool) {
  return createGames({ get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v), fencesPool }).fences;
}

// Feeds [type, x, y, id?] events; returns the effects that are not 'none'.
function run(events, size = 5, state = EMPTY) {
  let stroke = initialFenceStroke;
  const effects = [];
  for (const [type, x, y, id = 1] of events) {
    const r = fenceStroke(stroke, size, state, { type, id, x, y });
    stroke = r.stroke;
    if (r.effect.type !== 'none') effects.push(r.effect);
  }
  return { stroke, effects, last: effects.at(-1) };
}

test('edgeAt gives the nearest edge of the board, checked against every segment', () => {
  const size = 3;
  const segments = [];
  for (let y = 0; y <= size; y++) {
    for (let x = 0; x <= size; x++) {
      if (x < size) segments.push({ id: `${x},${y}|${x + 1},${y}`, a: [x, y], b: [x + 1, y] });
      if (y < size) segments.push({ id: `${x},${y}|${x},${y + 1}`, a: [x, y], b: [x, y + 1] });
    }
  }
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const distance = (px, py, { a, b }) => Math.hypot(px - clamp(px, a[0], b[0]), py - clamp(py, a[1], b[1]));
  for (let i = 0; i <= 80; i++) {
    for (let j = 0; j <= 80; j++) {
      const x = -0.5 + i * 0.05;
      const y = -0.5 + j * 0.05;
      const got = segments.find((s) => s.id === edgeAt(size, x, y));
      assert.ok(got, `no edge at ${x},${y}`);
      const best = Math.min(...segments.map((s) => distance(x, y, s)));
      assert.ok(distance(x, y, got) <= best + 1e-9, `not nearest at ${x},${y}: ${got.id}`);
    }
  }
  const t = dotsFor({ width: size, height: size });
  for (const s of segments) assert.equal(t.edgeBetween(`${s.a}`, `${s.b}`), s.id);
});

test('off the board there is no dot and no edge', () => {
  for (const [x, y] of [[-0.6, 1], [1, -0.6], [5.6, 1], [1, 5.6]]) {
    assert.equal(dotAt(5, x, y), null);
    assert.equal(edgeAt(5, x, y), null);
  }
  assert.deepEqual(dotAt(5, -0.4, 5.4), { x: 0, y: 5 });
});

test('a canvas point maps to the edge under it: one zone is one cell across', () => {
  for (const [size, px] of [[5, 59], [7, 45], [9, 37]]) {
    const m = viewMetrics(size + 1, size + 1, 390, 390);
    assert.equal(Math.round(m.scale), px);
    assert.ok(Math.abs(m.scale - 390 / (size + 1 + MARGIN)) < 1e-9);
    // Just above and just below the middle of the top-left cell's top side.
    for (const dy of [-10, 10]) {
      const g = pointToGrid(m, 390 / 2 - (size / 2 - 0.5) * m.scale, 390 / 2 - (size / 2) * m.scale + dy);
      assert.equal(edgeAt(size, g.x, g.y), '0,0|1,0');
    }
  }
});

test('a tap cycles empty, line, x, empty', () => {
  const edge = '0,0|1,0';
  const line = cycleEdge(EMPTY, edge);
  assert.deepEqual(line, { lines: [edge], marks: [] });
  const mark = cycleEdge(line, edge);
  assert.deepEqual(mark, { lines: [], marks: [edge] });
  assert.deepEqual(cycleEdge(mark, edge), EMPTY);
  assert.deepEqual(run([['down', 0.5, 0.1], ['up', 0.5, 0.1]]).last, { type: 'commit', state: line });
});

test('a wobbly tap on the middle of an edge stays a tap', () => {
  const r = run([['down', 0.49, 0], ['move', 0.49 + TAP_SLOP - 0.01, 0], ['up', 0.49 + TAP_SLOP - 0.01, 0]], 5, {
    lines: ['0,0|1,0'],
    marks: [],
  });
  assert.deepEqual(r.effects, [{ type: 'commit', state: { lines: [], marks: ['0,0|1,0'] } }]);
});

test('a drag draws dot to dot, turns, skips no edge, and erases when it goes back', () => {
  const drawn = run([['down', 0, 0], ['move', 3, 0], ['move', 3, 1], ['up', 3, 1]]);
  assert.deepEqual(drawn.last, {
    type: 'commit',
    state: { lines: ['0,0|1,0', '1,0|2,0', '2,0|3,0', '3,0|3,1'], marks: [] },
  });
  const back = run([['down', 3, 1], ['move', 3, 0], ['move', 2, 0], ['up', 2, 0]], 5, drawn.last.state);
  assert.deepEqual(back.last.state.lines, ['0,0|1,0', '1,0|2,0']);
});

test('a drag over an x draws a line, and a drag stops at the board edge', () => {
  const r = run([['down', 0, 0], ['move', 1, 0], ['move', -2, 0], ['up', -2, 0]], 5, { lines: [], marks: ['0,0|1,0'] });
  assert.deepEqual(r.effects[0].state, { lines: ['0,0|1,0'], marks: [] });
  assert.deepEqual(r.last.state, EMPTY);
});

test('a second finger or pointercancel abandons the stroke until all fingers lift', () => {
  const second = run([['down', 0, 0], ['move', 2, 0], ['down', 4, 4, 2], ['move', 3, 0], ['up', 3, 0], ['up', 4, 4, 2]]);
  assert.deepEqual(second.effects.map((e) => e.type), ['preview', 'abandon']);
  assert.equal(second.stroke.phase, 'idle');
  const cancel = run([['down', 0, 0], ['move', 2, 0], ['cancel', 0, 0]]);
  assert.deepEqual(cancel.effects.map((e) => e.type), ['preview', 'abandon']);
  assert.deepEqual(run([['down', 9, 9], ['move', 0, 0], ['up', 0, 0]]).effects, []);
});

test('saves are under fences.v1 keys, and bad text is refused', () => {
  assert.equal(levelKey(LEVEL), 'fences.v1.level.5.easy');
  assert.deepEqual(readSettings('{nope'), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings(serialiseSettings({ size: 9, difficulty: 'expert' })), { grid: false, size: 9, difficulty: 'expert' });
  const puzzle = poolFor(pool, LEVEL)[0];
  const text = serialiseLevel(LEVEL, { puzzle, state: { lines: ['0,0|1,0'], marks: ['0,0|0,1'] } });
  assert.deepEqual(readLevel(text, LEVEL).state, { lines: ['0,0|1,0'], marks: ['0,0|0,1'] });
  assert.equal(readLevel(text, { size: 7, difficulty: 'easy' }).ok, false);
  const bad = serialiseLevel(LEVEL, { puzzle, state: { lines: ['0,0|2,0'], marks: [] } });
  assert.equal(readLevel(bad, LEVEL).stateLost, true);
});

test('Fences: resume, Reset through the five with a repeat note, other games untouched', () => {
  assert.equal(readGame('fences'), 'fences');
  const store = new Map([['pearls.v1.settings', 'kept']]);
  const game = setup(store);
  let entry = game.open(LEVEL);
  assert.match(entry.note, /Puzzle 1 of 5/);
  game.save(LEVEL, { lines: ['0,0|1,0'], marks: [] });
  assert.deepEqual(setup(store).open(LEVEL).state.lines, ['0,0|1,0']);
  const seen = [signature(entry.puzzle)];
  for (let i = 1; i < 5; i++) {
    entry = game.fresh(LEVEL);
    assert.doesNotMatch(entry.note, /repeat/);
    seen.push(signature(entry.puzzle));
  }
  assert.deepEqual(seen, poolFor(pool, LEVEL).map(signature));
  assert.match(game.fresh(LEVEL).note, /repeat/);
  assert.equal(store.get('pearls.v1.settings'), 'kept');
  assert.ok([...store.keys()].every((k) => k === 'pearls.v1.settings' || k.startsWith('fences.v1.')));
});

test('Fences view and status: unsolved, wrong and solved; one drag is one undo step', () => {
  const game = setup();
  const { puzzle, state } = game.open(LEVEL);
  assert.equal(game.view(puzzle, state, game.check(puzzle, state), {}).width, 6);
  assert.equal(game.view(game.blank(LEVEL), game.empty, { status: 'unsolved', violations: [] }, {}).dots.length, 36);

  let history = createHistory(state);
  let stroke;
  for (const [type, x, y] of [['down', 0, 0], ['move', 1, 0], ['move', 2, 0], ['up', 2, 0]]) {
    const r = game.stroke(stroke, puzzle, history.present, { type, id: 1, x, y });
    stroke = r.stroke;
    if (r.effect.type === 'none') continue;
    const a = game.apply(r.effect, puzzle, history.present);
    if (a.next !== undefined) history = push(history, a.next);
  }
  assert.equal(history.past.length, 1);
  assert.deepEqual(undo(history).present, state);

  const t = dotsFor(puzzle);
  const done = { lines: solve(puzzle).solution.map((s) => t.edgeBetween(s.a, s.b)).sort(), marks: [] };
  const ok = game.check(puzzle, done);
  assert.equal(ok.status, 'solved');
  assert.match(game.statusText(ok), /^Solved/);
  assert.ok(game.view(puzzle, done, ok, {}).clues.every((c) => c.tone === 'good'));

  const branch = { lines: ['0,1|1,1', '1,0|1,1', '1,1|2,1'], marks: ['3,3|4,3'] };
  const bad = game.check(puzzle, branch);
  assert.equal(bad.status, 'invalid');
  const v = game.view(puzzle, branch, bad, {});
  assert.deepEqual(v.rings, [{ x: 1, y: 1 }]);
  assert.ok(v.lines.every((l) => l.tone === 'bad'));
  assert.deepEqual(v.marks, [{ x: 3.5, y: 3 }]);
  assert.match(game.statusText(bad), /^Something is wrong/);

  const none = game.check(puzzle, game.empty);
  assert.match(game.statusText(none), /not met yet/);
  assert.match(game.statusText(none, { checked: true }), /^No rule is broken so far/);
});
