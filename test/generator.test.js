import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, generateFresh, signature, NODE_BUDGET } from '../src/core/bridges/generator.js';
import { reasoningTier, SIZES, DIFFICULTIES, TIERS } from '../src/core/bridges/difficulty.js';
import { solve, createModel } from '../src/core/bridges/solver.js';
import { validate } from '../src/core/format.js';
import { check } from '../src/core/bridges/rules.js';
import { bruteForce, naivePairs } from './helpers/bridges_bruteforce.js';
import { P } from './helpers/bridges_fixtures.js';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

test('same size, difficulty and seed give the same puzzle; another seed does not', () => {
  for (const size of SIZES) {
    for (const difficulty of DIFFICULTIES) {
      const a = generate({ size, difficulty, seed: 42 });
      const b = generate({ size, difficulty, seed: 42 });
      assert.deepEqual(a, b);
      assert.notEqual(signature(a.puzzle), signature(generate({ size, difficulty, seed: 43 }).puzzle));
    }
  }
});

// Guards determinism across runs and machines, not only within one process.
test('a pinned seed still gives the pinned puzzle', () => {
  assert.equal(signature(generate({ size: 5, difficulty: 'easy', seed: 1 }).puzzle), '5x5:0,0,2;0,4,2;1,2,2;3,2,3;3,4,2;4,0,2;4,3,1');
});

for (const size of SIZES) {
  for (const difficulty of DIFFICULTIES) {
    test(`${size}x${size} ${difficulty}: valid, one proven solution, right tier, no neighbouring islands`, () => {
      for (const seed of SEEDS) {
        const r = generate({ size, difficulty, seed });
        assert.equal(r.ok, true, `seed ${seed}`);
        const { puzzle } = r;
        assert.deepEqual(validate(puzzle), []);
        assert.equal(puzzle.width, size);
        const proof = solve(puzzle, { nodeBudget: NODE_BUDGET });
        assert.equal(proof.status, 'decided');
        assert.equal(proof.count, 1);
        assert.equal(check(puzzle, proof.solution).status, 'solved');
        assert.ok(TIERS[difficulty].includes(reasoningTier(puzzle)), `seed ${seed} tier ${reasoningTier(puzzle)}`);
        for (const a of puzzle.islands) {
          for (const b of puzzle.islands) {
            assert.notEqual(Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 1, 'islands in neighbouring cells');
          }
        }
      }
    });
  }
}

test('5x5 generator output agrees with the independent brute force (one solution)', () => {
  let tried = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { puzzle } = generate({ size: 5, difficulty: 'easy', seed });
    if (naivePairs(puzzle).length > 12) continue;
    tried += 1;
    assert.equal(bruteForce(puzzle).count, 1, `seed ${seed}`);
  }
  assert.ok(tried >= 3, `only ${tried} small enough to brute force`);
});

// The classes, restated here without reasoningTier or TIERS: how far do
// counting alone, then counting plus isolation, get?
function howFar(puzzle) {
  const model = createModel(puzzle);
  const dom = new Uint8Array(model.pairs.length).fill(7);
  const done = () => dom.every((m) => m === 1 || m === 2 || m === 4);
  model.local(dom);
  const counting = done();
  for (let changed = true; changed; ) {
    changed = false;
    for (let p = 0; p < dom.length; p++) {
      for (const bit of [1, 2, 4]) {
        if (!(dom[p] & bit) || dom[p] === bit) continue;
        const child = dom.slice();
        child[p] = bit;
        if (!model.connected(child)) {
          dom[p] &= ~bit;
          model.local(dom);
          changed = true;
        }
      }
    }
  }
  return { counting, isolation: done() };
}

test('easy falls to counting, medium needs isolation and no more, hard needs more than both', () => {
  const want = {
    easy: { counting: true, isolation: true },
    medium: { counting: false, isolation: true },
    hard: { counting: false, isolation: false },
  };
  for (const size of SIZES) {
    for (const difficulty of DIFFICULTIES) {
      for (const seed of SEEDS) {
        const { puzzle } = generate({ size, difficulty, seed });
        assert.deepEqual(howFar(puzzle), want[difficulty], `${size} ${difficulty} seed ${seed}`);
      }
    }
  }
});

test('the reasoning tiers separate hand-checkable boards', () => {
  // A 2 and a 2 alone: counting settles it.
  assert.equal(reasoningTier(P(3, 1, [[0, 0, 2], [2, 0, 2]])), 1);
  // Four 2s in a square: counting leaves choices, and only "two doubles would
  // split the board" (isolation) rules them out.
  assert.equal(reasoningTier(P(3, 3, [[0, 0, 2], [2, 0, 2], [0, 2, 2], [2, 2, 2]])), 2);
  // No solution at all.
  assert.equal(reasoningTier(P(3, 1, [[0, 0, 1], [2, 0, 2]])), null);
});

test('options outside the supported set throw', () => {
  assert.throws(() => generate({ size: 6, difficulty: 'easy', seed: 1 }), RangeError);
  assert.throws(() => generate({ size: 5, difficulty: 'evil', seed: 1 }), RangeError);
  assert.throws(() => generate({ size: 5, difficulty: 'easy', seed: -1 }), RangeError);
});

test('an exhausted attempt budget is reported, not hidden', () => {
  const r = generate({ size: 5, difficulty: 'hard', seed: 1 }, { maxAttempts: 1 });
  assert.deepEqual(r, { ok: false, reason: 'no-puzzle-found', attempts: 1 });
});

test('generateFresh skips a layout to avoid, even when another seed makes it', () => {
  const first = generate({ size: 5, difficulty: 'easy', seed: 10 });
  const other = generate({ size: 5, difficulty: 'easy', seed: 500 });
  // A generator where seeds 10 and 11 give the same layout.
  const make = ({ seed }) => (seed <= 11 ? first : other);
  const r = generateFresh({ size: 5, difficulty: 'easy', seed: 10 }, [signature(first.puzzle)], { make });
  assert.equal(signature(r.puzzle), signature(other.puzzle));
  const none = generateFresh({ size: 5, difficulty: 'easy', seed: 10 }, [signature(first.puzzle)], { make: () => first });
  assert.equal(none.ok, false);
});

test('signature ignores island order and the seed', () => {
  const { puzzle } = generate({ size: 7, difficulty: 'easy', seed: 3 });
  const shuffled = { ...puzzle, seed: 999, islands: [...puzzle.islands].reverse() };
  assert.equal(signature(shuffled), signature(puzzle));
});
