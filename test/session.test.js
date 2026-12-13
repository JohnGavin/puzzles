import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/ui/session.js';
import { signature, generate } from '../src/core/bridges/generator.js';
import { levelKey } from '../src/core/save.js';
import { solve } from '../src/core/bridges/solver.js';

const EASY = { size: 5, difficulty: 'easy' };
const HARD = { size: 7, difficulty: 'hard' };

function setup(store = new Map(), { seeds = null, make } = {}) {
  let next = 100;
  const session = createSession({
    get: (k) => store.get(k) ?? null,
    set: (k, v) => store.set(k, v),
    newSeed: seeds ?? (() => (next += 1000)),
    ...(make ? { make } : {}),
  });
  return { store, session };
}

const someBridge = (puzzle) => [solve(puzzle).solution[0]];

test('a page reload resumes the same puzzle and bridges', () => {
  const { store, session } = setup();
  const a = session.open(EASY);
  session.saveBridges(EASY, someBridge(a.puzzle));
  const b = setup(store).session.open(EASY);
  assert.deepEqual(b.puzzle, a.puzzle);
  assert.deepEqual(b.bridges, someBridge(a.puzzle));
});

test('switching level and back resumes, even when storage is blocked', () => {
  const session = createSession({ get: () => null, set: () => {}, newSeed: () => 5 });
  const a = session.open(EASY);
  session.saveBridges(EASY, someBridge(a.puzzle));
  session.open(HARD);
  const back = session.open(EASY);
  assert.deepEqual(back.puzzle, a.puzzle);
  assert.deepEqual(back.bridges, someBridge(a.puzzle));
});

test('reset gives a different puzzle with an empty board, even if the seed repeats', () => {
  for (const level of [EASY, { size: 5, difficulty: 'hard' }, HARD]) {
    const { session } = setup(new Map(), { seeds: () => 7 });
    const seen = new Set();
    let entry = session.open(level);
    seen.add(signature(entry.puzzle));
    for (let i = 0; i < 6; i++) {
      session.saveBridges(level, someBridge(entry.puzzle));
      entry = session.fresh(level);
      assert.deepEqual(entry.bridges, []);
      assert.ok(!seen.has(signature(entry.puzzle)), `reset ${i} repeated a layout`);
      seen.add(signature(entry.puzzle));
    }
  }
});

test('when no unseen layout is left, reset still avoids the one on screen', () => {
  const x = generate({ size: 5, difficulty: 'easy', seed: 1 });
  const y = generate({ size: 5, difficulty: 'easy', seed: 2 });
  let n = 0;
  const make = (level, avoid) => [x, y].find((r) => !avoid.includes(signature(r.puzzle))) ?? { ok: false, n: n++ };
  const { session } = setup(new Map(), { make });
  assert.equal(signature(session.open(EASY).puzzle), signature(x.puzzle));
  assert.equal(signature(session.fresh(EASY).puzzle), signature(y.puzzle));
  assert.equal(signature(session.fresh(EASY).puzzle), signature(x.puzzle));
});

test('corrupt and version 1 saved data do not throw; a new puzzle and a note result', () => {
  for (const text of ['{nope', 'null', '[]', '{"v":1}', '{"v":2,"size":5,"difficulty":"easy","puzzle":{}}']) {
    const { session } = setup(new Map([[levelKey(EASY), text]]));
    const r = session.open(EASY);
    assert.ok(r.puzzle, text);
    assert.match(r.note, /could not be read/);
    assert.doesNotThrow(() => session.saveBridges(EASY, []));
  }
});

test('a generator failure is reported, not thrown', () => {
  const { session } = setup(new Map(), { make: () => ({ ok: false }) });
  const r = session.open(EASY);
  assert.equal(r.puzzle, null);
  assert.match(r.note, /No puzzle/);
});
