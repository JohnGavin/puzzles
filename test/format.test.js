import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, parse, serialise, FORMAT_VERSION } from '../src/core/format.js';

const valid = () => ({
  version: 1,
  genre: 'bridges',
  width: 5,
  height: 4,
  islands: [
    { x: 0, y: 0, n: 3 },
    { x: 4, y: 0, n: 2 },
    { x: 0, y: 3, n: 8 },
  ],
  seed: 42,
  generator_version: 'fixture-1',
});

const codes = (puzzle) => validate(puzzle).map((p) => p.code);

test('format version is 1', () => {
  assert.equal(FORMAT_VERSION, 1);
});

test('a valid puzzle has no problems', () => {
  assert.deepEqual(validate(valid()), []);
});

test('island out of bounds is reported', () => {
  for (const [x, y] of [[5, 0], [0, 4], [-1, 0], [0, -1]]) {
    const p = valid();
    p.islands[0] = { x, y, n: 3 };
    assert.deepEqual(codes(p), ['island-out-of-bounds'], `(${x}, ${y})`);
  }
});

test('n outside 1-8 is reported', () => {
  for (const n of [0, 9, -1, 2.5, '3', null]) {
    const p = valid();
    p.islands[1].n = n;
    assert.ok(codes(p).includes('island-n'), `n=${JSON.stringify(n)}`);
  }
  for (const n of [1, 8]) {
    const p = valid();
    p.islands[1].n = n;
    assert.deepEqual(validate(p), []);
  }
});

test('two islands on one cell are reported', () => {
  const p = valid();
  p.islands[2] = { x: 0, y: 0, n: 1 };
  assert.deepEqual(codes(p), ['island-duplicate']);
});

test('wrong version and wrong genre are reported', () => {
  const p = valid();
  p.version = 2;
  assert.deepEqual(codes(p), ['version']);
  const q = valid();
  q.genre = 'pearls';
  assert.deepEqual(codes(q), ['genre']);
});

test('bad sizes, seeds and generator_version are reported', () => {
  for (const [key, value, code] of [
    ['width', 0, 'size'],
    ['height', 65, 'size'],
    ['width', 2.5, 'size'],
    ['seed', -1, 'seed'],
    ['seed', 4294967296, 'seed'],
    ['seed', 'x', 'seed'],
    ['generator_version', '', 'generator_version'],
    ['generator_version', 3, 'generator_version'],
    ['islands', 'none', 'islands'],
    ['islands', [], 'islands'],
  ]) {
    const p = valid();
    p[key] = value;
    assert.ok(codes(p).includes(code), `${key}=${JSON.stringify(value)}`);
  }
});

test('missing and unknown keys are reported', () => {
  const p = valid();
  delete p.seed;
  p.extra = 1;
  p.islands[0].colour = 'red';
  assert.deepEqual(codes(p).sort(), ['missing-key', 'unknown-key', 'unknown-key']);
});

test('validate never throws on garbage input', () => {
  for (const input of [null, undefined, 3, 'x', [], [1], true, () => 1, { islands: [null, 5, [], { x: 'a' }] }, { islands: [{}] }]) {
    const problems = validate(input);
    assert.ok(Array.isArray(problems));
    assert.ok(problems.length > 0);
    for (const p of problems) assert.deepEqual(Object.keys(p), ['code', 'path', 'message']);
  }
});

test('serialise then parse round-trips and bytes are identical', () => {
  const text = serialise(valid());
  const { puzzle, problems } = parse(text);
  assert.deepEqual(problems, []);
  assert.deepEqual(puzzle, valid());
  assert.equal(serialise(puzzle), text);
});

test('key order is fixed whatever order the object was built in', () => {
  const shuffled = {
    generator_version: 'fixture-1',
    seed: 42,
    islands: valid().islands.map((i) => ({ n: i.n, y: i.y, x: i.x })),
    height: 4,
    width: 5,
    genre: 'bridges',
    version: 1,
  };
  assert.equal(serialise(shuffled), serialise(valid()));
});

test('canonical text has the expected shape', () => {
  assert.equal(
    serialise({ ...valid(), islands: [{ x: 0, y: 0, n: 1 }, { x: 2, y: 0, n: 1 }], width: 3, height: 1 }),
    [
      '{',
      '  "version": 1,',
      '  "genre": "bridges",',
      '  "width": 3,',
      '  "height": 1,',
      '  "islands": [',
      '    {"x": 0, "y": 0, "n": 1},',
      '    {"x": 2, "y": 0, "n": 1}',
      '  ],',
      '  "seed": 42,',
      '  "generator_version": "fixture-1"',
      '}',
      '',
    ].join('\n'),
  );
});

test('parse reports bad JSON and invalid puzzles without throwing', () => {
  assert.equal(parse('{').puzzle, null);
  assert.equal(parse('{').problems[0].code, 'json');
  assert.equal(parse(5).problems[0].code, 'json');
  const bad = parse(JSON.stringify({ ...valid(), version: 2 }));
  assert.equal(bad.puzzle, null);
  assert.deepEqual(bad.problems.map((p) => p.code), ['version']);
});

test('serialise refuses an invalid puzzle instead of writing it', () => {
  const p = valid();
  p.islands[0].n = 9;
  assert.throws(() => serialise(p), /invalid puzzle/);
});
