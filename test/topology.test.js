import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { squareTopology } from '../src/core/topology.js';
import { check } from '../src/core/pearls/rules.js';
import { solve } from '../src/core/pearls/solver.js';
import { reasoningTier } from '../src/core/pearls/difficulty.js';
import { FIXTURES } from './helpers/pearls_fixtures.js';

test('square topology: nodes and neighbours come in a fixed order', () => {
  const t = squareTopology(3, 2);
  assert.deepEqual(t.nodes(), ['0,0', '1,0', '2,0', '0,1', '1,1', '2,1']);
  assert.deepEqual(t.neighbours('1,0'), ['2,0', '1,1', '0,0']);
  assert.deepEqual(t.neighbours('nowhere'), []);
});

test('square topology: edgeBetween is symmetric and null for non-neighbours', () => {
  const t = squareTopology(3, 3);
  assert.equal(t.edgeBetween('0,0', '1,0'), t.edgeBetween('1,0', '0,0'));
  assert.notEqual(t.edgeBetween('0,0', '1,0'), t.edgeBetween('0,0', '0,1'));
  for (const [a, b] of [['0,0', '2,0'], ['0,0', '1,1'], ['0,0', '0,0'], ['0,0', 'x'], ['x', '0,0']]) {
    assert.equal(t.edgeBetween(a, b), null, `${a} ${b}`);
  }
});

test('square topology: isStraight', () => {
  const t = squareTopology(3, 3);
  assert.equal(t.isStraight('0,1', '1,1', '2,1'), true);
  assert.equal(t.isStraight('1,0', '1,1', '1,2'), true);
  assert.equal(t.isStraight('0,1', '1,1', '1,2'), false);
  assert.equal(t.isStraight('0,1', '1,1', '0,1'), false);
  assert.equal(t.isStraight('0,0', '1,1', '2,2'), false);
});

// A topology with no grid behind it: a ring of eight (corners at p7, k, q, r2)
// plus a hub that joins zz and ox, straight through.
const RING = ['p7', 'zz', 'k', 'm3', 'q', 'ox', 'r2', 'u'];
function fakeTopology() {
  const links = [...RING.map((n, i) => [n, RING[(i + 1) % 8]]), ['zz', 'hub'], ['hub', 'ox']];
  const straight = [['p7', 'zz', 'k'], ['k', 'm3', 'q'], ['q', 'ox', 'r2'], ['r2', 'u', 'p7'], ['zz', 'hub', 'ox']];
  const nodes = [...RING, 'hub'];
  const adjacent = new Map(nodes.map((n) => [n, links.filter((l) => l.includes(n)).map((l) => (l[0] === n ? l[1] : l[0]))]));
  const edgeBetween = (a, b) => (adjacent.get(a)?.includes(b) ? [a, b].sort().join('~') : null);
  return {
    nodes: () => nodes,
    neighbours: (n) => adjacent.get(n) || [],
    edgeBetween,
    isStraight: (a, n, b) => straight.some(([p, m, q]) => m === n && ((p === a && q === b) || (p === b && q === a))),
  };
}
const fakePuzzle = (pearls) => ({
  version: 1,
  genre: 'pearls',
  topology: { kind: 'fake' },
  pearls: pearls.map(([node, colour]) => ({ node, colour })),
  seed: 1,
  generator_version: 'fixture-1',
});
const segmentsOf = (...nodes) => nodes.slice(1).map((b, i) => ({ a: nodes[i], b }));

test('rules and solver work on a topology with opaque ids and no coordinates', () => {
  const topology = fakeTopology();
  const black = fakePuzzle([['p7', 'black']]);
  const ring = segmentsOf(...RING, 'p7');
  assert.equal(check(black, ring, undefined, topology).status, 'solved');
  assert.equal(check(black, segmentsOf('p7', 'zz', 'hub'), undefined, topology).status, 'invalid');
  const r = solve(black, { topology });
  assert.equal(r.status, 'decided');
  assert.equal(r.count, 1);
  assert.equal(check(black, r.solution, undefined, topology).status, 'solved');
  assert.equal(reasoningTier(black, topology), 1);
  // Straight through the hub: the line can go either way round from there.
  assert.equal(solve(fakePuzzle([['hub', 'white']]), { topology }).count, 'many');
});

// The square fixtures again with every node renamed: nothing may read the ids.
function renamed(spec) {
  const inner = squareTopology(spec.w, spec.h);
  const out = new Map(inner.nodes().map((n, i) => [n, `id${i * 7919}`]));
  const back = new Map([...out].map(([a, b]) => [b, a]));
  const to = (n) => out.get(n) ?? n;
  const from = (n) => back.get(n) ?? `unknown ${n}`;
  return {
    to,
    topology: {
      nodes: () => inner.nodes().map(to),
      neighbours: (n) => inner.neighbours(from(n)).map(to),
      edgeBetween: (a, b) => inner.edgeBetween(from(a), from(b)),
      isStraight: (a, n, b) => inner.isStraight(from(a), from(n), from(b)),
    },
  };
}

test('every pearls fixture gives the same verdict and count with renamed nodes', () => {
  for (const f of FIXTURES) {
    const { to, topology } = renamed(f.puzzle.topology);
    const puzzle = { ...f.puzzle, pearls: f.puzzle.pearls.map((p) => ({ ...p, node: to(p.node) })) };
    const state = f.state.map(({ a, b }) => ({ a: to(a), b: to(b) }));
    const verdict = (r) => [r.status, ...r.violations.map((v) => `${v.rule} ${v.kind}`).sort()];
    assert.deepEqual(verdict(check(puzzle, state, undefined, topology)), verdict(check(f.puzzle, f.state)), f.name);
    assert.equal(check(f.puzzle, f.state).status, f.status, f.name);
    assert.equal(solve(puzzle, { topology }).count, solve(f.puzzle).count, f.name);
  }
});

// Issue #1: rules and solvers must not import anything that exposes coordinates.
const ALLOWED = {
  'pearls/rules.js': ['./format.js', '../topology.js'],
  'pearls/solver.js': ['./format.js', '../topology.js'],
  'pearls/difficulty.js': ['./solver.js', '../topology.js'],
  'pearls/format.js': ['../format_common.js', '../topology.js'],
  'format_common.js': [],
};

test('pearls core imports nothing that exposes coordinates', () => {
  for (const [file, allowed] of Object.entries(ALLOWED)) {
    const source = readFileSync(new URL(`../src/core/${file}`, import.meta.url), 'utf8');
    const found = [...source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    assert.deepEqual(found.filter((s) => !allowed.includes(s)), [], file);
    if (allowed.length > 0) assert.ok(found.length > 0, `${file}: no import was read`);
  }
  assert.deepEqual(Object.keys(squareTopology(2, 2)).sort(), ['edgeBetween', 'isStraight', 'neighbours', 'nodes']);
});
