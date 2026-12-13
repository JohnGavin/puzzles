import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bridgeSegments,
  NUMBER_EM,
  RING_OUTER,
  RING_INNER,
  CLEAR_PLAIN,
  CLEAR_RING,
  BRIDGE_OFFSET,
} from '../src/core/view.js';

const at = (x, y) => ({ x, y });
const near = (got, want) => assert.ok(Math.abs(got - want) < 1e-9, `${got} != ${want}`);
// Nominal system-ui digit: cap height 0.72 em, width 0.62 em, drawn 0.04 cell low.
const halfH = (NUMBER_EM * 0.72) / 2;
const halfW = (NUMBER_EM * 0.62) / 2;

test('a bridge stops short of both numbers', () => {
  const [s, ...rest] = bridgeSegments(at(0, 0), at(2, 0), [at(0, 0), at(2, 0)], CLEAR_PLAIN);
  assert.equal(rest.length, 0);
  near(s.from.x, CLEAR_PLAIN);
  near(s.to.x, 2 - CLEAR_PLAIN);
});

test('a refused line over an island is split round its number', () => {
  const parts = bridgeSegments(at(0, 0), at(0, 4), [at(0, 0), at(0, 2), at(0, 4), at(1, 1)], 0.4);
  assert.equal(parts.length, 2);
  near(parts[0].to.y, 1.6);
  near(parts[1].from.y, 2.4);
});

test('a diagonal refused line and a zero length line do not break', () => {
  assert.equal(bridgeSegments(at(0, 0), at(2, 2), [], 0.4).length, 1);
  assert.deepEqual(bridgeSegments(at(1, 1), at(1, 1), [], 0.4), []);
});

test('the number clears the bridge ends and fits inside the optional circle', () => {
  assert.ok(halfH + 0.04 < CLEAR_PLAIN, 'digit reaches into a vertical bridge');
  assert.ok(halfW < CLEAR_PLAIN, 'digit reaches into a horizontal bridge');
  assert.ok(Math.hypot(halfW, halfH) < RING_INNER, 'digit overlaps the ring');
  assert.ok(CLEAR_RING >= RING_OUTER);
  assert.ok(BRIDGE_OFFSET < CLEAR_PLAIN && RING_OUTER < 0.5);
});
