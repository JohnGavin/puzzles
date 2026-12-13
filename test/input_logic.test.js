import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewMetrics, pointToGrid, gridToPoint, cellSize } from '../src/core/view.js';
import {
  islandAt,
  bridgeAt,
  cycleBridge,
  pairsCross,
  strokeEvent,
  initialStroke,
} from '../src/input/logic.js';
import { P } from './helpers/bridges_fixtures.js';

// L(0,2)=0 R(4,2)=1 T(2,0)=2 Bm(2,4)=3: L-R and T-Bm would cross at (2,2).
const CROSS = P(5, 5, [[0, 2, 1], [4, 2, 1], [2, 0, 1], [2, 4, 1]]);
// Three in a row 0 - 1 - 2: pair 0-2 passes over island 1.
const ROW3 = P(5, 1, [[0, 0, 1], [2, 0, 2], [4, 0, 1]]);
// Diagonal pair.
const DIAG = P(3, 3, [[0, 0, 1], [2, 2, 1]]);

// ---- view arithmetic -------------------------------------------------------
test('pointToGrid: canvas centre is the board centre; cell centres map to integers', () => {
  const m = viewMetrics(7, 7, 390, 390);
  const c = pointToGrid(m, 195, 195);
  assert.ok(Math.abs(c.x - 3) < 1e-9 && Math.abs(c.y - 3) < 1e-9);
  const p = gridToPoint(m, 1, 5);
  const g = pointToGrid(m, p.x, p.y);
  assert.ok(Math.abs(g.x - 1) < 1e-9 && Math.abs(g.y - 5) < 1e-9);
});

test('pointToGrid: x grows right, y grows down; works on a wide (letterboxed) canvas', () => {
  const m = viewMetrics(5, 3, 800, 300);
  const a = pointToGrid(m, 400, 150);
  const right = pointToGrid(m, 500, 150);
  const down = pointToGrid(m, 400, 250);
  assert.ok(right.x > a.x && Math.abs(right.y - a.y) < 1e-9);
  assert.ok(down.y > a.y && Math.abs(down.x - a.x) < 1e-9);
  // 800/300 is wider than the 5.6/3.6 board, so height limits: scale = 300/3.6.
  assert.ok(Math.abs(m.scale - 300 / 3.6) < 1e-9);
});

test('cells are at least 44 CSS px on a 390 px wide screen for boards up to 8 columns', () => {
  const m = viewMetrics(8, 8, 390, 390);
  assert.ok(cellSize(m) >= 44, `cell ${cellSize(m)}`);
});

test('viewMetrics refuses a zero-size canvas', () => {
  assert.throws(() => viewMetrics(5, 5, 0, 100), RangeError);
});

// ---- hit tests -------------------------------------------------------------
test('islandAt: finds the island whose cell contains the point, else -1', () => {
  assert.equal(islandAt(CROSS, 0.2, 2.4), 0);
  assert.equal(islandAt(CROSS, 3.6, 1.6), 1);
  assert.equal(islandAt(CROSS, 2, 2), -1);
  assert.equal(islandAt(CROSS, -3, 9), -1);
});

test('bridgeAt: near the line and strictly between the islands only', () => {
  const br = [{ a: 0, b: 1, count: 1 }];
  assert.deepEqual(bridgeAt(CROSS, br, 2, 2.1), { a: 0, b: 1 });
  assert.equal(bridgeAt(CROSS, br, 2, 2.6), null); // too far from the line
  assert.equal(bridgeAt(CROSS, br, 0.2, 2), null); // inside the island cell
  assert.equal(bridgeAt(CROSS, [], 2, 2), null);
});

// ---- cycling ---------------------------------------------------------------
test('cycleBridge goes 0 -> 1 -> 2 -> 0', () => {
  let br = [];
  const counts = [];
  for (let i = 0; i < 4; i++) {
    const r = cycleBridge(CROSS, br, 0, 1);
    assert.equal(r.ok, true);
    br = r.bridges;
    counts.push(r.count);
  }
  assert.deepEqual(counts, [1, 2, 0, 1]);
  assert.deepEqual(br, [{ a: 0, b: 1, count: 1 }]);
});

test('cycleBridge: endpoint order does not matter and the input is not mutated', () => {
  const before = [{ a: 0, b: 1, count: 1 }];
  const frozen = JSON.stringify(before);
  const r = cycleBridge(CROSS, before, 1, 0);
  assert.deepEqual(r.bridges, [{ a: 0, b: 1, count: 2 }]);
  assert.equal(JSON.stringify(before), frozen);
});

test('cycleBridge refuses a bridge that would cross an existing one', () => {
  const r = cycleBridge(CROSS, [{ a: 0, b: 1, count: 1 }], 2, 3);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'crossing');
  assert.deepEqual(r.with, { a: 0, b: 1 });
});

test('cycleBridge: crossing is refused for a double bridge too, and removing a bridge is never refused', () => {
  const r = cycleBridge(CROSS, [{ a: 0, b: 1, count: 2 }], 2, 3);
  assert.equal(r.reason, 'crossing');
  // Going 2 -> 0 on an existing bridge is fine even when the other pair is present
  // in a (corrupt, loaded) state that already crosses.
  const crossed = [{ a: 0, b: 1, count: 2 }, { a: 2, b: 3, count: 1 }];
  const off = cycleBridge(CROSS, crossed, 0, 1);
  assert.equal(off.ok, true);
  assert.equal(off.count, 0);
});

test('cycleBridge: bridges meeting at an island do not cross', () => {
  const star = P(5, 5, [[2, 2, 2], [0, 2, 1], [2, 0, 1]]);
  const r = cycleBridge(star, [{ a: 0, b: 1, count: 1 }], 0, 2);
  assert.equal(r.ok, true);
});

test('cycleBridge refuses a pair with an island in between', () => {
  const r = cycleBridge(ROW3, [], 0, 2);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'over-island');
});

test('cycleBridge refuses non-aligned and bad endpoints', () => {
  assert.equal(cycleBridge(DIAG, [], 0, 1).reason, 'not-aligned');
  assert.equal(cycleBridge(DIAG, [], 0, 0).reason, 'bad-endpoints');
  assert.equal(cycleBridge(DIAG, [], 0, 7).reason, 'bad-endpoints');
  assert.equal(cycleBridge(DIAG, [], -1, 1).reason, 'bad-endpoints');
  assert.equal(cycleBridge(DIAG, [], 0.5, 1).reason, 'bad-endpoints');
});

test('pairsCross: geometry', () => {
  assert.equal(pairsCross(CROSS, { a: 0, b: 1 }, { a: 2, b: 3 }), true);
  assert.equal(pairsCross(CROSS, { a: 0, b: 1 }, { a: 0, b: 1 }), false); // parallel
});

test('cycleBridge: a crossing-blind function lets the move through (proves the refusal is the crossing test)', () => {
  const blind = () => false;
  const r = cycleBridge(CROSS, [{ a: 0, b: 1, count: 1 }], 2, 3, blind);
  assert.equal(r.ok, true);
});

// ---- stroke state machine --------------------------------------------------
function run(puzzle, bridges, events, start = initialStroke) {
  let stroke = start;
  const effects = [];
  for (const ev of events) {
    const r = strokeEvent(stroke, puzzle, bridges, ev);
    stroke = r.stroke;
    effects.push(r.effect);
  }
  return { stroke, effects };
}
const down = (id, x, y) => ({ type: 'down', id, x, y });
const move = (id, x, y) => ({ type: 'move', id, x, y });
const up = (id, x, y) => ({ type: 'up', id, x, y });
const cancel = (id) => ({ type: 'cancel', id });

test('drag from an island to an eligible island requests a cycle', () => {
  const { stroke, effects } = run(CROSS, [], [down(1, 0, 2), move(1, 2, 2), move(1, 4, 2), up(1, 4.1, 2)]);
  assert.deepEqual(effects[2], { type: 'preview', from: 0, to: 1 });
  assert.deepEqual(effects[3], { type: 'cycle', a: 0, b: 1 });
  assert.equal(stroke.phase, 'idle');
});

test('drag direction does not matter (right to left gives the same pair)', () => {
  const { effects } = run(CROSS, [], [down(1, 4, 2), up(1, 0, 2)]);
  assert.deepEqual(effects[1], { type: 'cycle', a: 0, b: 1 });
});

test('lifting over empty space or the same island does nothing', () => {
  assert.deepEqual(run(CROSS, [], [down(1, 0, 2), up(1, 2, 2)]).effects[1], { type: 'none' });
  assert.deepEqual(run(CROSS, [], [down(1, 0, 2), up(1, 0, 2)]).effects[1], { type: 'none' });
});

test('lifting over an island that cannot take a bridge is reported as refused', () => {
  const r = run(ROW3, [], [down(1, 0, 0), up(1, 4, 0)]);
  assert.deepEqual(r.effects[1], { type: 'refused', reason: 'over-island', a: 0, b: 2 });
  const d = run(DIAG, [], [down(1, 0, 0), up(1, 2, 2)]);
  assert.equal(d.effects[1].reason, 'not-aligned');
});

test('a second pointer landing mid-stroke abandons it; nothing is requested on lift', () => {
  const r = run(CROSS, [], [down(1, 0, 2), down(2, 1, 1), up(1, 4, 2), up(2, 1, 1)]);
  assert.deepEqual(r.effects[1], { type: 'abandon' });
  assert.deepEqual(r.effects[2], { type: 'none' });
  assert.deepEqual(r.effects[3], { type: 'none' });
  assert.equal(r.stroke.phase, 'idle');
});

test('after an abandon the surviving pointer cannot draw until everything is lifted', () => {
  const r = run(CROSS, [], [down(1, 0, 2), down(2, 1, 1), up(2, 1, 1), move(1, 4, 2), up(1, 4, 2)]);
  assert.ok(r.effects.slice(2).every((e) => e.type === 'none'));
  // A fresh stroke afterwards works.
  const again = run(CROSS, [], [down(3, 0, 2), up(3, 4, 2)], r.stroke);
  assert.deepEqual(again.effects[1], { type: 'cycle', a: 0, b: 1 });
});

test('pointercancel abandons the stroke', () => {
  const r = run(CROSS, [], [down(1, 0, 2), move(1, 4, 2), cancel(1), up(1, 4, 2)]);
  assert.deepEqual(r.effects[2], { type: 'abandon' });
  assert.deepEqual(r.effects[3], { type: 'none' });
  assert.equal(r.stroke.phase, 'idle');
});

test('a stroke that starts on empty space does nothing', () => {
  const r = run(CROSS, [], [down(1, 2, 2), move(1, 0, 2), up(1, 4, 2)]);
  assert.ok(r.effects.every((e) => e.type === 'none'));
});

test('tapping a bridge requests a cycle; lifting elsewhere does not', () => {
  const br = [{ a: 0, b: 1, count: 1 }];
  assert.deepEqual(run(CROSS, br, [down(1, 2, 2.1), up(1, 2.1, 2)]).effects[1], { type: 'cycle', a: 0, b: 1 });
  assert.deepEqual(run(CROSS, br, [down(1, 2, 2.1), up(1, 2, 0.5)]).effects[1], { type: 'none' });
});

test('events for an unknown pointer are ignored and never throw', () => {
  const r = run(CROSS, [], [move(9, 0, 2), up(9, 0, 2), cancel(9), { type: 'bogus', id: 9 }]);
  assert.ok(r.effects.every((e) => e.type === 'none'));
  assert.deepEqual(r.stroke, initialStroke);
});

test('strokeEvent does not mutate its stroke argument', () => {
  const s0 = initialStroke;
  const frozen = JSON.stringify(s0);
  strokeEvent(s0, CROSS, [], down(1, 0, 2));
  assert.equal(JSON.stringify(s0), frozen);
});

test('a duplicate down for the same pointer id changes nothing', () => {
  const a = strokeEvent(initialStroke, CROSS, [], down(1, 0, 2));
  const b = strokeEvent(a.stroke, CROSS, [], down(1, 4, 2));
  assert.equal(b.stroke, a.stroke);
});

test('dragging off a previewed island clears the preview; lifting on empty space then reports none', () => {
  const r = run(CROSS, [], [down(1, 0, 2), move(1, 4, 2), move(1, 3, 3.4), up(1, 3, 3.4)]);
  assert.deepEqual(r.effects[1], { type: 'preview', from: 0, to: 1 });
  assert.deepEqual(r.effects[2], { type: 'preview', from: 0, to: null });
  assert.deepEqual(r.effects[3], { type: 'none' });
});

// ---- sizes and reach -------------------------------------------------------
test('islandAt reaches beyond the cell, and the nearer of two diagonal islands wins', () => {
  assert.equal(islandAt(DIAG, 0.7, 0), 0);
  assert.equal(islandAt(DIAG, 0, 0.9), -1);
  const close = P(3, 3, [[0, 0, 1], [1, 1, 1]]);
  assert.equal(islandAt(close, 0.45, 0.45), 0);
  assert.equal(islandAt(close, 0.55, 0.55), 1);
});

test('outside an island cell an existing bridge beats the wider reach', () => {
  const br = [{ a: 0, b: 1, count: 1 }];
  const down = (x, bridges) => strokeEvent(initialStroke, CROSS, bridges, { type: 'down', id: 1, x, y: 2 }).stroke.phase;
  assert.equal(down(0.65, br), 'tapping');
  assert.equal(down(0.65, []), 'drawing');
  assert.equal(down(0.4, br), 'drawing');
});

test('11x11 on a 390 px screen: cell size is above 33 CSS px', () => {
  const m = viewMetrics(11, 11, 390, 390);
  assert.ok(cellSize(m) > 33 && cellSize(m) < 44, `cell ${cellSize(m)}`);
});
