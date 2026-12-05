import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inBounds, neighbours, toIndex, fromIndex } from '../src/core/grid.js';

test('inBounds accepts corners and rejects just outside', () => {
  assert.equal(inBounds(7, 5, 0, 0), true);
  assert.equal(inBounds(7, 5, 6, 4), true);
  assert.equal(inBounds(7, 5, -1, 0), false);
  assert.equal(inBounds(7, 5, 0, -1), false);
  assert.equal(inBounds(7, 5, 7, 0), false);
  assert.equal(inBounds(7, 5, 0, 5), false);
});

test('inBounds rejects non-integer coordinates', () => {
  assert.equal(inBounds(7, 7, 1.5, 2), false);
  assert.equal(inBounds(7, 7, NaN, 2), false);
});

test('neighbours of an interior cell are the four orthogonal cells in up, right, down, left order', () => {
  assert.deepEqual(neighbours(7, 7, 3, 3), [
    { x: 3, y: 2 },
    { x: 4, y: 3 },
    { x: 3, y: 4 },
    { x: 2, y: 3 },
  ]);
});

test('neighbours of a corner are only the two in-bounds cells', () => {
  assert.deepEqual(neighbours(7, 7, 0, 0), [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ]);
  assert.deepEqual(neighbours(7, 7, 6, 6), [
    { x: 6, y: 5 },
    { x: 5, y: 6 },
  ]);
});

test('neighbours of an edge cell are three cells', () => {
  assert.equal(neighbours(7, 7, 3, 0).length, 3);
  assert.equal(neighbours(7, 7, 0, 3).length, 3);
});

test('neighbours is symmetric: a is a neighbour of b iff b is a neighbour of a', () => {
  const w = 4;
  const h = 3;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (const n of neighbours(w, h, x, y)) {
        const back = neighbours(w, h, n.x, n.y);
        assert.ok(back.some((b) => b.x === x && b.y === y));
      }
    }
  }
});

test('toIndex and fromIndex round-trip over a non-square grid', () => {
  const w = 5;
  const h = 3;
  for (let i = 0; i < w * h; i++) {
    const { x, y } = fromIndex(w, i);
    assert.equal(toIndex(w, x, y), i);
  }
  assert.equal(toIndex(5, 4, 2), 14);
});
