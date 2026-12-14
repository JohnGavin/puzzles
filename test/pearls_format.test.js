import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, parse, serialise, FORMAT_VERSION, MAX_SIZE }from '../src/core/pearls/format.js';

const valid = () => ({
  version: 1,
  genre: 'pearls',
  topology: { kind: 'square', w: 5, h: 4 },
  pearls: [
    { node: '0,0', colour: 'black' },
    { node: '4,3', colour: 'white' },
  ],
  seed: 42,
  generator_version: 'fixture-1',
});

const codes = (puzzle) => validate(puzzle).map((p) => p.code);

test('pearls format version is 1 and a valid puzzle has no problems', () => {
  assert.equal(FORMAT_VERSION, 1);
  assert.deepEqual(validate(valid()), []);
});

test('a pearl off the board, a repeated pearl and a bad colour are reported', () => {
  for (const node of ['5,0', '0,4', '-1,0', 'x']) {
    const p = valid();
    p.pearls[0].node = node;
    assert.deepEqual(codes(p), ['pearl-off-board'], node);
  }
  const twice = valid();
  twice.pearls[1] = { node: '0,0', colour: 'white' };
  assert.deepEqual(codes(twice), ['pearl-duplicate']);
  const colour = valid();
  colour.pearls[0].colour = 'red';
  assert.deepEqual(codes(colour), ['pearl-colour']);
});

test('pearls: wrong version, genre, topology, sizes and seed are reported', () => {
  for (const [key, value, code] of [
    ['version', 2, 'version'],
    ['genre', 'bridges', 'genre'],
    ['topology', 'square', 'topology'],
    ['topology', { kind: 'cube', w: 5, h: 4 }, 'topology'],
    ['topology', { kind: 'square', w: 0, h: 4 }, 'size'],
    ['topology', { kind: 'square', w: 5, h: 65 }, 'size'],
    ['seed', -1, 'seed'],
    ['generator_version', '', 'generator_version'],
    ['pearls', 'none', 'pearls'],
    ['pearls', [], 'pearls'],
  ]) {
    const p = valid();
    p[key] = value;
    assert.ok(codes(p).includes(code), `${key}=${JSON.stringify(value)}`);
  }
});

test('pearls: a side of 32 is accepted and 33 is rejected', () => {
  const sized = (w, h) => ({ ...valid(), topology: { kind: 'square', w, h } });
  assert.equal(MAX_SIZE, 32);
  assert.deepEqual(validate(sized(32, 32)), []);
  assert.deepEqual(codes(sized(33, 4)), ['size']);
  assert.deepEqual(codes(sized(5, 33)), ['size']);
});

test('pearls: validate never throws on garbage input', () => {
  for (const input of [null, undefined, 3, 'x', [], true, { pearls: [null, 5, [], {}] }, { topology: {} }]) {
    const problems = validate(input);
    assert.ok(problems.length > 0);
    for (const p of problems) assert.deepEqual(Object.keys(p), ['code', 'path', 'message']);
  }
});

test('pearls: canonical text has the expected shape and round-trips byte for byte', () => {
  const text = serialise(valid());
  assert.equal(
    text,
    [
      '{',
      '  "version": 1,',
      '  "genre": "pearls",',
      '  "topology": {"kind": "square", "w": 5, "h": 4},',
      '  "pearls": [',
      '    {"node": "0,0", "colour": "black"},',
      '    {"node": "4,3", "colour": "white"}',
      '  ],',
      '  "seed": 42,',
      '  "generator_version": "fixture-1"',
      '}',
      '',
    ].join('\n'),
  );
  const { puzzle, problems } = parse(text);
  assert.deepEqual(problems, []);
  assert.deepEqual(puzzle, valid());
  assert.equal(serialise(puzzle), text);
});

test('pearls: parse reports bad input, and serialise refuses an invalid puzzle', () => {
  assert.equal(parse('{').problems[0].code, 'json');
  assert.equal(parse(5).problems[0].code, 'json');
  assert.equal(parse(JSON.stringify({ ...valid(), version: 2 })).puzzle, null);
  assert.throws(() => serialise({ ...valid(), pearls: [] }), /invalid puzzle/);
});
