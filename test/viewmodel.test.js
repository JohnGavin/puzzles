import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildView, statusText, refusalText } from '../src/ui/viewmodel.js';
import { check } from '../src/core/bridges/rules.js';
import { P } from './helpers/bridges_fixtures.js';

const PAIR2 = P(3, 1, [[0, 0, 2], [2, 0, 2]]);

test('solved state: view.solved and the status line say so', () => {
  const st = [{ a: 0, b: 1, count: 2 }];
  const res = check(PAIR2, st);
  const v = buildView(PAIR2, st, res);
  assert.equal(v.solved, true);
  assert.equal(v.bridges.length, 1);
  assert.equal(v.bridges[0].count, 2);
  assert.match(statusText(res), /^Solved/);
});

test('an over-count island and its bridge are highlighted; an under-count island is not', () => {
  const st = [{ a: 0, b: 1, count: 2 }];
  const puzzle = P(3, 1, [[0, 0, 1], [2, 0, 3]]);
  const res = check(puzzle, st);
  const v = buildView(puzzle, st, res);
  assert.equal(res.status, 'invalid');
  assert.equal(v.islands[0].state, 'bad'); // over its 1
  assert.equal(v.islands[1].state, 'ok'); // under its 3: only short, not wrong
  assert.match(statusText(res), /^Something is wrong/);
});

test('crossing bridges are marked bad', () => {
  const puzzle = P(5, 5, [[0, 2, 1], [4, 2, 1], [2, 0, 1], [2, 4, 1]]);
  const st = [{ a: 0, b: 1, count: 1 }, { a: 2, b: 3, count: 1 }];
  const v = buildView(puzzle, st, check(puzzle, st));
  assert.ok(v.bridges.every((b) => b.bad));
});

test('unsolved board: nothing highlighted, status counts islands that still need bridges', () => {
  const res = check(PAIR2, []);
  const v = buildView(PAIR2, [], res);
  assert.equal(v.solved, false);
  assert.ok(v.islands.every((i) => i.state === 'ok'));
  assert.match(statusText(res), /2 islands still need bridges/);
  assert.match(statusText(res, { checked: true }), /^No rule is broken so far/);
});

test('preview and flash are mapped to island positions; refusal text has a fallback', () => {
  const v = buildView(PAIR2, [], check(PAIR2, []), { preview: { from: 0, to: 1 }, flash: [{ a: 0, b: 1 }] });
  assert.deepEqual(v.preview, { from: { x: 0, y: 0 }, to: { x: 2, y: 0 } });
  assert.equal(v.flash.length, 1);
  assert.match(refusalText('crossing'), /cross/);
  assert.match(refusalText('???'), /not allowed/);
});

test('number tone carries solved, wrong and refused with circles off', () => {
  const solved = [{ a: 0, b: 1, count: 2 }];
  const ok = buildView(PAIR2, solved, check(PAIR2, solved));
  assert.equal(ok.showCircles, false);
  assert.equal(ok.showGrid, false);
  assert.deepEqual(ok.islands.map((i) => i.tone), ['good', 'good']);

  const puzzle = P(3, 1, [[0, 0, 1], [2, 0, 3]]);
  const bad = buildView(puzzle, solved, check(puzzle, solved));
  assert.deepEqual(bad.islands.map((i) => i.tone), ['bad', 'text']);

  const flash = [{ a: 0, b: 1 }];
  const refused = buildView(PAIR2, [], check(PAIR2, []), { flash, showGrid: true, showCircles: true });
  assert.deepEqual(refused.islands.map((i) => i.tone), ['bad', 'bad']);
  assert.equal(refused.showGrid, true);
  assert.equal(refused.showCircles, true);
});
