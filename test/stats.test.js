import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GAP_MS,
  CLOSED,
  reduce,
  record,
  enter,
  attemptKey,
  compactId,
  hashText,
  parseCurrent,
  serialiseCurrent,
  parseResults,
  serialiseResults,
  summarise,
  solveText,
  formatTime,
  mergeResults,
  mergeCurrent,
  resultsSection,
} from '../src/core/stats.js';
import { createGames, GAME_IDS } from '../src/ui/games.js';

const ID = { game: 'pearls', size: 5, level: 'easy', board: 'b1' };
const T0 = 1_000_000;
const SEC = 1000;

// Runs events [[type, secondsFromStart], ...] on a fresh attempt.
function run(events, id = ID) {
  let a = reduce(null, { type: 'show', id }, T0);
  for (const [type, s] of events) a = reduce(a, { type }, T0 + s * SEC);
  return a;
}

test('moves and buttons are counted apart; a solve makes one record with both', () => {
  const a = run([['move', 1], ['move', 2], ['button', 3], ['button', 4], ['button', 5], ['move', 6], ['solved', 7]]);
  assert.deepEqual(record(a), { ...ID, ms: 7000, moves: 3, buttons: 3, solvedAt: T0 + 7000 });
});

test('no record until the board is solved', () => {
  assert.equal(record(run([['move', 1]])), null);
  assert.equal(record(null), null);
});

test('a board solved by its first move still makes a record (one move)', () => {
  const r = record(run([['move', 2], ['solved', 2]]));
  assert.equal(r.moves, 1);
  assert.equal(r.ms, 2000);
});

test('time while the page is hidden is not counted', () => {
  const a = run([['move', 10], ['hide', 20], ['visible', 620], ['move', 625], ['solved', 630]]);
  // 0 to 20 s visible, then 620 to 630 s visible: 30 s.
  assert.equal(record(a).ms, 30_000);
});

test('a gap of more than five minutes between actions counts as five minutes', () => {
  const a = run([['move', 10], ['move', 10 + 3600], ['solved', 10 + 3601]]);
  assert.equal(record(a).ms, 10_000 + GAP_MS + 1000);
  // Exactly at the limit is counted in full.
  const b = run([['move', GAP_MS / SEC], ['solved', GAP_MS / SEC]]);
  assert.equal(record(b).ms, GAP_MS);
});

test('a page shown while hidden does not run until it is visible', () => {
  let a = reduce(null, { type: 'show', id: ID, visible: false }, T0);
  a = reduce(a, { type: 'visible' }, T0 + 100 * SEC);
  a = reduce(a, { type: 'solved' }, T0 + 105 * SEC);
  assert.equal(record(a).ms, 5000);
});

test('leaving a level pauses the clock and coming back resumes it', () => {
  let a = run([['move', 10], ['leave', 12]]);
  assert.equal(a.running, false);
  // Away for a day, and the page was reloaded meanwhile (the stored attempt is read back).
  const stored = parseCurrent(serialiseCurrent({ [attemptKey(ID)]: a }));
  const back = enter(stored, ID, { fresh: false, untouched: false }, T0 + 86_400_000);
  a = back.attempt;
  assert.equal(a.ms, 12_000);
  assert.equal(a.moves, 1);
  const solved = reduce(a, { type: 'solved' }, T0 + 86_400_000 + 3000);
  assert.equal(record(solved).ms, 15_000);
  assert.equal(record(solved).moves, 1);
});

test('a board first seen with moves on it, or already solved, makes no record', () => {
  const part = enter({}, ID, { fresh: false, untouched: false }, T0);
  assert.equal(part.attempt, null);
  assert.equal(part.attempts[attemptKey(ID)], CLOSED);
  // Later events find no attempt, so nothing can become a record.
  assert.equal(record(reduce(part.attempt, { type: 'solved' }, T0 + 5)), null);
});

test('a board shown fresh, or saved empty, starts an attempt', () => {
  assert.equal(enter({}, ID, { fresh: true, untouched: true }, T0).attempt.status, 'open');
  assert.equal(enter({}, ID, { fresh: false, untouched: true }, T0).attempt.status, 'open');
});

test('Reset starts a new attempt, even on a board that was solved or left part done', () => {
  const key = attemptKey(ID);
  const solved = run([['move', 3], ['solved', 4]]);
  assert.ok(record(solved));
  const closed = { [key]: CLOSED };
  assert.equal(enter(closed, ID, { fresh: false, untouched: true }, T0).attempt, null);
  const again = enter(closed, ID, { fresh: true, untouched: true }, T0 + 1000);
  assert.equal(again.attempt.status, 'open');
  assert.equal(again.attempt.ms, 0);
  assert.equal(again.attempt.moves, 0);
  // A half-finished attempt on a board that comes round again is replaced, not resumed.
  const half = { [key]: run([['move', 30], ['leave', 31]]) };
  const reset = enter(half, ID, { fresh: true, untouched: true }, T0 + 1000);
  assert.equal(reset.attempt.ms, 0);
  assert.equal(reset.attempt.moves, 0);
});

test('Clear then Undo on a solved board makes no record and starts no attempt', () => {
  // Solve: the page stores CLOSED for the board.
  const solved = run([['move', 3], ['solved', 4]]);
  assert.ok(record(solved));
  const key = attemptKey(ID);
  let attempts = { [key]: CLOSED };
  // Clear and Undo only move the board; with no open attempt every event is a no-op.
  let a = null;
  for (const type of ['button', 'move', 'button', 'solved']) a = reduce(a, { type }, T0 + 9000);
  assert.equal(record(a), null);
  // Coming back later with the board cleared (state empty) still starts nothing.
  const back = enter(attempts, ID, { fresh: false, untouched: true }, T0 + 10_000);
  assert.equal(back.attempt, null);
  attempts = back.attempts;
  assert.equal(attempts[key], CLOSED);
});

test('events after a solve change nothing', () => {
  const a = run([['move', 1], ['solved', 2]]);
  assert.equal(reduce(a, { type: 'move' }, T0 + 99_000), a);
  assert.equal(reduce(a, { type: 'button' }, T0 + 99_000), a);
  assert.equal(record(a).moves, 1);
});

test('the reducer does not change the attempt it is given', () => {
  const a = run([['move', 1]]);
  const copy = JSON.stringify(a);
  reduce(a, { type: 'move' }, T0 + 5000);
  reduce(a, { type: 'solved' }, T0 + 5000);
  assert.equal(JSON.stringify(a), copy);
});

// ---- stored texts ----------------------------------------------------------
test('current attempts survive a round trip, paused; closed boards are kept; junk is dropped', () => {
  const open = run([['move', 1]]);
  const text = serialiseCurrent({ a: open, b: CLOSED });
  const back = parseCurrent(text);
  assert.deepEqual(back.a, { ...open, running: false });
  assert.deepEqual(back.b, CLOSED);
  assert.deepEqual(parseCurrent('{nope'), {});
  assert.deepEqual(parseCurrent(null), {});
  assert.deepEqual(parseCurrent('[1,2]'), {});
  assert.deepEqual(parseCurrent(JSON.stringify({ x: { status: 'open', ms: 'soon' }, y: 3 })), {});
});

test('results round-trip and unreadable entries are dropped', () => {
  const rec = record(run([['move', 1], ['solved', 2]]));
  assert.deepEqual(parseResults(serialiseResults([rec])), [rec]);
  assert.deepEqual(parseResults(JSON.stringify([rec, { game: 'x' }, null, 7])), [rec]);
  assert.deepEqual(parseResults('{nope'), []);
  assert.deepEqual(parseResults(null), []);
});

// ---- what the player sees --------------------------------------------------
const rec = (board, ms, moves, solvedAt, extra = {}) => ({ ...ID, board, ms, moves, buttons: 0, solvedAt, ...extra });

test('formatTime: tenths under a minute, then m:ss, then h:mm:ss', () => {
  assert.equal(formatTime(4200), '4.2 s');
  assert.equal(formatTime(83_000), '1:23');
  assert.equal(formatTime(3_725_000), '1:02:05');
});

test('formatTime: the form is chosen after rounding, so no "60.0 s"', () => {
  assert.equal(formatTime(59_949), '59.9 s');
  assert.equal(formatTime(59_950), '1:00');
  assert.equal(formatTime(60_000), '1:00');
});

test('two tabs: results are merged without losing or repeating a record', () => {
  const a = rec('b1', 1000, 5, 100);
  const b = rec('b2', 2000, 6, 200);
  const c = rec('b3', 3000, 7, 300);
  // Tab 1 knows a and c; the store (tab 2) holds a and b.
  const merged = mergeResults([a, c], [a, b]);
  assert.deepEqual(merged, [a, b, c]);
  assert.deepEqual(mergeResults(merged, merged), merged);
  assert.deepEqual(mergeResults([], []), []);
});

test('two tabs: a stale current map keeps the other entries and replaces only ours', () => {
  const stored = { k1: CLOSED, k2: { status: 'open', n: 1 } };
  const out = mergeCurrent(stored, 'k2', CLOSED);
  assert.deepEqual(out, { k1: CLOSED, k2: CLOSED });
  assert.deepEqual(mergeCurrent(stored, 'k3', CLOSED).k1, CLOSED);
  assert.deepEqual(stored.k2, { status: 'open', n: 1 });
});

test('solveText says whether a solve is a best', () => {
  const first = rec('b1', 83_000, 14, 1);
  assert.equal(solveText(first, []), 'Time 1:23, 14 moves. First solve of this board.');
  assert.match(solveText(rec('b1', 70_000, 20, 2), [first]), /New best time for this board\./);
  assert.match(solveText(rec('b1', 90_000, 9, 2), [first]), /Fewest moves yet for this board\./);
  assert.match(solveText(rec('b1', 90_000, 20, 2), [first]), /Your best time here is 1:23\./);
  // Another board's record is not this board's best.
  assert.match(solveText(rec('b2', 90_000, 20, 2), [first]), /First solve of this board\./);
  assert.match(solveText(rec('b2', 1000, 1, 2), []), /1 move\./);
});

test('summarise gives one row per board, in the order first solved, for this level only', () => {
  const results = [
    rec('b2', 50_000, 9, 10),
    rec('b1', 90_000, 12, 20),
    rec('b1', 60_000, 11, 30),
    rec('b1', 70_000, 10, 40),
    rec('b3', 5000, 1, 50, { size: 7 }),
    rec('b4', 5000, 1, 60, { game: 'lamps' }),
  ];
  assert.deepEqual(summarise(results, { game: 'pearls', size: 5, level: 'easy' }), [
    { n: 1, first: 50_000, best: 50_000, solves: 1 },
    { n: 2, first: 90_000, best: 60_000, solves: 3 },
  ]);
  assert.deepEqual(summarise([], { game: 'pearls', size: 5, level: 'easy' }), []);
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((b, i) => rec(b, 1000, 1, i));
  assert.equal(summarise(many, { game: 'pearls', size: 5, level: 'easy' }).length, 5);
});

test('the results section lists rows, or says none are solved', () => {
  const where = { game: 'pearls', size: 5, level: 'easy' };
  assert.equal(resultsSection([], where).text, 'No boards solved here yet.');
  const s = resultsSection([rec('b1', 83_000, 5, 1), rec('b1', 70_000, 5, 2)], where);
  assert.deepEqual(s.items, ['Board 1: first solve 1:23, best 1:10, solved 2 times.']);
});

// ---- board identity --------------------------------------------------------
test('compactId keeps a short signature and hashes a long one, stably', () => {
  assert.equal(compactId('5x5:abc'), '5x5:abc');
  const long = 'x'.repeat(200);
  assert.match(compactId(long), /^h[0-9a-z]+$/);
  assert.equal(compactId(long), compactId(long));
  assert.notEqual(hashText('a'), hashText('b'));
});

test('boardId is stable and tells apart every board in every pool', () => {
  const read = (n) => JSON.parse(readFileSync(new URL(`../data/${n}_pool.json`, import.meta.url), 'utf8'));
  const pools = { pool: read('pearls'), shapesPool: read('shapes'), bridgesPool: read('bridges'), fencesPool: read('fences'), lampsPool: read('lamps') };
  const games = createGames({ get: () => null, set: () => {}, ...pools });
  const files = { pearls: pools.pool, shapes: pools.shapesPool, bridges: pools.bridgesPool, fences: pools.fencesPool, lamps: pools.lampsPool };
  let boards = 0;
  for (const id of GAME_IDS) {
    assert.equal(typeof games[id].boardId, 'function', `${id} has boardId`);
    for (const [levelKey, list] of Object.entries(files[id].levels)) {
      const ids = list.map((p) => games[id].boardId(p));
      assert.equal(new Set(ids).size, list.length, `${id} ${levelKey}: ids differ`);
      assert.deepEqual(ids, list.map((p) => games[id].boardId(structuredClone(p))), `${id} ${levelKey}: stable`);
      boards += list.length;
    }
  }
  assert.ok(boards >= 300, `checked ${boards} boards`);
});
