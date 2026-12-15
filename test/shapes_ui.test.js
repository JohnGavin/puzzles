import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGames, readGame } from '../src/ui/games.js';
import { createHistory, push, undo } from '../src/core/history.js';
import { check } from '../src/core/shapes/rules.js';
import { serialiseLevel, readLevel, readSettings, levelKey, SETTINGS_KEY } from '../src/core/shapes/save.js';
import { layoutShapes, TOUCH } from '../src/ui/shapes_layout.js';
import { shapesStroke, floating, hit, LIFT } from '../src/input/shapes_logic.js';
import { drawShapes, shapesStatusText } from '../src/ui/shapes_viewmodel.js';
import { S, CORNERS } from './helpers/shapes_fixtures.js';

const layout = layoutShapes(360, 450, CORNERS);
const context = (state = []) => ({ puzzle: CORNERS, state, layout });
const centre = (slot) => ({ x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 });
// Where the finger must be so that the piece's top left square is (col, row).
const finger = (piece, col, row, l = layout) => {
  const rows = CORNERS.pieces[piece].split('/');
  return {
    x: l.board.x + (col + rows[0].length / 2) * l.cell,
    y: l.board.y + (row + rows.length) * l.cell + LIFT,
  };
};

function drag(state, from, to, { up = 'up' } = {}) {
  let r = shapesStroke(null, context(state), { type: 'down', id: 1, ...from });
  r = shapesStroke(r.stroke, context(state), { type: 'move', id: 1, ...to });
  return shapesStroke(r.stroke, context(state), { type: up, id: 1, ...to });
}

test('layout: board and tray fit the canvas and every slot is a touch target', () => {
  for (const [w, h] of [[360, 449], [360, 380], [390, 650]]) {
    for (const size of [5, 6, 7, 8]) {
      // Many three-square pieces: a crowded tray.
      const count = Math.floor((size * size) / 3);
      const pieces = Array.from({ length: count }, (_, i) => (i % 2 ? '###' : '#/#/#'));
      const l = layoutShapes(w, h, { size, pieces });
      assert.ok(l.cell >= 24, `${w}x${h} ${size}: cell ${l.cell}`);
      assert.equal(l.slots.length, count);
      for (const s of l.slots) {
        assert.ok(s.w >= TOUCH && s.h >= TOUCH);
        assert.ok(s.x >= 0 && s.x + s.w <= w && s.y >= l.board.y + l.board.side, `${w}x${h} ${size}`);
        assert.ok(s.y + s.h <= h, `${w}x${h} ${size}: tray runs off at ${s.y + s.h}`);
      }
    }
  }
});

// The most pieces the generator can make at 8x8: two of two squares (its limit)
// and the other 60 squares in threes. 449 px is what a 360x640 screen leaves
// below the lists and buttons and above the status line (measured in Chrome).
test('layout: the fullest 8x8 tray still fits a 360 by 640 screen', () => {
  const pieces = ['##', '#/#', ...Array.from({ length: 20 }, (_, i) => (i % 2 ? '###' : '#/#/#'))];
  const l = layoutShapes(360, 449, { size: 8, pieces });
  const last = l.slots.at(-1);
  assert.ok(last.y + last.h <= 449, `ends at ${last.y + last.h}`);
  assert.ok(l.cell >= 24, `cell ${l.cell}`);
});

test('a tray piece floats above the finger and drops where it fits', () => {
  const f = floating(context(), 0, finger(0, 0, 0).x, finger(0, 0, 0).y);
  assert.deepEqual([f.at, f.legal], [[0, 0], true]);
  assert.equal(f.top + 2 * layout.cell, finger(0, 0, 0).y - LIFT);
  const r = drag([], centre(layout.slots[0]), finger(0, 0, 0));
  assert.deepEqual(r.effect, { type: 'commit', state: [[0, 0, 0]] });
  assert.equal(r.stroke, null);
});

test('a tray piece dropped where it does not fit goes back', () => {
  assert.deepEqual(drag([[0, 0, 0]], centre(layout.slots[1]), finger(1, 0, 0)).effect, { type: 'refused' });
  // Off the board entirely: no message.
  assert.deepEqual(drag([], centre(layout.slots[1]), { x: 5, y: 700 }).effect, { type: 'none' });
});

test('a placed piece moves, returns on a tap, and returns when dragged off', () => {
  const state = [[1, 1, 1]];
  const at = { x: layout.board.x + 1.5 * layout.cell, y: layout.board.y + 1.5 * layout.cell };
  assert.deepEqual(hit(context(state), at.x, at.y), { piece: 1, from: 'board' });
  assert.deepEqual(drag(state, at, finger(1, 0, 0)).effect.state, [[1, 0, 0]]);
  assert.deepEqual(drag(state, at, { x: at.x + 2, y: at.y + 2 }).effect, { type: 'commit', state: [] });
  assert.deepEqual(drag(state, at, { x: 5, y: 700 }).effect, { type: 'commit', state: [], refused: false });
  const blocked = [[0, 0, 0], [1, 1, 1]];
  const off = drag(blocked, at, finger(1, 0, 0)).effect;
  assert.deepEqual(off, { type: 'commit', state: [[0, 0, 0]], refused: true });
});

test('a second finger is ignored and cancel changes nothing', () => {
  const from = centre(layout.slots[0]);
  let r = shapesStroke(null, context(), { type: 'down', id: 1, ...from });
  r = shapesStroke(r.stroke, context(), { type: 'move', id: 1, ...finger(0, 0, 0) });
  const shown = r.effect.drag;
  for (const type of ['down', 'move', 'up', 'cancel']) {
    const other = shapesStroke(r.stroke, context(), { type, id: 2, ...centre(layout.slots[1]) });
    assert.equal(other.stroke, r.stroke, type);
    assert.deepEqual(other.effect, { type: 'preview', drag: shown }, type);
  }
  const gone = shapesStroke(r.stroke, context(), { type: 'cancel', id: 1, x: 0, y: 0 });
  assert.deepEqual([gone.stroke, gone.effect], [null, { type: 'preview', drag: null }]);
});

test('drawing: a ghost only where the piece fits', () => {
  const unsolved = check(CORNERS, []);
  const ghosts = (to) => drawShapes(CORNERS, [], unsolved, { piece: 0, ...to }, 360, 450).filter((r) => r.z >= 2 && r.z < 3);
  assert.ok(ghosts(finger(0, 0, 0)).length > 0);
  assert.equal(ghosts(finger(0, 1, 0)).length, 0);
});

test('status line', () => {
  assert.match(shapesStatusText(check(CORNERS, [])), /^2 pieces to place/);
  assert.match(shapesStatusText(check(CORNERS, [[0, 0, 0]]), { checked: true }), /1 piece still to place/);
  assert.match(shapesStatusText(check(CORNERS, [[0, 0, 0], [1, 1, 1]])), /^Solved/);
});

const LEVEL = { size: 5, difficulty: 'easy' };
const A = S(5, ['#####', '#####', '#####', '#####', '#####']);
const B = S(5, ['#/#/#/#/#', '#/#/#/#/#', '#/#/#/#/#', '#/#/#/#/#', '#/#/#/#/#']);
const pool = { levels: { '5.easy': [A, B] } };

function setup(store = new Map()) {
  const games = createGames({
    get: (k) => store.get(k) ?? null,
    set: (k, v) => store.set(k, v),
    newSeed: () => 1,
    shapesPool: pool,
  });
  return { store, ...games };
}

test('saves are under shapes.v1 keys and resume', () => {
  assert.equal(readGame('shapes'), 'shapes');
  assert.equal(SETTINGS_KEY, 'shapes.v1.settings');
  assert.equal(levelKey(LEVEL), 'shapes.v1.level.5.easy');
  const { store, shapes } = setup();
  const first = shapes.open(LEVEL);
  assert.match(first.note, /Puzzle 1 of 2/);
  shapes.save(LEVEL, [[1, 0, 1]]);
  shapes.writeSettings(shapes.readSettings());
  const again = setup(store).shapes.open(LEVEL);
  assert.deepEqual(again.puzzle, A);
  assert.deepEqual(again.state, [[1, 0, 1]]);
  assert.ok([...store.keys()].every((k) => k.startsWith('shapes.v1.')));
});

test('Reset goes to the next board and says when it repeats', () => {
  const { shapes } = setup();
  shapes.open(LEVEL);
  const second = shapes.fresh(LEVEL);
  assert.deepEqual([second.puzzle, second.state], [B, []]);
  assert.doesNotMatch(second.note, /repeat/);
  const third = shapes.fresh(LEVEL);
  assert.deepEqual(third.puzzle, A);
  assert.match(third.note, /repeat/);
  assert.equal(shapes.canReset(LEVEL), true);
  assert.equal(shapes.available({ size: 5, difficulty: 'expert' }), false);
  assert.deepEqual(shapes.nearest({ size: 5, difficulty: 'expert' }), LEVEL);
});

test('saved text: a bad state keeps the board, other text is refused', () => {
  const text = serialiseLevel(LEVEL, { puzzle: A, state: [[0, 0, 0]] });
  assert.deepEqual(readLevel(text, LEVEL).state, [[0, 0, 0]]);
  for (const placed of [[[0, 0, 0], [1, 0, 0]], [[9, 0, 0]], [[0, 0]], [[-1, 0, 0]], 'x']) {
    const r = readLevel(JSON.stringify({ ...JSON.parse(text), placed }), LEVEL);
    assert.deepEqual([r.ok, r.stateLost, r.state], [true, true, []], JSON.stringify(placed));
  }
  for (const bad of [null, '{nope', '[]', '{"v":2}', text.replace('"size":5,"pieces"', '"size":6,"pieces"')]) {
    assert.equal(readLevel(bad, LEVEL).ok, false, bad);
  }
  assert.deepEqual(readSettings('{"v":1,"size":9,"difficulty":"hard"}'), { size: 5, difficulty: 'hard' });
});

test('one drop is one undo step', () => {
  const { shapes } = setup();
  const { puzzle, state } = shapes.open(LEVEL);
  const l = layoutShapes(360, 450, puzzle);
  const to = { x: l.board.x + 2.5 * l.cell, y: l.board.y + l.cell + LIFT };
  let history = createHistory(state);
  let stroke;
  for (const event of [['down', centre(l.slots[0])], ['move', to], ['up', to]]) {
    const r = shapes.stroke(stroke, puzzle, history.present, { type: event[0], id: 1, ...event[1] }, { w: 360, h: 450 });
    stroke = r.stroke;
    const a = shapes.apply(r.effect, puzzle, history.present);
    if (a.next !== undefined) history = push(history, a.next);
  }
  assert.deepEqual(history.present, [[0, 0, 0]]);
  assert.equal(history.past.length, 1);
  assert.deepEqual(undo(history).present, []);
});
