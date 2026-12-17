import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGames, readGame } from '../src/ui/games.js';
import { createHistory, push, undo } from '../src/core/history.js';
import { solve } from '../src/core/lamps/solver.js';
import { signature, poolFor } from '../src/core/lamps/pool.js';
import { levelKey, readLevel, serialiseLevel, readSettings, serialiseSettings, DEFAULT_SETTINGS } from '../src/core/lamps/save.js';
import { cellAt, cycleCell, lampStroke, initialLampStroke, TAP_SLOP } from '../src/input/lamps_logic.js';
import { viewMetrics, pointToGrid, gridToPoint } from '../src/core/view.js';
import { puzzleOf } from './helpers/lamps_fixtures.js';

const pool = JSON.parse(readFileSync(new URL('../data/lamps_pool.json', import.meta.url), 'utf8'));
const LEVEL = { size: 5, difficulty: 'easy' };
const EMPTY = { lamps: [], marks: [] };
const BOARD = puzzleOf(3, 3, [[1, 1, 0]]);

function setup(store = new Map(), lampsPool = pool) {
  return createGames({ get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v), lampsPool }).lamps;
}

// Feeds [type, x, y, id?] events; returns the effects that are not 'none'.
function run(events, state = EMPTY, puzzle = BOARD) {
  let stroke = initialLampStroke;
  const effects = [];
  for (const [type, x, y, id = 1] of events) {
    const r = lampStroke(stroke, puzzle, state, { type, id, x, y });
    stroke = r.stroke;
    if (r.effect.type !== 'none') effects.push(r.effect);
  }
  return { stroke, effects };
}

test('a tap cycles empty, lamp, cross, empty', () => {
  const lamp = cycleCell(EMPTY, '0,0');
  assert.deepEqual(lamp, { lamps: ['0,0'], marks: [] });
  const cross = cycleCell(lamp, '0,0');
  assert.deepEqual(cross, { lamps: [], marks: ['0,0'] });
  assert.deepEqual(cycleCell(cross, '0,0'), EMPTY);
  assert.deepEqual(run([['down', 0.2, -0.2], ['up', 0.2, -0.2]]).effects, [{ type: 'commit', state: lamp }]);
});

test('a tap on a wall or off the board does nothing', () => {
  assert.deepEqual(run([['down', 1, 1], ['up', 1, 1]]).effects, []);
  assert.deepEqual(run([['down', 2.6, 0], ['up', 2.6, 0]]).effects, []);
  assert.equal(cellAt(3, 3, -0.6, 0), null);
  assert.equal(cellAt(3, 3, -0.4, 2.4), '0,2');
});

test('a wobble within the slop is a tap; a drag, a second finger or a cancel is not', () => {
  const near = TAP_SLOP - 0.01;
  assert.equal(run([['down', 0, 0], ['move', near, 0], ['up', near, 0]]).effects.length, 1);
  assert.deepEqual(run([['down', 0, 0], ['move', 1, 0], ['move', 0, 0], ['up', 0, 0]]).effects, []);
  assert.deepEqual(run([['down', 0, 0], ['up', 1, 0]]).effects, []);
  const second = run([['down', 0, 0], ['down', 2, 2, 2], ['up', 0, 0], ['up', 2, 2, 2]]);
  assert.deepEqual(second.effects, []);
  assert.equal(second.stroke.active.length, 0);
  assert.deepEqual(run([['down', 0, 0], ['cancel', 0, 0]]).effects, []);
});

test('a canvas point maps to the cell under it, on 360 px and 390 px screens', () => {
  for (const [size, at360, at390] of [[5, 64, 70], [7, 47, 51], [10, 34, 37]]) {
    for (const [css, px] of [[360, at360], [390, at390]]) {
      const m = viewMetrics(size, size, css, css);
      assert.equal(Math.round(m.scale), px, `${size} at ${css}`);
      const p = gridToPoint(m, size - 1, 0);
      const g = pointToGrid(m, p.x + 0.4 * m.scale, p.y - 0.4 * m.scale);
      assert.equal(cellAt(size, size, g.x, g.y), `${size - 1},0`);
    }
  }
});

test('saves are under lamps.v1 keys, and bad text is refused', () => {
  assert.equal(levelKey(LEVEL), 'lamps.v1.level.5.easy');
  assert.deepEqual(readSettings('{nope'), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings(serialiseSettings({ size: 10, difficulty: 'expert' })), { grid: false, size: 10, difficulty: 'expert' });
  const puzzle = poolFor(pool, LEVEL)[0];
  const [a, b] = solve(puzzle).solution;
  const state = { lamps: [a], marks: [b] };
  const text = serialiseLevel(LEVEL, { puzzle, state });
  assert.deepEqual(readLevel(text, LEVEL).state, state);
  assert.equal(readLevel(text, { size: 7, difficulty: 'easy' }).ok, false);
  for (const bad of [{ lamps: [puzzle.walls[0].cell], marks: [] }, { lamps: [a], marks: [a] }]) {
    assert.equal(readLevel(serialiseLevel(LEVEL, { puzzle, state: bad }), LEVEL).stateLost, true);
  }
});

test('Lamps: resume, Reset through the five with a repeat note, other games untouched', () => {
  assert.equal(readGame('lamps'), 'lamps');
  const store = new Map([['fences.v1.settings', 'kept']]);
  const game = setup(store);
  let entry = game.open(LEVEL);
  assert.match(entry.note, /Puzzle 1 of 5/);
  const saved = { lamps: [solve(entry.puzzle).solution[0]], marks: [] };
  game.save(LEVEL, saved);
  assert.deepEqual(setup(store).open(LEVEL).state, saved);
  const seen = [signature(entry.puzzle)];
  for (let i = 1; i < 5; i++) {
    entry = game.fresh(LEVEL);
    assert.doesNotMatch(entry.note, /repeat/);
    seen.push(signature(entry.puzzle));
  }
  assert.deepEqual(seen, poolFor(pool, LEVEL).map(signature));
  assert.match(game.fresh(LEVEL).note, /repeat/);
  assert.ok([...store.keys()].every((k) => k === 'fences.v1.settings' || k.startsWith('lamps.v1.')));
});

test('Lamps: empty expert levels are unavailable and fall back to hard; one board cannot Reset', () => {
  const game = setup();
  for (const size of [5, 7]) {
    assert.equal(game.available({ size, difficulty: 'expert' }), false);
    assert.deepEqual(game.nearest({ size, difficulty: 'expert' }), { size, difficulty: 'hard' });
  }
  assert.equal(game.available({ size: 10, difficulty: 'expert' }), true);
  assert.equal(game.canReset({ size: 10, difficulty: 'expert' }), false);
});

test('Lamps view and status: unsolved, wrong and solved; a tap is one undo step', () => {
  const game = setup();
  const view = (state) => game.view(BOARD, state, game.check(BOARD, state), {});
  assert.equal(view(EMPTY).width, 3);
  assert.equal(view({ lamps: ['0,0'], marks: ['1,0'] }).lit.length, 5);

  let history = createHistory(EMPTY);
  let stroke;
  for (const type of ['down', 'up']) {
    const r = game.stroke(stroke, BOARD, history.present, { type, id: 1, x: 0, y: 0 });
    stroke = r.stroke;
    if (r.effect.type === 'none') continue;
    history = push(history, game.apply(r.effect, BOARD, history.present).next);
  }
  assert.equal(history.past.length, 1);
  assert.deepEqual(undo(history).present, EMPTY);

  const done = { lamps: ['0,0', '2,2'], marks: [] };
  assert.match(game.statusText(game.check(BOARD, done)), /^Solved/);
  assert.ok(view(done).lamps.every((l) => l.tone === 'good'));

  const clash = { lamps: ['0,0', '2,0'], marks: [] };
  assert.ok(view(clash).lamps.every((l) => l.tone === 'bad'));
  assert.match(game.statusText(game.check(BOARD, clash)), /two lamps light each other/);

  // A lamp beside a wall numbered 0: the wall is framed.
  assert.ok(view({ lamps: ['1,0'], marks: [] }).walls[0].bad);
  const stuck = puzzleOf(2, 1, [[1, 0, 0]]);
  assert.deepEqual(game.view(stuck, EMPTY, game.check(stuck, EMPTY), {}).stuck, [{ x: 0, y: 0 }]);

  const none = game.check(BOARD, EMPTY);
  assert.match(game.statusText(none), /^8 cells still dark/);
  assert.match(game.statusText(none, { checked: true }), /^No rule is broken so far/);
});
