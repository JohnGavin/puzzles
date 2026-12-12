import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, push, undo, redo, canUndo, canRedo } from '../src/core/history.js';

test('a new history has nothing to undo or redo', () => {
  const h = createHistory([]);
  assert.equal(canUndo(h), false);
  assert.equal(canRedo(h), false);
  assert.deepEqual(h.present, []);
});

test('push then undo returns the earlier state; redo returns the later one', () => {
  let h = createHistory('A');
  h = push(h, 'B');
  h = push(h, 'C');
  assert.equal(h.present, 'C');
  h = undo(h);
  assert.equal(h.present, 'B');
  h = undo(h);
  assert.equal(h.present, 'A');
  assert.equal(canUndo(h), false);
  h = redo(h);
  assert.equal(h.present, 'B');
  h = redo(h);
  assert.equal(h.present, 'C');
  assert.equal(canRedo(h), false);
});

test('a new push after undo clears the redo list', () => {
  let h = createHistory('A');
  h = push(h, 'B');
  h = undo(h);
  assert.equal(canRedo(h), true);
  h = push(h, 'X');
  assert.equal(canRedo(h), false);
  assert.equal(h.present, 'X');
  h = undo(h);
  assert.equal(h.present, 'A');
});

test('pushing an equal state is a no-op (no extra undo step)', () => {
  let h = createHistory([{ a: 0, b: 1, count: 1 }]);
  const same = push(h, [{ a: 0, b: 1, count: 1 }]);
  assert.equal(same, h);
  assert.equal(canUndo(same), false);
});

test('undo at the start and redo at the end change nothing and do not throw', () => {
  const h = createHistory('A');
  assert.equal(undo(h), h);
  assert.equal(redo(h), h);
});

test('functions never mutate their argument', () => {
  const h0 = createHistory('A');
  const frozen = JSON.stringify(h0);
  const h1 = push(h0, 'B');
  undo(h1);
  redo(h1);
  assert.equal(JSON.stringify(h0), frozen);
  assert.equal(h1.past.length, 1);
});

test('the undo list is capped at the limit, dropping the oldest', () => {
  let h = createHistory(0, { limit: 3 });
  for (let i = 1; i <= 6; i++) h = push(h, i);
  assert.equal(h.past.length, 3);
  assert.deepEqual(h.past, [3, 4, 5]);
  h = undo(undo(undo(h)));
  assert.equal(h.present, 3);
  assert.equal(canUndo(h), false);
});

test('a bad limit is refused', () => {
  assert.throws(() => createHistory(0, { limit: 0 }), RangeError);
  assert.throws(() => createHistory(0, { limit: 1.5 }), RangeError);
});

test('a custom equality function is used', () => {
  let h = createHistory({ v: 1 });
  h = push(h, { v: 2 }, () => true);
  assert.equal(canUndo(h), false);
});
