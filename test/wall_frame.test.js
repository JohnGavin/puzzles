import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BAD_WALL_FRAMES, BAD_WALL_UNDERLINE } from '../src/render/wall_frame.js';

// The theme values are read from the page itself, not copied here.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const roots = [...html.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) =>
  Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6});/g)].map((v) => [v[1], v[2]])),
);
const THEMES = { light: roots[0], dark: roots[1] };
const VAR = { bad: 'bad', wallText: 'wall-text', wall: 'wall' };

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('the page has a light and a dark theme with the colours used here', () => {
  assert.equal(roots.length, 2);
  for (const theme of Object.values(THEMES)) for (const name of Object.values(VAR)) assert.ok(theme[name], name);
});

test('a wrong wall number stands out by brightness in both themes', () => {
  for (const [scheme, theme] of Object.entries(THEMES)) {
    const colour = (tone) => theme[VAR[tone]];
    const bright = BAD_WALL_FRAMES.filter(
      (f) => contrast(colour(f.tone), theme.wall) >= 3 && contrast(colour(f.tone), theme.bad) >= 3,
    );
    const ratios = BAD_WALL_FRAMES.map((f) => `${f.tone} ${contrast(colour(f.tone), theme.wall).toFixed(2)}`);
    assert.ok(bright.length > 0, `${scheme}: no part of the mark reaches 3:1 (on the wall: ${ratios.join(', ')})`);
  }
});

test('the outline lies beside the frame, inside the wall and clear of the underline', () => {
  const [frame, outline] = BAD_WALL_FRAMES;
  assert.equal(frame.tone, 'bad');
  const inner = (f) => f.half - f.thickness / 2;
  const outer = (f) => f.half + f.thickness / 2;
  assert.ok(outer(frame) <= 0.49, 'the frame leaves the wall');
  assert.ok(Math.abs(outer(outline) - inner(frame)) < 0.01, 'the outline does not touch the frame');
  assert.ok(inner(outline) > BAD_WALL_UNDERLINE.y + BAD_WALL_UNDERLINE.thickness / 2, 'the outline covers the underline');
});
