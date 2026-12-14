import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGames, readGame } from '../src/ui/games.js';
import { createHistory, push, undo } from '../src/core/history.js';
import { solve } from '../src/core/pearls/solver.js';
import { signature, poolFor } from '../src/core/pearls/pool.js';
import { topologyFor } from '../src/core/topology.js';
import { levelKey, serialiseLevel, readLevel } from '../src/core/pearls/save.js';
import * as bridgesSave from '../src/core/save.js';
import { P } from './helpers/bridges_fixtures.js';

const pool = JSON.parse(readFileSync(new URL('../data/pearls_pool.json', import.meta.url), 'utf8'));
const LEVEL = { size: 5, difficulty: 'easy' };

function setup(store = new Map(), deps = {}) {
  const games = createGames({
    get: (k) => store.get(k) ?? null,
    set: (k, v) => store.set(k, v),
    newSeed: () => 1,
    pool,
    ...deps,
  });
  return { store, ...games };
}

const solvedState = (puzzle) => {
  const t = topologyFor(puzzle.topology);
  return { lines: solve(puzzle).solution.map((s) => t.edgeBetween(s.a, s.b)).sort(), marks: [] };
};

test('the saved game choice defaults to Bridges', () => {
  assert.equal(readGame(null), 'bridges');
  assert.equal(readGame('nonsense'), 'bridges');
  assert.equal(readGame('pearls'), 'pearls');
});

test('Bridges progress saved before this milestone still resumes', () => {
  const puzzle = P(5, 5, [[0, 0, 1], [2, 0, 1]]);
  // The text the M2 build wrote, under its keys (pinned in save.test.js).
  const store = new Map([
    [bridgesSave.levelKey(LEVEL), JSON.stringify({ v: 2, size: 5, difficulty: 'easy', puzzle, bridges: [[0, 1, 1]], recent: [] })],
    [bridgesSave.SETTINGS_KEY, '{"v":2,"grid":true,"circles":true,"size":5,"difficulty":"easy"}'],
  ]);
  const { bridges } = setup(store);
  assert.deepEqual(bridges.readSettings(), { grid: true, circles: true, size: 5, difficulty: 'easy' });
  const e = bridges.open(LEVEL);
  assert.deepEqual(e.puzzle, puzzle);
  assert.deepEqual(e.state, [{ a: 0, b: 1, count: 1 }]);
});

test('Pearls: a reload resumes the same board, lines and marks', () => {
  const { store, pearls } = setup();
  const a = pearls.open(LEVEL);
  assert.match(a.note, /Puzzle 1 of 5/);
  const state = { lines: ['0,0|1,0'], marks: ['0,0|0,1'] };
  pearls.save(LEVEL, state);
  const b = setup(store).pearls.open(LEVEL);
  assert.deepEqual(b.puzzle, a.puzzle);
  assert.deepEqual(b.state, state);
});

test('Pearls: Reset goes through the pool, never the one on screen, and says when it repeats', () => {
  const { pearls } = setup();
  const list = poolFor(pool, LEVEL).map(signature);
  let entry = pearls.open(LEVEL);
  const seen = [signature(entry.puzzle)];
  for (let i = 1; i < list.length; i++) {
    pearls.save(LEVEL, { lines: ['0,0|1,0'], marks: [] });
    entry = pearls.fresh(LEVEL);
    assert.deepEqual(entry.state.lines, []);
    assert.doesNotMatch(entry.note, /repeat/);
    seen.push(signature(entry.puzzle));
  }
  assert.deepEqual(seen, list);
  entry = pearls.fresh(LEVEL);
  assert.equal(signature(entry.puzzle), list[0]);
  assert.match(entry.note, /repeat/);
});

test('Pearls: resume works with storage blocked, and a board no longer in the pool is kept', () => {
  const blocked = createGames({ get: () => null, set: () => {}, newSeed: () => 1, pool }).pearls;
  blocked.open(LEVEL);
  blocked.save(LEVEL, { lines: ['0,0|1,0'], marks: [] });
  assert.deepEqual(blocked.open(LEVEL).state.lines, ['0,0|1,0']);

  const old = { ...poolFor(pool, LEVEL)[0], pearls: [{ node: '0,0', colour: 'black' }] };
  const store = new Map([[levelKey(LEVEL), serialiseLevel(LEVEL, { puzzle: old, state: { lines: [], marks: [] } })]]);
  const { pearls } = setup(store);
  assert.deepEqual(pearls.open(LEVEL).puzzle, old);
  assert.equal(signature(pearls.fresh(LEVEL).puzzle), signature(poolFor(pool, LEVEL)[0]));
});

test('Pearls: unreadable saved text gives a board and a note', () => {
  const store = new Map([[levelKey(LEVEL), '{nope']]);
  const e = setup(store).pearls.open(LEVEL);
  assert.ok(e.puzzle);
  assert.match(e.note, /could not be read/);
  assert.equal(readLevel(store.get(levelKey(LEVEL)), LEVEL).ok, true);
});

test('Pearls: a level with one board cannot Reset, and an empty one is unavailable', () => {
  const one = { levels: { '5.easy': [poolFor(pool, LEVEL)[0]] } };
  const { pearls } = setup(new Map(), { pool: one });
  assert.equal(pearls.canReset(LEVEL), false);
  assert.equal(pearls.available({ size: 5, difficulty: 'expert' }), false);
  assert.deepEqual(pearls.nearest({ size: 5, difficulty: 'expert' }), LEVEL);
  assert.equal(pearls.open({ size: 5, difficulty: 'expert' }).puzzle, null);
});

test('Pearls: one drag is one undo step, and Clear can be undone', () => {
  const { pearls } = setup();
  const { puzzle, state } = pearls.open(LEVEL);
  let stroke;
  let history = createHistory(state);
  for (const [type, x, y] of [['down', 0, 0], ['move', 1, 0], ['move', 2, 0], ['up', 2, 0]]) {
    const r = pearls.stroke(stroke, puzzle, history.present, { type, id: 1, x, y });
    stroke = r.stroke;
    if (r.effect.type === 'none') continue;
    const a = pearls.apply(r.effect, puzzle, history.present);
    if (a.next !== undefined) history = push(history, a.next);
  }
  assert.equal(history.past.length, 1);
  assert.equal(history.present.lines.length, 2);
  const cleared = push(history, pearls.empty);
  assert.deepEqual(undo(cleared).present, history.present);
});

test('Pearls view and status: solved, wrong and unsolved', () => {
  const { pearls } = setup();
  const { puzzle } = pearls.open(LEVEL);

  const done = solvedState(puzzle);
  const ok = pearls.check(puzzle, done);
  assert.equal(ok.status, 'solved');
  const v = pearls.view(puzzle, done, ok, {});
  assert.ok(v.lines.every((l) => l.tone === 'good'));
  assert.equal(v.showGrid, false);
  assert.equal(v.dots.length, 25 - puzzle.pearls.length);
  assert.match(pearls.statusText(ok), /^Solved/);

  const none = pearls.check(puzzle, pearls.empty);
  assert.equal(none.status, 'unsolved');
  assert.match(pearls.statusText(none), /not reached yet/);
  assert.match(pearls.statusText(none, { checked: true }), /^No rule is broken so far/);

  // Three lines at one cell: a branch.
  const branch = { lines: ['0,1|1,1', '1,0|1,1', '1,1|2,1'], marks: ['3,3|4,3'] };
  const bad = pearls.check(puzzle, branch);
  assert.equal(bad.status, 'invalid');
  const w = pearls.view(puzzle, branch, bad, {});
  assert.ok(w.lines.some((l) => l.tone === 'bad'));
  assert.deepEqual(w.marks, [{ x: 3.5, y: 3 }]);
  assert.match(pearls.statusText(bad), /^Something is wrong/);

  // A drag in progress is what gets drawn.
  assert.equal(pearls.view(puzzle, pearls.empty, none, { preview: branch }).lines.length, 3);
});
