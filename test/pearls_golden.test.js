// What the solver and the grader answer, pinned board by board, node counts
// included. `generate_pearls --check` only covers the boards the generator keeps
// and is not run in CI; this covers many, none and deep searches too.
//
// The values were recorded from the solver as it was before its inner loops were
// rewritten for speed (commit ecbffb5). Each row is
//   [w, h, "x,y,colour ...", count, nodes, depth, tier]
// A change here means the solver's behaviour changed. Re-record only on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solve } from '../src/core/pearls/solver.js';
import { reasoningTier } from '../src/core/pearls/difficulty.js';
import { puzzleOf } from './helpers/pearls_fixtures.js';

const ROWS = JSON.parse(readFileSync(new URL('./helpers/pearls_golden.json', import.meta.url), 'utf8'));

test('solve() and reasoningTier() give the recorded count, nodes, depth and tier', () => {
  const counts = new Set();
  const tiers = new Set();
  for (const [w, h, pearls, count, nodes, depth, tier] of ROWS) {
    const puzzle = puzzleOf(w, h, pearls.split(' ').map((p) => p.split(',')).map(([x, y, c]) => [Number(x), Number(y), c]));
    const r = solve(puzzle);
    assert.deepEqual(
      { count: r.count, nodes: r.nodes, depth: r.depth, tier: reasoningTier(puzzle) },
      { count, nodes, depth, tier },
      `${w}x${h} ${pearls}`,
    );
    counts.add(count);
    tiers.add(tier);
  }
  // An emptied or thinned file must not pass.
  assert.equal(ROWS.length, 360);
  assert.deepEqual([...counts].sort(), [0, 1, 'many']);
  assert.equal(tiers.size, 5);
});
