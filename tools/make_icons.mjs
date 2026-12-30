// Draws the app icons in code (our own design: a loop on a dot grid) and writes
// them as PNGs, using only node:zlib.
//
//   node tools/make_icons.mjs           write public/icons/*.png
//   node tools/make_icons.mjs --check   redraw and compare with the committed files
//
// --check compares the decoded pixels (and the width and height), not the file
// bytes: compressed bytes differ between zlib builds, pixels do not. `npm test`
// runs it through test/icons.test.js. Exit: 0 same; 1 different or missing; 2 usage.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { decodePng, encodePng } from './png.mjs';

export const ICON_DIR = fileURLToPath(new URL('../public/icons/', import.meta.url));

// "any" icons have rounded corners with transparent outside; the maskable one is
// full bleed with its art inside the central safe zone (a circle of 40% of the side).
export const ICONS = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
];

const COLOURS = {
  ground: [0x20, 0x24, 0x2a],
  dot: [0x6a, 0x70, 0x7b],
  loop: [0xe8, 0xa3, 0x3d],
};

// A closed loop along a 4 x 4 grid of dots, in grid steps.
const LOOP = [
  [0, 0],
  [2, 0],
  [2, 1],
  [3, 1],
  [3, 3],
  [1, 3],
  [1, 2],
  [0, 2],
];
const DOT_AT = (i) => 0.15 + (i * 0.7) / 3; // design space is the unit square

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// RGBA colour at point (x, y) of the unit square, or null for transparent.
function shade(x, y, maskable) {
  const radius = 0.18;
  if (!maskable) {
    // rounded square
    const qx = Math.abs(x - 0.5) - (0.5 - radius);
    const qy = Math.abs(y - 0.5) - (0.5 - radius);
    const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    if (outside > 0) return null;
  }
  const k = maskable ? 0.56 : 0.86; // how much of the square the art may use
  const u = 0.5 + (x - 0.5) / k;
  const v = 0.5 + (y - 0.5) / k;
  const half = 0.045; // loop half-width, design space
  for (let i = 0; i < LOOP.length; i++) {
    const [ax, ay] = LOOP[i];
    const [bx, by] = LOOP[(i + 1) % LOOP.length];
    if (segmentDistance(u, v, DOT_AT(ax), DOT_AT(ay), DOT_AT(bx), DOT_AT(by)) <= half) return COLOURS.loop;
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (Math.hypot(u - DOT_AT(i), v - DOT_AT(j)) <= 0.03) return COLOURS.dot;
    }
  }
  return COLOURS.ground;
}

// The pixel buffer (RGBA, size * size * 4 bytes), 4 x 4 samples per pixel.
export function render({ size, maskable }) {
  const out = Buffer.alloc(size * size * 4);
  const n = 4;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let hit = 0;
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          const c = shade((px + (sx + 0.5) / n) / size, (py + (sy + 0.5) / n) / size, maskable);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          hit++;
        }
      }
      const i = (py * size + px) * 4;
      if (hit) {
        out[i] = Math.round(r / hit);
        out[i + 1] = Math.round(g / hit);
        out[i + 2] = Math.round(b / hit);
      }
      out[i + 3] = Math.round((255 * hit) / (n * n));
    }
  }
  return out;
}

// Compares every icon with its file in `dir`. Returns a list of problems (empty = same).
export async function checkIcons(dir = ICON_DIR, icons = ICONS) {
  const problems = [];
  for (const icon of icons) {
    let file;
    try {
      file = decodePng(await readFile(new URL(icon.file, pathToFileURL(dir.endsWith('/') ? dir : `${dir}/`))));
    } catch (err) {
      problems.push(`${icon.file}: cannot read (${err.message})`);
      continue;
    }
    if (file.width !== icon.size || file.height !== icon.size) {
      problems.push(`${icon.file}: is ${file.width}x${file.height}, should be ${icon.size}x${icon.size}`);
      continue;
    }
    const want = render(icon);
    if (file.bpp !== 4 || !file.data.equals(want)) {
      let at = 'format';
      if (file.bpp === 4) {
        const i = want.findIndex((v, k) => v !== file.data[k]);
        at = `pixel (${(i >> 2) % icon.size}, ${Math.floor(i / 4 / icon.size)})`;
      }
      problems.push(`${icon.file}: pixels differ from the drawing, first at ${at}`);
    }
  }
  return problems;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args[0] && args[0] !== '--check')) {
    console.error('usage: node tools/make_icons.mjs [--check]');
    return 2;
  }
  if (args[0] === '--check') {
    const problems = await checkIcons();
    for (const p of problems) console.error(`FAIL ${p}`);
    if (problems.length) return 1;
    console.log(`icons: ${ICONS.length} files match the drawing`);
    return 0;
  }
  await mkdir(ICON_DIR, { recursive: true });
  for (const icon of ICONS) {
    await writeFile(new URL(icon.file, pathToFileURL(ICON_DIR)), encodePng(icon.size, icon.size, render(icon)));
    console.log(`wrote public/icons/${icon.file}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await main());
