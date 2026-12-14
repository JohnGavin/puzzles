import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pearlStroke, initialPearlStroke, cellAt, edgeNear, toggleLine, tapEdge } from '../src/input/pearls_logic.js';

const SIZE = { width: 4, height: 4 };
const EMPTY = { lines: [], marks: [] };

// Runs [type, x, y, id] events and returns every effect that is not 'none'.
function run(events, state = EMPTY) {
  let stroke = initialPearlStroke;
  const effects = [];
  for (const [type, x, y, id = 1] of events) {
    const r = pearlStroke(stroke, SIZE, state, { type, id, x, y });
    stroke = r.stroke;
    if (r.effect.type !== 'none') effects.push(r.effect);
  }
  return { stroke, effects, last: effects.at(-1) };
}

test('cellAt and edgeNear', () => {
  assert.deepEqual(cellAt(SIZE, 1.4, 2.6), { x: 1, y: 3 });
  assert.equal(cellAt(SIZE, -0.6, 0), null);
  assert.equal(cellAt(SIZE, 0, 3.6), null);
  assert.equal(edgeNear(SIZE, 0.5, 0.1), '0,0|1,0');
  assert.equal(edgeNear(SIZE, 2.1, 1.55), '2,1|2,2');
  assert.equal(edgeNear(SIZE, 1, 1), null); // a cell centre is no edge
  assert.equal(edgeNear(SIZE, -0.3, 0), null); // nor is the outer border
});

test('one drag draws several segments and commits once', () => {
  const r = run([['down', 0, 0], ['move', 1, 0], ['move', 2, 0], ['move', 2, 1], ['up', 2, 1]]);
  assert.equal(r.effects.filter((e) => e.type === 'commit').length, 1);
  assert.deepEqual(r.last, { type: 'commit', state: { lines: ['0,0|1,0', '1,0|2,0', '2,0|2,1'], marks: [] } });
  assert.equal(r.stroke, initialPearlStroke);
});

test('a fast drag fills the cells it jumped over', () => {
  const r = run([['down', 0, 0], ['up', 3, 0]]);
  assert.deepEqual(r.last.state.lines, ['0,0|1,0', '1,0|2,0', '2,0|3,0']);
  // A diagonal jump becomes a staircase of orthogonal steps, never a diagonal.
  assert.equal(run([['down', 0, 0], ['up', 2, 2]]).last.state.lines.length, 4);
});

test('dragging back over a segment erases it; earlier lines can be erased too', () => {
  const back = run([['down', 0, 0], ['move', 1, 0], ['move', 2, 0], ['move', 1, 0], ['up', 1, 0]]);
  assert.deepEqual(back.last.state.lines, ['0,0|1,0']);
  const drawn = { lines: ['0,0|1,0'], marks: [] };
  assert.deepEqual(run([['down', 1, 0], ['move', 0, 0], ['up', 0, 0]], drawn).last.state.lines, []);
});

test('a finger trembling on a cell boundary does not draw and erase', () => {
  const r = run([['down', 0, 0], ['move', 0.6, 0], ['move', 0.45, 0], ['move', 0.6, 0]]);
  assert.deepEqual(r.effects, []);
});

test('leaving the board stops at its edge', () => {
  const r = run([['down', 3, 0], ['move', 5, 0], ['up', 5, 0]]);
  assert.deepEqual(r.effects, []);
});

test('a tap near an edge toggles an x; a tap on a line removes it; a tap on a centre does nothing', () => {
  const on = run([['down', 0.5, 0], ['up', 0.52, 0.02]]).last.state;
  assert.deepEqual(on, { lines: [], marks: ['0,0|1,0'] });
  assert.deepEqual(run([['down', 0.5, 0], ['up', 0.5, 0]], on).last.state, EMPTY);
  const line = { lines: ['0,0|1,0'], marks: [] };
  assert.deepEqual(run([['down', 0.5, 0], ['up', 0.5, 0]], line).last.state, EMPTY);
  assert.deepEqual(run([['down', 1, 1], ['up', 1, 1]]).effects, []);
  // A finger that wandered is not a tap.
  assert.deepEqual(run([['down', 0.5, 0], ['up', 0.5, 0.4]]).effects, []);
});

test('a line drawn over an x takes the x away', () => {
  assert.deepEqual(toggleLine({ lines: [], marks: ['0,0|1,0'] }, '0,0|1,0'), { lines: ['0,0|1,0'], marks: [] });
  assert.deepEqual(tapEdge(EMPTY, '0,0|0,1'), { lines: [], marks: ['0,0|0,1'] });
});

test('a second finger abandons the stroke and nothing is committed', () => {
  const r = run([['down', 0, 0, 1], ['move', 1, 0, 1], ['down', 3, 3, 2], ['move', 2, 0, 1], ['up', 2, 0, 1], ['up', 3, 3, 2]]);
  assert.deepEqual(r.effects.map((e) => e.type), ['preview', 'abandon']);
  assert.equal(r.stroke, initialPearlStroke);
});

test('pointercancel abandons the stroke', () => {
  const r = run([['down', 0, 0], ['move', 1, 0], ['cancel', 0, 0], ['up', 2, 0]]);
  assert.deepEqual(r.effects.map((e) => e.type), ['preview', 'abandon']);
});

test('a stroke starting off the board does nothing', () => {
  assert.deepEqual(run([['down', -0.8, 0], ['move', 1, 0], ['up', 2, 0]]).effects, []);
});

test('the state passed in is never changed', () => {
  const state = Object.freeze({ lines: Object.freeze(['0,0|1,0']), marks: Object.freeze([]) });
  assert.doesNotThrow(() => run([['down', 1, 0], ['move', 3, 0], ['up', 3, 0]], state));
});
