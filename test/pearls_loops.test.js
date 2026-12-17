// The generator's short cuts, held to the slow and obvious way of doing the same
// thing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check } from '../src/core/pearls/rules.js';
import { reasoningTier } from '../src/core/pearls/difficulty.js';
import { squareTopology } from '../src/core/topology.js';
import { mulberry32 } from '../src/core/rng.js';
import { outline, treeCells, truePearls } from '../tools/pearls_loops.mjs';
import { randomPearlsInstance } from '../tools/random_instance.mjs';

test('truePearls gives the pearls that check() accepts one at a time', () => {
  const seen = new Set();
  let loops = 0;
  for (const size of [3, 4, 5, 7, 9]) {
    const topology = squareTopology(size, size);
    const puzzle = { version: 1, genre: 'pearls', topology: { kind: 'square', w: size, h: size }, seed: 1, generator_version: 'test' };
    for (let seed = 1; seed <= 40; seed++) {
      const rng = mulberry32(seed * 100 + size);
      const cells = treeCells(size, rng);
      // Also with a cell or two toggled, which gives shapes a tree never has.
      for (let step = 0; step < 4; step++) {
        const loop = cells.size > 0 ? outline(cells, size) : null;
        if (loop) {
          const slow = [];
          for (const node of topology.nodes()) {
            for (const colour of ['white', 'black']) {
              const pearl = { node, colour };
              if (check({ ...puzzle, pearls: [pearl] }, loop).status === 'solved') slow.push(pearl);
            }
          }
          assert.deepEqual(truePearls(loop, topology), slow, `size ${size} seed ${seed} step ${step}`);
          for (const p of slow) seen.add(p.colour);
          loops += 1;
        }
        const cell = Math.floor(rng() * (size - 1) * (size - 1));
        if (!cells.delete(cell)) cells.add(cell);
      }
    }
  }
  assert.ok(loops > 200, `only ${loops} loops compared`);
  assert.deepEqual([...seen].sort(), ['black', 'white']);
});

test('reasoningTier with a limit answers "within the limit?" as the full grading does', () => {
  const stopped = new Set();
  for (let seed = 1; seed <= 600; seed++) {
    const puzzle = randomPearlsInstance(seed);
    const full = reasoningTier(puzzle);
    for (const limit of [1, 2, 3]) {
      const limited = reasoningTier(puzzle, undefined, limit);
      const within = (t) => t !== null && t <= limit;
      assert.equal(within(limited), within(full), `seed ${seed} limit ${limit}`);
      if (within(full)) assert.equal(limited, full, `seed ${seed} limit ${limit}`);
      else if (limited !== full) stopped.add(limit);
    }
  }
  assert.ok(stopped.has(1) && stopped.has(2), 'no board was stopped early');
});
