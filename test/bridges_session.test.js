import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGames } from '../src/ui/games.js';
import { createBridgesSession } from '../src/ui/bridges_session.js';
import { signature, poolFor, POOL_SIZES, POOL_LEVELS } from '../src/core/bridges/pool.js';
import { solve } from '../src/core/bridges/solver.js';
import { levelKey, readLevel, serialiseLevel } from '../src/core/save.js';
import { P } from './helpers/bridges_fixtures.js';

const pool = JSON.parse(readFileSync(new URL('../data/bridges_pool.json', import.meta.url), 'utf8'));
const EASY = { size: 5, difficulty: 'easy' };

function setup(store = new Map(), withPool = pool) {
  const deps = { get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v), pool: withPool };
  return { store, session: createBridgesSession(deps), game: createGames({ ...deps, bridgesPool: withPool }).bridges };
}
const someBridge = (puzzle) => [solve(puzzle).solution[0]];

test('a reload resumes the same pool board and bridges', () => {
  const { store, session } = setup();
  const a = session.open(EASY);
  assert.match(a.note, /Puzzle 1 of 5/);
  session.save(EASY, someBridge(a.puzzle));
  const b = setup(store).session.open(EASY);
  assert.deepEqual(b.puzzle, a.puzzle);
  assert.deepEqual(b.state, someBridge(a.puzzle));
});

test('Reset steps through the five boards in order, empty, and says when it repeats', () => {
  const { session } = setup();
  const list = poolFor(pool, EASY).map(signature);
  let entry = session.open(EASY);
  const seen = [signature(entry.puzzle)];
  for (let i = 1; i < list.length; i++) {
    session.save(EASY, someBridge(entry.puzzle));
    entry = session.fresh(EASY);
    assert.deepEqual(entry.state, []);
    assert.doesNotMatch(entry.note, /repeat/);
    seen.push(signature(entry.puzzle));
  }
  assert.deepEqual(seen, list);
  entry = session.fresh(EASY);
  assert.equal(signature(entry.puzzle), list[0]);
  assert.match(entry.note, /repeat/);
});

test('switching level and back resumes, even when storage is blocked', () => {
  const blocked = createBridgesSession({ get: () => null, set: () => {}, pool });
  const a = blocked.open(EASY);
  blocked.save(EASY, someBridge(a.puzzle));
  blocked.open({ size: 7, difficulty: 'hard' });
  assert.deepEqual(blocked.open(EASY).state, someBridge(a.puzzle));
});

test('progress saved before the pool still loads, and Reset then moves onto the pool', () => {
  const old = P(5, 5, [[0, 0, 1], [2, 0, 1]]);
  // The text the build before the pool wrote: a `recent` list, no `shown`.
  const text = JSON.stringify({ v: 2, size: 5, difficulty: 'easy', puzzle: old, bridges: [[0, 1, 1]], recent: ['5x5:0,0,1;2,0,1'] });
  const { store, session, game } = setup(new Map([[levelKey(EASY), text]]));
  const e = game.open(EASY);
  assert.deepEqual(e.puzzle, old);
  assert.deepEqual(e.state, [{ a: 0, b: 1, count: 1 }]);
  assert.equal(e.note, null);
  // The old board is not in the pool; Reset gives pool board 1, and keeps the key.
  const next = session.fresh(EASY);
  assert.equal(signature(next.puzzle), signature(poolFor(pool, EASY)[0]));
  const saved = readLevel(store.get(levelKey(EASY)), EASY);
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.shown, [signature(poolFor(pool, EASY)[0])]);
  assert.deepEqual([...store.keys()], [levelKey(EASY)]);
});

test('a board no longer in the pool is kept, unreadable text gives a board and a note', () => {
  const old = P(5, 5, [[0, 0, 1], [2, 0, 1]]);
  const store = new Map([[levelKey(EASY), serialiseLevel(EASY, { puzzle: old, bridges: [] })]]);
  assert.deepEqual(setup(store).session.open(EASY).puzzle, old);
  const bad = setup(new Map([[levelKey(EASY), '{nope']])).session.open(EASY);
  assert.ok(bad.puzzle);
  assert.match(bad.note, /could not be read/);
});

test('a level the pool lacks is disabled, never filled from another level', () => {
  const gap = { levels: { ...pool.levels, '9.hard': [] } };
  delete gap.levels['9.medium'];
  const { game } = setup(new Map(), gap);
  const level = { size: 9, difficulty: 'hard' };
  assert.equal(game.available(level), false);
  assert.equal(game.available({ size: 9, difficulty: 'medium' }), false);
  assert.equal(game.available({ size: 9, difficulty: 'easy' }), true);
  assert.equal(game.noneLabel, 'none found');
  assert.equal(game.canReset(level), false);
  assert.equal(game.open(level).puzzle, null);
  assert.match(game.open(level).note, /no puzzle/i);
  assert.equal(game.fresh(level).puzzle, null);
  // The size menu moves to the nearest level that has boards, and says so by name.
  assert.deepEqual(game.nearest(level), { size: 9, difficulty: 'easy' });
  // The page lists levels in this order, each disabled when `available` is false.
  assert.deepEqual(game.levels.map((d) => game.available({ size: 9, difficulty: d })), [true, false, false]);
});

test('every size and level the page offers has boards, and Reset works at each', () => {
  const { game } = setup();
  assert.deepEqual([...game.sizes], [...POOL_SIZES]);
  assert.deepEqual([...game.levels], ['easy', 'medium', 'hard']);
  for (const size of game.sizes) {
    for (const difficulty of game.levels) {
      assert.equal(game.available({ size, difficulty }), true, `${size} ${difficulty}`);
      assert.equal(game.canReset({ size, difficulty }), true);
    }
  }
  assert.deepEqual(POOL_LEVELS, game.levels);
});
