import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serialiseSave, deserialiseSave, saveKey, SAVE_VERSION, canonicalBridges } from '../src/core/save.js';
import { P } from './helpers/bridges_fixtures.js';

// Corners of a square: islands 0 1 / 2 3. Eligible pairs: 0-1, 0-2, 1-3, 2-3.
const SQUARE = P(3, 3, [[0, 0, 2], [2, 0, 2], [0, 2, 2], [2, 2, 2]]);
const BRIDGES = [{ a: 0, b: 1, count: 1 }, { a: 2, b: 3, count: 2 }];

test('the storage key includes the format version and the puzzle id', () => {
  assert.equal(saveKey('bridges-01'), `puzzles.bridges.v${SAVE_VERSION}.bridges-01`);
});

test('round trip: deserialise(serialise(x)) returns x', () => {
  const text = serialiseSave('p1', 4, BRIDGES);
  const back = deserialiseSave(text, 'p1', SQUARE);
  assert.equal(back.ok, true);
  assert.deepEqual(back.bridges, BRIDGES);
});

test('serialise is canonical: order and endpoint order do not matter, zero counts are dropped', () => {
  const x = serialiseSave('p1', 4, [{ a: 3, b: 2, count: 2 }, { a: 1, b: 0, count: 1 }, { a: 0, b: 2, count: 0 }]);
  const y = serialiseSave('p1', 4, BRIDGES);
  assert.equal(x, y);
  assert.deepEqual(canonicalBridges([{ a: 3, b: 2, count: 2 }]), [{ a: 2, b: 3, count: 2 }]);
});

test('an empty board round-trips', () => {
  const back = deserialiseSave(serialiseSave('p1', 4, []), 'p1', SQUARE);
  assert.deepEqual(back, { ok: true, bridges: [] });
});

const good = JSON.parse(serialiseSave('p1', 4, BRIDGES));
const variants = {
  'not JSON': ['{nope', 'not-json'],
  'empty string': ['', 'not-json'],
  'JSON null': ['null', 'not-object'],
  'JSON array': ['[]', 'not-object'],
  'wrong version': [JSON.stringify({ ...good, v: SAVE_VERSION + 1 }), 'wrong-version'],
  'missing version': [JSON.stringify({ ...good, v: undefined }), 'wrong-version'],
  'other puzzle id': [JSON.stringify({ ...good, id: 'p2' }), 'wrong-id'],
  'island count changed': [JSON.stringify({ ...good, islands: 5 }), 'island-count-changed'],
  'bridges not an array': [JSON.stringify({ ...good, bridges: 'x' }), 'bad-bridges'],
  'bridge wrong length': [JSON.stringify({ ...good, bridges: [[0, 1]] }), 'bad-bridges'],
  'bridge count 3': [JSON.stringify({ ...good, bridges: [[0, 1, 3]] }), 'bad-bridges'],
  'bridge count 0': [JSON.stringify({ ...good, bridges: [[0, 1, 0]] }), 'bad-bridges'],
  'bridge non-integer': [JSON.stringify({ ...good, bridges: [[0, 1.5, 1]] }), 'bad-bridges'],
  'bridge index out of range': [JSON.stringify({ ...good, bridges: [[0, 9, 1]] }), 'bad-bridges'],
  'bridge a >= b': [JSON.stringify({ ...good, bridges: [[1, 0, 1]] }), 'bad-bridges'],
  'duplicate pair': [JSON.stringify({ ...good, bridges: [[0, 1, 1], [0, 1, 2]] }), 'bad-bridges'],
  'diagonal pair not allowed': [JSON.stringify({ ...good, bridges: [[0, 3, 1]] }), 'bridge-not-allowed'],
};
for (const [name, [text, reason]] of Object.entries(variants)) {
  test(`corrupt save rejected without throwing: ${name}`, () => {
    const out = deserialiseSave(text, 'p1', SQUARE);
    assert.equal(out.ok, false);
    assert.equal(out.reason, reason);
  });
}

test('non-string input is rejected without throwing', () => {
  for (const v of [undefined, null, 5, {}, []]) {
    assert.deepEqual(deserialiseSave(v, 'p1', SQUARE), { ok: false, reason: 'not-text' });
  }
});

test('without a puzzle, shape is still checked but pair geometry is not', () => {
  const out = deserialiseSave(JSON.stringify({ ...good, bridges: [[0, 3, 1]] }), 'p1');
  assert.equal(out.ok, true);
});

test('serialise refuses a bad id or island count', () => {
  assert.throws(() => serialiseSave('', 4, []), TypeError);
  assert.throws(() => serialiseSave('p1', 0, []), TypeError);
});
