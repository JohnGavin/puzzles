// Runs docs/phone_checklist.md in headless Chrome, as far as a headless browser
// can. It drives a locally installed Chrome over the DevTools protocol, using
// only Node built-ins. Headless desktop Chrome is NOT a phone.
//
//   node tools/phone_check.mjs [--url URL] [--shots DIR] [--only 1,8] [--falsify]
//   CHROME=/path/to/chrome overrides the browser.
//
// Each item and game gets PASS, FAIL or CANNOT-TELL. CANNOT-TELL covers both
// "a headless browser cannot see this" and "the check could not run".
// --falsify plants a fault for several items and demands that they stop passing
// (with --only, just those items).
// Exit: 0 all PASS; 1 some FAIL (or a planted fault stayed green); 2 usage;
// 3 no FAIL but something could not be told.

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { viewMetrics, gridToPoint } from '../src/core/view.js';
import { solve as solveBridges } from '../src/core/bridges/solver.js';
import { solve as solvePearls } from '../src/core/pearls/solver.js';
import { solve as solveFences } from '../src/core/fences/solver.js';
import { solve as solveShapes } from '../src/core/shapes/solver.js';
import { solve as solveLamps } from '../src/core/lamps/solver.js';
import { boardOf as lampsBoardOf } from '../src/core/lamps/format.js';
import { poolFor as lampsPoolFor } from '../src/core/lamps/pool.js';
import { check as checkLamps } from '../src/core/lamps/rules.js';
import { BAD_WALL_FRAMES } from '../src/render/wall_frame.js';
import { check as checkBridges } from '../src/core/bridges/rules.js';
import { check as checkPearls } from '../src/core/pearls/rules.js';
import { check as checkFences } from '../src/core/fences/rules.js';
import { poolFor as bridgesPoolFor } from '../src/core/bridges/pool.js';
import { poolFor as pearlsPoolFor } from '../src/core/pearls/pool.js';
import { poolFor as shapesPoolFor } from '../src/core/shapes/pool.js';
import { poolFor as fencesPoolFor } from '../src/core/fences/pool.js';
import { segmentOf } from '../src/core/pearls/save.js';
import { squareTopology } from '../src/core/topology.js';
import { shapeOf } from '../src/core/shapes/format.js';
import { cycleBridge } from '../src/input/logic.js';
import { LIFT } from '../src/input/shapes_logic.js';
import { layoutShapes } from '../src/ui/shapes_layout.js';
import { helpLines } from '../src/ui/help_logic.js';

const GAMES = ['bridges', 'pearls', 'shapes', 'fences', 'lamps'];
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
];
const DSF = 2;
const BUDGET = { nodeBudget: 5_000_000 };
const P = 'PASS';
const F = 'FAIL';
const C = 'CANNOT-TELL';

// ---- arguments ---------------------------------------------------------------
const opts = { url: 'https://johngavin.github.io/puzzles/', shots: null, only: null, falsify: false };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--url' && argv[i + 1]) opts.url = argv[++i];
  else if (argv[i] === '--shots' && argv[i + 1]) opts.shots = argv[++i];
  else if (argv[i] === '--only' && argv[i + 1]) opts.only = argv[++i].split(',').map(Number);
  else if (argv[i] === '--falsify') opts.falsify = true;
  else {
    console.error('usage: node tools/phone_check.mjs [--url URL] [--shots DIR] [--only 1,8] [--falsify]');
    process.exit(2);
  }
}

const readPool = async (name) => JSON.parse(await readFile(new URL(`../data/${name}_pool.json`, import.meta.url)));
const POOLS = {
  bridges: [await readPool('bridges'), bridgesPoolFor],
  pearls: [await readPool('pearls'), pearlsPoolFor],
  shapes: [await readPool('shapes'), shapesPoolFor],
  fences: [await readPool('fences'), fencesPoolFor],
  lamps: [await readPool('lamps'), lampsPoolFor],
};
const poolCount = (game, size, difficulty) => POOLS[game][1](POOLS[game][0], { size, difficulty }).length;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- Chrome and the DevTools protocol ----------------------------------------
let chrome = null;
let profile = null;
let ws = null;
let nextId = 0;
const pending = new Map();
const pageErrors = [];

function killChrome() {
  if (chrome && chrome.exitCode === null) {
    try {
      process.kill(-chrome.pid, 'SIGKILL'); // the whole process group, helpers too
    } catch {
      chrome.kill('SIGKILL');
    }
  }
}
async function cleanup() {
  ws?.close();
  if (chrome && chrome.exitCode === null) {
    const gone = new Promise((r) => chrome.once('exit', r));
    killChrome();
    await Promise.race([gone, sleep(3000)]);
  }
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.on('exit', killChrome);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} timed out`));
    }, 20000);
    pending.set(id, { resolve, reject, timer, method });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function launch() {
  const bin = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  profile = await mkdtemp(join(tmpdir(), 'phone-check-'));
  chrome = spawn(
    bin,
    [
      '--headless=new',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--no-first-run',
      '--no-default-browser-check',
      '--enable-unsafe-swiftshader',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore', detached: true },
  );
  let failed = null;
  chrome.on('error', (e) => (failed = e));
  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    if (failed) throw new Error(`cannot start Chrome: ${failed.message}`);
    await sleep(100);
    try {
      port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
    } catch {
      // not written yet
    }
  }
  if (!port) throw new Error('Chrome did not report a DevTools port');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('DevTools socket failed'));
  });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Runtime.exceptionThrown') {
      pageErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
    else p.resolve(msg.result);
  };
  await send('Page.enable');
  await send('Runtime.enable');
}

async function js(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`page script failed: ${r.exceptionDetails.exception?.description}`);
  return r.result.value;
}
const frames = () => js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');

let viewport = VIEWPORTS[0];
async function emulate({ width, height }) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: DSF, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}
const media = (scheme = 'light', motion = 'no-preference') =>
  send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: scheme },
      { name: 'prefers-reduced-motion', value: motion },
    ],
  });

// ---- the planted fault (only with --falsify) ---------------------------------
let plant = null;

async function waitReady() {
  for (let i = 0; i < 150; i++) {
    const ready = await js(
      "document.readyState === 'complete' && !!document.querySelector('#status')?.textContent && document.querySelector('#game').options.length > 0",
    ).catch(() => false);
    if (ready) break;
    if (i === 149) throw new Error('the page did not become ready');
    await sleep(100);
  }
  if (plant) await js(plant);
  await frames();
}
async function reload() {
  await send('Page.reload', { ignoreCache: false });
  await sleep(150);
  await waitReady();
}
// A clean browser: no saved progress, portrait, light.
async function fresh(game = 'bridges') {
  await emulate(viewport);
  await media();
  await send('Page.navigate', { url: opts.url });
  await sleep(150);
  await waitReady();
  await js('localStorage.clear()');
  await reload();
  if (game !== 'bridges') await select('game', game);
}

async function select(id, value) {
  const ok = await js(`(() => { const e = document.getElementById(${JSON.stringify(id)});
    e.value = ${JSON.stringify(String(value))};
    e.dispatchEvent(new Event('change', { bubbles: true }));
    return e.value === ${JSON.stringify(String(value))}; })()`);
  if (!ok) throw new Error(`cannot choose ${value} in the ${id} list`);
  await frames();
}

// ---- touch -------------------------------------------------------------------
const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points });
const at = (p, id = 1) => ({ x: p.x, y: p.y, id });
const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

async function tap(p) {
  await touch('touchStart', [at(p)]);
  await touch('touchEnd', []);
  await frames();
}
async function moveTo(a, b, id = 1) {
  for (let i = 1; i <= 8; i++) await touch('touchMove', [at(between(a, b, i / 8), id)]);
}
async function drag(...path) {
  await touch('touchStart', [at(path[0])]);
  for (let i = 1; i < path.length; i++) await moveTo(path[i - 1], path[i]);
  await touch('touchEnd', []);
  await frames();
}
async function tapEl(selector) {
  const p = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)});
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await tap(p);
  await sleep(30);
}

// ---- reading the page --------------------------------------------------------
const status = () => js("({ text: document.querySelector('#status').textContent, state: document.querySelector('#status').dataset.state })");

async function record() {
  const rec = await js(`(() => {
    const g = document.querySelector('#game').value;
    const s = document.querySelector('#size').value, d = document.querySelector('#level').value;
    const key = { bridges: 'puzzles.bridges.v2', pearls: 'pearls.v1', shapes: 'shapes.v1', fences: 'fences.v1', lamps: 'lamps.v1' }[g];
    const text = localStorage.getItem(key + '.level.' + s + '.' + d);
    return { game: g, size: Number(s), difficulty: d, data: text && JSON.parse(text) };
  })()`);
  if (!rec.data) throw new Error('no saved record for the board on screen');
  return rec;
}
// The moves on the board, comparable as a value.
async function state() {
  const { game, data } = await record();
  if (game === 'bridges') return data.bridges;
  if (game === 'shapes') return data.placed;
  if (game === 'lamps') return { lamps: data.lamps, marks: data.marks };
  return { lines: data.lines, marks: data.marks };
}
const isEmpty = (s) => (Array.isArray(s) ? s.length === 0 : (s.lines ?? s.lamps).length === 0 && s.marks.length === 0);

// Screen geometry of the board now showing.
async function board() {
  const rec = await record();
  const { game, data } = rec;
  const { puzzle } = data;
  await js('window.scrollTo(0, 0)');
  const rect = await js("(() => { const c = document.querySelector('#board'); const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height, cw: c.clientWidth, ch: c.clientHeight }; })()");
  const shift = (p) => ({ x: rect.left + p.x, y: rect.top + p.y });
  if (game === 'shapes') return { game, puzzle, rect, shift, layout: layoutShapes(rect.cw, rect.ch, puzzle) };
  const w = game === 'pearls' ? puzzle.topology.w : game === 'fences' ? puzzle.width + 1 : puzzle.width;
  const h = game === 'pearls' ? puzzle.topology.h : game === 'fences' ? puzzle.height + 1 : puzzle.height;
  const m = viewMetrics(w, h, rect.width, rect.height);
  return { game, puzzle, rect, shift, cell: m.scale, point: (x, y) => shift(gridToPoint(m, x, y)) };
}

const xy = (id) => id.split(',').map(Number);
const edgeEnds = (edge) => edge.split('|').map(xy);

function solutionOf(game, puzzle) {
  const solve = { bridges: solveBridges, pearls: solvePearls, shapes: solveShapes, fences: solveFences, lamps: solveLamps }[game];
  const r = solve(puzzle, BUDGET);
  if (game === 'shapes') {
    if (!r.solutions?.length) throw new Error('solver gave no solution');
    return r.solutions[0];
  }
  if (!r.solution) throw new Error('solver gave no solution');
  if (game === 'bridges' || game === 'lamps') return r.solution;
  return r.solution.map((s) => `${s.a}|${s.b}`);
}

// Where a finger goes to put a Shapes piece at board square (x, y).
function shapeTarget(b, piece, x, y) {
  const { cell, board: area } = b.layout;
  const s = shapeOf(b.puzzle.pieces[piece]);
  return b.shift({ x: area.x + (x + s.w / 2) * cell, y: area.y + (y + s.h) * cell + LIFT });
}
const trayPoint = (b, piece) => {
  const s = b.layout.slots[piece];
  return b.shift({ x: s.x + s.w / 2, y: s.y + s.h / 2 });
};
const cellPoint = (b, id) => b.point(...xy(id));
// The finger path for one step of a solution.
function path(b, step) {
  if (b.game === 'bridges') {
    const [p, q] = [b.puzzle.islands[step.a], b.puzzle.islands[step.b]];
    return [b.point(p.x, p.y), b.point(q.x, q.y)];
  }
  if (b.game === 'shapes') return [trayPoint(b, step[0]), shapeTarget(b, ...step)];
  // Lamps has no drag: a "drag" from a cell to itself is a tap.
  if (b.game === 'lamps') return [cellPoint(b, step), cellPoint(b, step)];
  return edgeEnds(step).map(([x, y]) => b.point(x, y));
}
async function play(b, step) {
  const times = b.game === 'bridges' ? step.count : 1;
  for (let i = 0; i < times; i++) await drag(...path(b, step));
}
// A solution step as one single move (Bridges: one drag is one bridge).
const single = (b, step) => drag(...path(b, step));

async function setUp() {
  const b = await board();
  return { b, steps: solutionOf(b.game, b.puzzle) };
}

// ---- screenshots -------------------------------------------------------------
function decodePng(buf) {
  let off = 8;
  let width = 0;
  let height = 0;
  let bpp = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bpp = body[9] === 6 ? 4 : 3;
      if (body[8] !== 8 || (body[9] !== 6 && body[9] !== 2)) throw new Error('unexpected PNG format');
    }
    if (type === 'IDAT') idat.push(body);
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= bpp ? out[i - bpp] : 0;
      const b = y > 0 ? out[i - stride] : 0;
      const c = x >= bpp && y > 0 ? out[i - stride - bpp] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[i] = (raw[y * (stride + 1) + 1 + x] + pred) & 255;
    }
  }
  // px takes CSS pixels of the viewport.
  const px = (x, y) => {
    const i = (Math.round(y * DSF) * width + Math.round(x * DSF)) * bpp;
    return [out[i], out[i + 1], out[i + 2]];
  };
  return { width, height, px, data: out };
}
async function shot(name) {
  await frames();
  await sleep(40);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(data, 'base64');
  if (opts.shots && name) await writeFile(join(opts.shots, `${viewport.width}-${name}.png`), buf);
  return decodePng(buf);
}
const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 30;
const lum = (c) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const cssColour = async (name) => hex(await js(`getComputedStyle(document.documentElement).getPropertyValue('${name}').trim()`));
// How many sampled points of the board canvas are close to a colour.
function countColour(img, rect, colour) {
  let n = 0;
  for (let y = rect.top; y < rect.top + rect.height - 1; y += 1) {
    for (let x = rect.left; x < rect.left + rect.width - 1; x += 1) {
      const c = img.px(x, y);
      if (Math.abs(c[0] - colour[0]) + Math.abs(c[1] - colour[1]) + Math.abs(c[2] - colour[2]) < 24) n++;
    }
  }
  return n;
}

// ---- verdict helpers ---------------------------------------------------------
const pass = (note = '') => ({ v: P, note });
const cannot = (note) => ({ v: C, note });
// problems: list of failed expectations; unseen: what a headless browser cannot observe.
function verdict(problems, note = '', unseen = '') {
  if (problems.length) return { v: F, note: problems.join('; ') };
  if (unseen) return { v: C, note: `${note ? `observed and ok: ${note}; ` : ''}not observable: ${unseen}` };
  return pass(note);
}

// Makes the page scrollable so that "did not scroll" can mean something.
const addSpacer = () => js("(() => { const d = document.createElement('div'); d.id = 'spacer'; d.style.height = '1500px'; document.body.append(d); window.scrollTo(0, 0); })()");

// ---- the checks, one per checklist item --------------------------------------
const checks = {
  async 1(game) {
    await fresh(game);
    const problems = [];
    const r = await js(`(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return { name: e.id || e.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height }; };
      const shown = (e) => e.getClientRects().length > 0;
      const rows = [...document.querySelectorAll('.bar')].map((bar) =>
        [...bar.querySelectorAll('select, button, .toggles label')].filter(shown).map(box));
      const g = document.createElement('canvas').getContext('2d');
      const clipped = [...document.querySelectorAll('.bar select')].filter((s) => {
        g.font = getComputedStyle(s).font;
        const pad = parseFloat(getComputedStyle(s).paddingLeft) + parseFloat(getComputedStyle(s).paddingRight);
        return g.measureText(s.selectedOptions[0].text).width > s.clientWidth - pad - 18;
      }).map((s) => s.id + ' "' + s.selectedOptions[0].text + '" in ' + s.clientWidth + 'px');
      return { rows, clipped, wide: document.documentElement.scrollWidth, inner: window.innerWidth };
    })()`);
    r.rows.forEach((row, i) => {
      if (!row.length) problems.push(`row ${i + 1} has no controls`);
      const mid = row.map((c) => c.y + c.h / 2);
      if (Math.max(...mid) - Math.min(...mid) > 4) problems.push(`row ${i + 1} wraps`);
      for (const c of row) {
        if (c.x < 0 || c.x + c.w > r.inner + 0.5) problems.push(`${c.name} is cut off`);
        if (c.w < 43.5 || c.h < 43.5) problems.push(`${c.name} is ${Math.round(c.w)}x${Math.round(c.h)}, under 44px`);
      }
    });
    if (r.wide > r.inner) problems.push(`page is ${r.wide}px wide in a ${r.inner}px window`);
    problems.push(...r.clipped.map((c) => `list text clipped: ${c}`));
    await shot(`01-${game}`);
    return verdict(problems, `two rows ("?" is in the second), targets >= 44px`);
  },

  async 2(game) {
    await fresh(game);
    const size = await js("[...document.querySelector('#size').options][1].value");
    await select('size', size);
    const level = await js("[...document.querySelector('#level').options].filter(o => !o.disabled).at(1).value");
    await select('level', level);
    const { b, steps } = await setUp();
    await single(b, steps[0]);
    const before = await state();
    if (isEmpty(before)) throw new Error('the setup move did not register');
    for (const other of GAMES.filter((g) => g !== game)) await select('game', other);
    await select('game', game);
    const now = await js("({ size: document.querySelector('#size').value, level: document.querySelector('#level').value })");
    const problems = [];
    if (now.size !== size || now.level !== level) problems.push(`came back at ${now.size} ${now.level}, was ${size} ${level}`);
    if (!same(await state(), before)) problems.push('progress lost');
    return verdict(problems, 'size, level and moves kept (lists set by script, not by the native picker)');
  },

  async 3(game) {
    await fresh(game);
    await addSpacer();
    const problems = [];
    // Positive control: a drag off the board must scroll, or "no scroll" proves nothing.
    const s = await js("(() => { const r = document.querySelector('#status').getBoundingClientRect(); return { x: r.x + 40, y: Math.min(r.bottom + 40, innerHeight - 20) }; })()");
    await drag(s, { x: s.x, y: s.y - 250 });
    await sleep(400);
    const control = await js('window.scrollY');
    await js('window.scrollTo(0, 0)');
    await sleep(100);
    const { b, steps } = await setUp();
    // Start part-way down the page, so a scroll in either direction would show.
    const start = 40;
    await js(`window.scrollTo(0, ${start})`);
    await sleep(100);
    const lamps = game === 'lamps';
    const ends = lamps ? [cellPoint(b, steps[0]), cellPoint(b, steps[1])] : path(b, steps[0]);
    const way = ends.map((p) => ({ x: p.x, y: p.y - start }));
    await drag(...way);
    await sleep(300);
    const r = await js('({ y: window.scrollY, zoom: window.visualViewport.scale, sel: String(window.getSelection()) })');
    if (lamps) {
      if (!isEmpty(await state())) problems.push('a drag changed the board');
      await tap(way[0]);
      if (isEmpty(await state())) problems.push('a tap after the drag did nothing');
    } else if (isEmpty(await state())) problems.push('the drag did not draw or place anything');
    if (Math.abs(r.y - start) > 1) problems.push(`page scrolled ${Math.round(r.y - start)}px during a board drag`);
    if (r.zoom !== 1) problems.push(`page zoomed to ${r.zoom}`);
    if (r.sel) problems.push('text was selected');
    if (!problems.length && control === 0) return cannot('the board responds; the control drag did not scroll, so "no scroll" is unproven');
    return verdict(problems, `${lamps ? 'drag does nothing, a tap places' : 'drag draws'}, no scroll/zoom/selection (control drag off the board scrolled ${Math.round(control)}px); pinch and long-press not tried`);
  },

  async 4(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    const problems = [];
    if (game === 'bridges') {
      const step = steps[0];
      await single(b, step);
      const [p, q] = path(b, step);
      const mid = between(p, q, 0.5);
      const counts = [(await state())[0]?.[2]];
      await tap(mid);
      counts.push((await state())[0]?.[2]);
      await tap(mid);
      counts.push((await state()).length);
      if (!same(counts, [1, 2, 0])) problems.push(`expected 1, 2, none; saw ${counts}`);
      return verdict(problems, 'tap cycles 1, 2, none');
    }
    if (game === 'shapes') {
      await single(b, steps[0]);
      if ((await state()).length !== 1) throw new Error('could not place a piece to tap');
      const [piece, x, y] = steps[0];
      const [cx, cy] = shapeOf(b.puzzle.pieces[piece]).cells[0];
      const { cell, board: area } = b.layout;
      await tap(b.shift({ x: area.x + (x + cx + 0.5) * cell, y: area.y + (y + cy + 0.5) * cell }));
      if ((await state()).length !== 0) problems.push('tap did not return the piece');
      return verdict(problems, 'tap returns the piece');
    }
    if (game === 'lamps') {
      const cell = cellPoint(b, steps[0]);
      const cycle = [];
      for (let i = 0; i < 3; i++) {
        await tap(cell);
        const s = await state();
        cycle.push(s.lamps.length ? 'lamp' : s.marks.length ? 'x' : 'empty');
      }
      if (!same(cycle, ['lamp', 'x', 'empty'])) problems.push(`expected lamp, x, empty; saw ${cycle}`);
      await tap(cellPoint(b, b.puzzle.walls[0].cell));
      if (!isEmpty(await state())) problems.push('a tap on a wall changed the board');
      return verdict(problems, 'lamp, x, empty; a tap on a wall does nothing');
    }
    const [p, q] = path(b, steps[0]);
    const mid = between(p, q, 0.5);
    const seen = [];
    for (let i = 0; i < 3; i++) {
      await tap(mid);
      const s = await state();
      seen.push(s.lines.length ? 'line' : s.marks.length ? 'x' : 'empty');
    }
    // Pearls taps make no line (see its help text); Fences taps do.
    const want = game === 'fences' ? ['line', 'x', 'empty'] : ['x', 'empty', 'x'];
    if (!same(seen, want)) problems.push(`expected ${want}; saw ${seen}`);
    return verdict(problems, game === 'fences' ? 'line, x, empty' : 'x, empty (Pearls taps never draw a line, unlike the checklist wording)');
  },

  async 5(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    const way = path(b, steps[0]);
    const problems = [];
    await js("window.__ev = { ids: new Set(), cancel: 0 }; addEventListener('pointerdown', e => __ev.ids.add(e.pointerId), true); addEventListener('pointercancel', () => __ev.cancel++, true)");
    const second = { x: b.rect.left + b.rect.width - 15, y: b.rect.top + 15 };
    // Shapes ignores a second finger, so its expected result is the drop one finger makes.
    let oneFinger = null;
    if (game === 'shapes') {
      await single(b, steps[0]);
      oneFinger = await state();
      if (isEmpty(oneFinger)) throw new Error('the one-finger drop did not register');
      await tapEl('#clear');
      await js('window.scrollTo(0, 0)');
      if (!isEmpty(await state())) throw new Error('could not empty the board before the second-finger part');
    }
    await touch('touchStart', [at(way[0])]);
    await moveTo(way[0], way[1]);
    await touch('touchStart', [at(way[1]), at(second, 2)]);
    await touch('touchEnd', []);
    await frames();
    if ((await js('__ev.ids.size')) < 2) return cannot('the browser did not deliver a second pointer');
    if (game === 'shapes') {
      if (!same(await state(), oneFinger)) {
        problems.push(`a second finger changed the drop (one finger gives ${JSON.stringify(oneFinger)}, saw ${JSON.stringify(await state())})`);
      }
    } else if (!isEmpty(await state())) {
      problems.push(`a second finger during a ${game === 'lamps' ? 'tap' : 'drag'} still kept a move (the first finger lands it)`);
    }
    if (!isEmpty(await state())) {
      await tapEl('#clear'); // so the cancel part starts from an empty board
      await js('window.scrollTo(0, 0)');
    }
    if (!isEmpty(await state())) throw new Error('could not empty the board before the cancel part');
    await touch('touchStart', [at(way[0])]);
    await moveTo(way[0], way[1]);
    await touch('touchCancel', []);
    await frames();
    if ((await js('__ev.cancel')) < 1) return cannot('the browser did not deliver a pointer cancel');
    if (!isEmpty(await state())) problems.push('a cancelled drag still kept a move');
    await single(b, steps[0]);
    if (isEmpty(await state())) problems.push('stuck: the next drag did nothing');
    const second_note = game === 'shapes'
      ? 'second finger ignored, piece dropped where the first finger lifts; touch cancel keeps nothing, next drag works'
      : 'second finger and touch cancel keep nothing, next drag works';
    return verdict(problems, second_note, 'real system edge swipes');
  },

  async 6(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    const problems = [];
    await single(b, steps[0]);
    const one = await state();
    // For the line games the second move is one stroke over two edges where it can be.
    await single(b, steps[1]);
    const two = await state();
    if (same(one, two) || isEmpty(one)) throw new Error('setup moves did not register');
    const expect = async (label, want) => {
      const got = await state();
      if (!same(got, want)) problems.push(`${label} gave ${JSON.stringify(got)}`);
    };
    await tapEl('#undo');
    await expect('Undo', one);
    await tapEl('#redo');
    await expect('Redo', two);
    await tapEl('#clear');
    if (!isEmpty(await state())) problems.push('Clear left moves');
    await tapEl('#undo');
    await expect('Undo after Clear', two);
    if (game === 'pearls' || game === 'fences') {
      await tapEl('#clear');
      const cells = (e) => edgeEnds(e);
      let pair = null;
      for (const e of steps) {
        for (const f of steps) {
          const [a, m] = cells(e);
          const [m2, c] = cells(f);
          if (!pair && same(m, m2) && !same(a, c)) pair = [a, m, c];
        }
      }
      if (!pair) return cannot('no two-edge stroke found in the solution');
      await drag(...pair.map(([x, y]) => b.point(x, y)));
      if ((await state()).lines.length !== 2) throw new Error('the two-edge stroke did not draw two lines');
      await tapEl('#undo');
      if (!isEmpty(await state())) problems.push('one Undo did not take back the whole stroke');
    }
    return verdict(problems, 'Undo, Redo, Clear, Undo after Clear');
  },

  async 7(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    const problems = [];
    if (game === 'shapes') {
      await single(b, steps[0]);
      const before = await state();
      const other = steps[1];
      await drag(trayPoint(b, other[0]), shapeTarget(b, other[0], steps[0][1], steps[0][2]));
      const st = await status();
      if (!same(await state(), before)) problems.push('the misfit changed the board');
      if (!/does not fit/.test(st.text)) problems.push(`status does not say why: "${st.text}"`);
      return verdict(problems, 'misfit returns to the tray and the status says why (there is no board mark)');
    }
    if (game === 'bridges') {
      // An island and a neighbour, so that a double bridge exceeds its number.
      let found = null;
      b.puzzle.islands.forEach((isl, i) => {
        b.puzzle.islands.forEach((_, j) => {
          if (!found && isl.n === 1 && cycleBridge(b.puzzle, [], i, j).ok) found = { i, j, isl };
        });
      });
      if (!found) return cannot('no island numbered 1 on this board');
      const bar = async (img) => {
        const bg = await cssColour('--bg');
        let n = 0;
        for (let k = -3; k <= 3; k++) {
          const p = b.point(found.isl.x + k * 0.05, found.isl.y + 0.375);
          if (far(img.px(p.x, p.y), bg)) n++;
        }
        return n;
      };
      const plain = await bar(await shot());
      const step = { a: found.i, b: found.j };
      await single(b, step);
      await single(b, step);
      const st = await status();
      const marked = await bar(await shot(`07-${game}`));
      if (st.state !== 'invalid' || !/wrong/i.test(st.text)) problems.push(`status: "${st.text}" (${st.state})`);
      if (!(plain <= 1 && marked >= 6)) problems.push(`no underline under the wrong island (${plain}/7 before, ${marked}/7 after)`);
      return verdict(problems, 'wrong count: underline under the number, status says why');
    }
    if (game === 'lamps') return lampsRules(b);
    // Pearls and Fences: make a branch at a dot.
    const w = game === 'pearls' ? b.puzzle.topology.w : b.puzzle.width + 1;
    const top = squareTopology(w, w);
    const check = game === 'pearls' ? checkPearls : checkFences;
    const run = (edges) => check(b.puzzle, edges.map(segmentOf));
    let branch = null;
    for (const node of top.nodes()) {
      const edges = top.neighbours(node).map((o) => top.edgeBetween(node, o));
      if (edges.length < 3) continue;
      const three = edges.slice(0, 3);
      if (run(three.slice(0, 2)).status !== 'invalid' && run(three).violations.some((v) => v.fatal && v.kind === 'branch')) {
        branch = three;
        break;
      }
    }
    if (!branch) return cannot('no clean branch position on this board');
    const thickness = (img, bg) => {
      const [p, q] = path(b, branch[0]);
      const mid = between(p, q, 0.5);
      const along = Math.abs(q.x - p.x) > Math.abs(q.y - p.y) ? { x: 0, y: 1 } : { x: 1, y: 0 };
      let n = 0;
      for (let k = -b.cell * 0.25; k <= b.cell * 0.25; k += 0.5) {
        if (far(img.px(mid.x + along.x * k, mid.y + along.y * k), bg)) n += 0.5;
      }
      return n;
    };
    await single(b, branch[0]);
    await single(b, branch[1]);
    const bg = await cssColour('--bg');
    const plain = thickness(await shot(), bg);
    await single(b, branch[2]);
    const st = await status();
    const marked = thickness(await shot(`07-${game}`), bg);
    if (st.state !== 'invalid' || !/branch/.test(st.text)) problems.push(`status: "${st.text}" (${st.state})`);
    if (!(marked >= plain + 2)) problems.push(`wrong line is not thicker (${plain}px before, ${marked}px after)`);
    return verdict(problems, `branch: line ${plain}px becomes ${marked}px, status says why`);
  },

  async 8(game) {
    const solved = [];
    const problems = [];
    for (const big of [false, true]) {
      await fresh(game);
      if (big) await select('size', await js("[...document.querySelector('#size').options].at(-1).value"));
      const { b, steps } = await setUp();
      const good = await cssColour('--good');
      const before = countColour(await shot(), b.rect, good);
      // With a planted fault one step is left out, so the board cannot be solved.
      const todo = plantedSkip ? steps.slice(1) : steps;
      for (const step of todo) await play(b, step);
      const st = await status();
      const after = countColour(await shot(`08-${game}${big ? '-big' : ''}`), b.rect, good);
      const label = `${b.puzzle.size ?? b.puzzle.width ?? b.puzzle.topology.w}`;
      if (st.state !== 'solved' || !st.text.startsWith('Solved')) problems.push(`${label}: status "${st.text}"`);
      if (!(after > before + 100)) problems.push(`${label}: marks did not turn green (${before} to ${after} green pixels)`);
      solved.push(`${label}x${label}`);
    }
    return verdict(problems, `solved ${solved.join(' and ')} by touch; status "Solved", marks green`);
  },

  async 9(game) {
    if (game !== 'pearls' && game !== 'fences' && game !== 'lamps') return null;
    await fresh(game);
    const { b, steps } = await setUp();
    await single(b, steps[0]);
    const before = await state();
    const img = await shot();
    const said = (await status()).text;
    await tapEl('#check');
    const problems = [];
    if (!same(await state(), before)) problems.push('Check changed the moves');
    if (!(await shot()).data.equals(img.data)) {
      // The button may keep a focus ring; compare the board only.
      const now = await shot();
      let diff = 0;
      for (let y = b.rect.top; y < b.rect.top + b.rect.height - 1; y++) {
        for (let x = 0; x < b.rect.width - 1; x++) if (far(now.px(x, y), img.px(x, y))) diff++;
      }
      if (diff) problems.push(`Check redrew the board differently (${diff} pixels)`);
    }
    const after = (await status()).text;
    if (after === said || !/No rule is broken|wrong/.test(after)) problems.push(`no report: "${after}"`);
    return verdict(problems, `reports "${after}" and leaves the board alone`);
  },

  async 10(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    const { size, difficulty } = await record();
    const n = poolCount(game, size, difficulty);
    const problems = [];
    const seen = [JSON.stringify(b.puzzle)];
    await single(b, steps[0]);
    for (let i = 2; i <= n + 1; i++) {
      await tapEl('#reset');
      const st = await status();
      const rec = await record();
      const text = JSON.stringify(rec.data.puzzle);
      if (!isEmpty(await state())) problems.push(`reset ${i - 1}: board not empty`);
      if (i <= n) {
        if (!st.text.includes(`Puzzle ${i} of ${n}`)) problems.push(`reset ${i - 1}: status "${st.text}"`);
        if (seen.includes(text)) problems.push(`reset ${i - 1}: a board came back early`);
      } else if (!/repeat/.test(st.text) || !seen.includes(text)) problems.push(`no repeat notice: "${st.text}"`);
      seen.push(text);
    }
    return verdict(problems, `${n} boards in order, then the repeat notice (size ${size} ${difficulty})`);
  },

  async 11(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    await single(b, steps[0]);
    const before = { s: await state(), p: (await record()).data.puzzle };
    await reload();
    const problems = [];
    if ((await js("document.querySelector('#game').value")) !== game) problems.push('reload changed the game');
    if (!same(before.p, (await record()).data.puzzle)) problems.push('reload changed the board');
    if (!same(before.s, await state())) problems.push('reload lost the moves');
    await emulate({ width: viewport.height, height: viewport.width });
    await sleep(300);
    await frames();
    const land = await board();
    const img = await shot(`11-${game}-landscape`);
    const bg = await cssColour('--bg');
    let drawn = 0;
    for (let y = 0; y < Math.min(land.rect.height, viewport.width - land.rect.top - 1); y += 3) {
      for (let x = 0; x < land.rect.width - 1; x += 3) if (far(img.px(land.rect.left + x, land.rect.top + y), bg)) drawn++;
    }
    if (drawn < 20) problems.push('nothing drawn after rotating');
    await emulate(viewport);
    await sleep(300);
    await frames();
    const back = await board();
    await single(back, steps[1]);
    if (same(before.s, await state())) problems.push('no response to touch after rotating');
    return verdict(problems, 'reload keeps game, board and moves; rotate redraws and responds', 'switching apps and back');
  },

  async 12(game) {
    await fresh(game);
    await select('size', await js("[...document.querySelector('#size').options].at(-1).value"));
    const b = await board();
    const cell = game === 'shapes' ? b.layout.cell : b.cell;
    await shot(`12-${game}`);
    return cannot(`thumb accuracy needs a thumb; measured ${b.puzzle.size ?? b.puzzle.width ?? b.puzzle.topology.w} board cells of ${cell.toFixed(1)}px (scripted solve: item 8)`);
  },

  async 13(game) {
    await fresh(game);
    const sizes = await js("[...document.querySelector('#size').options].map(o => Number(o.value))");
    const problems = [];
    let slowest = 0;
    let greyed = 0;
    let loaded = 0;
    for (const size of sizes) {
      await select('size', size);
      const levels = await js("[...document.querySelector('#level').options].map(o => ({ v: o.value, off: o.disabled }))");
      for (const { v, off } of levels) {
        const n = poolCount(game, size, v);
        if (off !== (n === 0)) problems.push(`${size} ${v}: disabled=${off} but the pool has ${n}`);
        if (off) {
          greyed++;
          continue;
        }
        const ms = await js(`new Promise((done) => { const l = document.querySelector('#level'); const t = performance.now();
          l.value = ${JSON.stringify(v)}; l.dispatchEvent(new Event('change'));
          requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - t))); })`);
        slowest = Math.max(slowest, ms);
        loaded++;
        const st = await status();
        if (/no puzzle/i.test(st.text)) problems.push(`${size} ${v}: "${st.text}"`);
      }
    }
    if (slowest > 1000) problems.push(`slowest load ${Math.round(slowest)}ms`);
    return verdict(problems, `${loaded} levels loaded, slowest ${Math.round(slowest)}ms on this desktop CPU, ${greyed} greyed out`);
  },

  async 14(game) {
    await fresh(game);
    const hidden = (id) => js(`document.getElementById('${id}-label').getClientRects().length === 0`);
    const problems = [];
    const want = { bridges: ['grid', 'circles'], pearls: ['grid'], shapes: [], fences: [], lamps: [] }[game];
    for (const id of ['grid', 'circles']) {
      if ((await hidden(id)) === want.includes(id)) problems.push(`${id} toggle ${want.includes(id) ? 'missing' : 'should not show'}`);
    }
    if (!want.length) return verdict(problems, 'no toggles, as designed');
    for (const id of want) {
      const before = await shot();
      await tapEl(`#${id}`);
      if (!(await js(`document.getElementById('${id}').checked`))) problems.push(`${id} did not switch on`);
      if ((await shot()).data.equals(before.data)) problems.push(`${id} drew no change`);
    }
    await reload();
    for (const id of want) {
      if (!(await js(`document.getElementById('${id}').checked`))) problems.push(`${id} not kept after reload`);
    }
    await shot(`14-${game}`);
    return verdict(problems, `${want.join(' and ')} toggle, redraw and survive a reload`);
  },

  async 15(game) {
    await fresh(game);
    await addSpacer();
    const problems = [];
    const open = () => js("document.querySelector('#help').open");
    if (await open()) problems.push('open without a tap');
    for (const scheme of ['light', 'dark']) {
      await media(scheme);
      await tapEl('#help-open');
      if (!(await open())) {
        problems.push(`did not open (${scheme})`);
        continue;
      }
      const text = await js("document.querySelector('#help').textContent");
      const missing = helpLines(game).filter((l) => !text.includes(l));
      if (missing.length) problems.push(`${missing.length} help lines missing`);
      const y = await js('window.scrollY');
      await drag({ x: 10, y: viewport.height - 30 }, { x: 10, y: 80 });
      await drag({ x: viewport.width / 2, y: viewport.height / 2 + 80 }, { x: viewport.width / 2, y: 100 });
      await sleep(300);
      if ((await js('window.scrollY')) !== y) problems.push('the page behind moved');
      const colours = await js(`(() => { const s = getComputedStyle(document.querySelector('#help'));
        return [s.color, s.backgroundColor].map((c) => c.match(/\\d+/g).slice(0, 3).map(Number)); })()`);
      if (contrast(...colours) < 4.5) problems.push(`${scheme} contrast ${contrast(...colours).toFixed(1)}`);
      await shot(`15-${game}-${scheme}`);
      await emulate({ width: viewport.height, height: viewport.width });
      await sleep(200);
      const fit = await js(`(() => { const d = document.querySelector('#help').getBoundingClientRect(), c = document.querySelector('#help-close').getBoundingClientRect();
        return d.left >= 0 && d.right <= innerWidth && d.top >= 0 && d.bottom <= innerHeight + 0.5 && c.top >= 0 && c.bottom <= innerHeight; })()`);
      if (!fit) problems.push(`does not fit when rotated (${scheme})`);
      await emulate(viewport);
      await sleep(200);
      await tapEl('#help-close');
      if (await open()) problems.push('Close did not close it');
    }
    return verdict(problems, 'opens on tap only, text matches, page behind still, Close works, contrast ok light and dark, fits rotated (Chrome only, not iOS)');
  },

  async 16(game) {
    await fresh(game);
    await media('dark', 'reduce');
    await frames();
    const { b, steps } = await setUp();
    await single(b, steps[0]);
    if (game === 'pearls' || game === 'fences') {
      const [p, q] = path(b, steps.at(-1));
      await tap(between(p, q, 0.5));
    }
    if (game === 'lamps') {
      // An x mark too: two taps on a cell the first lamp does not light.
      const { white, sight } = lampsBoardOf(b.puzzle);
      const dark = white.find((c) => c !== steps[0] && !sight.get(steps[0]).includes(c));
      if (!dark) return cannot('no dark cell for an x mark');
      await tap(cellPoint(b, dark));
      await tap(cellPoint(b, dark));
      if ((await state()).marks.length !== 1) throw new Error('could not place an x mark');
    }
    const img = await shot(`16-${game}-dark`);
    const bg = await cssColour('--bg');
    const problems = [];
    const seenBg = img.px(b.rect.left + 1, b.rect.top + 1);
    if (far(seenBg, bg) || lum(seenBg) > 0.1) problems.push('the board did not turn dark');
    const names = { bridges: ['--text', '--bridge'], pearls: ['--ink', '--pearl-white', '--bridge'], shapes: ['--ink'], fences: ['--text', '--ink', '--bridge'], lamps: ['--lamp', '--wall', '--wall-text', '--ink'] }[game];
    // What each colour is drawn on, where that is not the page background.
    const under = game === 'lamps' ? { '--lamp': '--lit', '--wall-text': '--wall' } : {};
    const ratios = [];
    for (const name of names) {
      const c = await cssColour(name);
      const ground = under[name] ? await cssColour(under[name]) : bg;
      const where = under[name] ? under[name].slice(2) : 'the dark background';
      const r = contrast(c, ground);
      ratios.push(`${name.slice(2)} ${r.toFixed(1)}${under[name] ? ` on ${where}` : ''}`);
      if (r < 3) problems.push(`${name} contrast ${r.toFixed(1)} on ${where}`);
      // Lit spheres are shaded, so only flat colours are looked for on screen.
      if (name !== '--pearl-white' && countColour(img, b.rect, c) < 5) problems.push(`${name} colour is not on screen`);
    }
    const anim = await js("({ n: document.getAnimations().length, t: [...document.querySelectorAll('*')].filter(e => parseFloat(getComputedStyle(e).transitionDuration) > 0).length })");
    await sleep(500);
    if (anim.n || anim.t) problems.push(`${anim.n} animations, ${anim.t} transitions with reduced motion`);
    if (!(await shot()).data.equals(img.data)) problems.push('the screen changed while idle');
    if (game === 'lamps') ratios.push(`(lit on background only ${contrast(await cssColour('--lit'), bg).toFixed(1)}, not judged)`);
    return verdict(problems, `contrast ${ratios.join(', ')}; nothing animates`);
  },

  async 17(game) {
    await fresh(game);
    await send('Accessibility.enable');
    const tree = async () => (await send('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored);
    const problems = [];
    let nodes = await tree();
    const named = nodes.filter((n) => /combobox|popupbutton/i.test(n.role?.value)).map((n) => n.name?.value);
    for (const want of ['Game', 'Size', 'Level']) if (!named.includes(want)) problems.push(`no list named ${want} (saw ${named})`);
    const live = await js("(() => { const s = document.querySelector('#status'); return [s.getAttribute('role'), s.getAttribute('aria-live')]; })()");
    if (!same(live, ['status', 'polite'])) problems.push(`status line is not a polite live region (${live})`);
    const { b, steps } = await setUp();
    const said = (await status()).text;
    await single(b, steps[0]);
    if ((await status()).text === said) problems.push('status text did not change after a move');
    await tapEl('#help-open');
    nodes = await tree();
    if (!nodes.some((n) => n.role?.value === 'dialog' && /How to play/.test(n.name?.value ?? ''))) problems.push('help is not a named dialog');
    await tapEl('#help-close');
    const focus = await js('document.activeElement?.id');
    if (focus !== 'help-open') problems.push(`focus went to "${focus}", not "?"`);
    return verdict(problems, 'names, live status, named dialog, focus back to "?"', 'what a screen reader actually says');
  },

  async 18(game) {
    if (game !== 'shapes') return null;
    await fresh(game);
    const { b, steps } = await setUp();
    const { cell, board: area } = b.layout;
    const problems = [];
    const [piece, x, y] = steps[0];
    const from = trayPoint(b, piece);
    const exact = shapeTarget(b, piece, x, y);
    // A third of a square off, so the floating piece and the preview can be told apart.
    const off = { x: exact.x + cell * 0.35, y: exact.y + cell * 0.35 };
    const idle = await shot();
    await touch('touchStart', [at(from)]);
    await moveTo(from, off);
    const held = await shot('18-shapes-drag');
    await touch('touchCancel', []);
    await frames();
    // Lowest changed row near the finger, on the board side of it: the floating piece.
    let low = -1;
    const w = shapeOf(b.puzzle.pieces[piece]).w * cell;
    for (let py = b.rect.top; py < Math.min(off.y + 20, viewport.height - 1); py++) {
      for (let px = Math.max(0, off.x - w / 2); px < Math.min(viewport.width - 1, off.x + w / 2); px += 2) {
        const inTray = py - b.rect.top > area.y + area.side + 2;
        if (!inTray && far(held.px(px, py), idle.px(px, py))) low = py;
      }
    }
    if (low < 0) problems.push('no floating piece seen during the drag');
    else if (off.y - low < 20) problems.push(`floating piece reaches ${Math.round(off.y - low)}px from the finger`);
    // The preview is where the piece would snap, a strip the floating piece has left.
    const [cx, cy] = shapeOf(b.puzzle.pieces[piece]).cells.toSorted((p, q) => p[0] - q[0] || p[1] - q[1])[0];
    const probe = b.shift({ x: area.x + (x + cx) * cell + cell * 0.2, y: area.y + (y + cy) * cell + cell * 0.55 });
    const colour = await cssColour(`--piece-${(piece % 6) + 1}`);
    const ground = idle.px(probe.x, probe.y);
    const seen = held.px(probe.x, probe.y);
    if (!(far(seen, ground) && far(seen, colour))) problems.push('no faint preview where the piece would land');
    // Misfit: the second piece dropped on the first.
    await single(b, steps[0]);
    const before = await state();
    await drag(trayPoint(b, steps[1][0]), shapeTarget(b, steps[1][0], x, y));
    if (!same(await state(), before)) problems.push('a misfit did not go back to the tray');
    // Touching pieces: the line between two of them differs in lightness from both.
    for (const step of steps.slice(1)) await single(b, step);
    const full = await shot('18-shapes-full');
    const owner = new Map();
    for (const [p, ox, oy] of steps) for (const [dx, dy] of shapeOf(b.puzzle.pieces[p]).cells) owner.set(`${ox + dx},${oy + dy}`, p);
    let borders = 0;
    let weak = 0;
    for (const [key, p] of owner) {
      const [gx, gy] = key.split(',').map(Number);
      if (!owner.has(`${gx + 1},${gy}`) || owner.get(`${gx + 1},${gy}`) === p) continue;
      const mid = b.shift({ x: area.x + (gx + 1) * cell, y: area.y + (gy + 0.5) * cell });
      const centre = full.px(mid.x - cell / 2, mid.y);
      borders++;
      if (contrast(full.px(mid.x - 1, mid.y), centre) < 1.5) weak++;
    }
    if (!borders) return cannot('no touching pieces found');
    if (weak) problems.push(`${weak} of ${borders} shared edges have no visible outline`);
    return verdict(problems, `floating piece ends ${Math.round(off.y - low)}px above the finger, faint preview, misfit returns, ${borders} shared edges outlined`);
  },

  // Time and moves per solved board (docs/stats_plan.md): solve a board by touch,
  // with a Clear and an Undo part-way, then find its record, the line in the
  // status, and the row in Help.
  async 21(game) {
    await fresh(game);
    const { b, steps } = await setUp();
    // One committed move per drag or tap; a Bridges double bridge is two drags.
    const expected = steps.reduce((n, step) => n + (game === 'bridges' ? step.count : 1), 0);
    const todo = plantedSkip ? steps.slice(1) : steps;
    for (let i = 0; i < todo.length; i++) {
      await play(b, todo[i]);
      if (i === 0) {
        // Clear and Undo after the first step: two button presses, and no move.
        await tapEl('#clear');
        await tapEl('#undo');
        await js('window.scrollTo(0, 0)');
      }
    }
    const problems = [];
    const st = await status();
    const stored = await js("JSON.parse(localStorage.getItem('puzzles.stats.v1.results') ?? '[]')");
    if (stored.length !== 1) return verdict([`${stored.length} records after one solve, expected 1`], '');
    const [rec] = stored;
    if (rec.game !== game) problems.push(`record is for "${rec.game}"`);
    if (rec.moves !== expected) problems.push(`record has ${rec.moves} moves, the solve took ${expected}`);
    if (rec.buttons !== 2) problems.push(`record has ${rec.buttons} button presses, expected 2 (Clear, Undo)`);
    if (!(rec.ms > 0 && rec.ms < 600000)) problems.push(`record time ${rec.ms} ms is not plausible`);
    if (!/First solve of this board/.test(st.text) || !new RegExp(`${expected} moves?\\.`).test(st.text)) problems.push(`status does not give time and moves: "${st.text}"`);
    await tapEl('#help-open');
    const help = await js("document.querySelector('#help-body').textContent");
    if (!/Board 1: first solve .*solved 1 time\./.test(help)) problems.push('My results in Help has no row for the board');
    await tapEl('#help-close');
    // A reload keeps the record.
    await reload();
    const kept = await js("JSON.parse(localStorage.getItem('puzzles.stats.v1.results') ?? '[]').length");
    if (kept !== 1) problems.push(`${kept} records after a reload`);
    return verdict(problems, `solved by touch in ${expected} moves; one record with ${expected} moves and 2 button presses (Clear and Undo are not moves), shown in the status line and in Help, kept over a reload`);
  },
};

// Lamps item 7: the three wrong positions, each looked for on screen as a shape.
async function lampsRules(b) {
  const problems = [];
  const { white, walls, sight, beside } = lampsBoardOf(b.puzzle);
  const colour = async (name) => cssColour(name);
  const close = (a, c) => !far(a, c);
  // A point at (dx, dy) cells from a cell centre.
  const pixel = (img, id, dx, dy) => {
    const [x, y] = xy(id);
    const p = b.point(x + dx, y + dy);
    return img.px(p.x, p.y);
  };
  const says = async (words) => {
    const st = await status();
    if (st.state !== 'invalid' || !st.text.includes(words)) problems.push(`status: "${st.text}" (${st.state})`);
  };
  const clear = async () => {
    await tapEl('#clear');
    await js('window.scrollTo(0, 0)');
    if (!isEmpty(await state())) throw new Error('could not empty the board');
  };
  const bad = await colour('--bad');

  // Two lamps in sight of each other: a ring round each.
  const first = white.find((c) => sight.get(c).length);
  if (!first) return cannot('no two white cells in sight of each other');
  await tap(cellPoint(b, first));
  const before = pixel(await shot(), first, 0.42, 0);
  await tap(cellPoint(b, sight.get(first)[0]));
  await says('two lamps light each other');
  const ringed = pixel(await shot('07-lamps-clash'), first, 0.42, 0);
  if (close(before, bad) || !close(ringed, bad)) problems.push('no ring round a lamp that lights another');

  // Too many lamps beside a number: a frame, an underline, and an outline that
  // differs in brightness from the wall and from the frame.
  const over = [...walls].find(([cell, n]) => n !== null && beside.get(cell).length > n);
  if (!over) return cannot('no wall on this board can get too many lamps');
  const [wall, n] = over;
  await clear();
  for (const cell of beside.get(wall).slice(0, n + 1)) await tap(cellPoint(b, cell));
  await says('a number has too many lamps beside it');
  const img = await shot('07-lamps-number');
  const [frame, outline] = BAD_WALL_FRAMES;
  // Sampled on the left side, level with the number's centre.
  const onFrame = pixel(img, wall, -frame.half, 0);
  const onOutline = pixel(img, wall, -(outline?.half ?? 0.355), 0);
  const onWall = pixel(img, wall, -0.27, 0);
  if (!close(onFrame, bad)) problems.push('no frame round the wrong number');
  if (!close(pixel(img, wall, 0, 0.27), await colour('--wall-text'))) problems.push('no underline under the wrong number');
  const ratios = [contrast(onOutline, onWall), contrast(onOutline, onFrame)];
  if (ratios.some((r) => r < 3)) {
    problems.push(`the mark on the wrong number does not stand out by brightness (${ratios.map((r) => r.toFixed(1))} to wall and frame)`);
  }

  // The same mark in the dark theme.
  await media('dark');
  await sleep(100);
  const night = await shot('07-lamps-number-dark');
  const darkRatios = [
    contrast(pixel(night, wall, -(outline?.half ?? 0.355), 0), pixel(night, wall, -0.27, 0)),
    contrast(pixel(night, wall, -(outline?.half ?? 0.355), 0), pixel(night, wall, -frame.half, 0)),
  ];
  if (darkRatios.some((r) => r < 3)) {
    problems.push(`dark theme: the mark on the wrong number does not stand out by brightness (${darkRatios.map((r) => r.toFixed(1))} to wall and frame)`);
  }
  await media();
  await sleep(100);

  // A dark cell nothing can light: a hollow square. The rule checker picks the
  // fewest lamps (up to three, none in sight of another) that leave such a cell,
  // preferring a position where that is the only broken rule. The status line
  // names only the first broken rule in this order, so expect that one.
  const reasons = [
    ['clash', 'two lamps light each other'],
    ['clue-exceeded', 'a number has too many lamps beside it'],
    ['clue-short', 'a number can no longer get enough lamps'],
    ['unlightable', 'a dark cell can no longer be lit'],
  ];
  let found = null;
  const better = (a) => !found || (a.only !== found.only ? a.only : a.lamps.length < found.lamps.length);
  const search = (lamps, from) => {
    const fatal = checkLamps(b.puzzle, lamps).violations.filter((v) => v.fatal);
    const hit = fatal.find((v) => v.kind === 'unlightable');
    if (hit) {
      const candidate = {
        lamps: [...lamps],
        cell: hit.cells[0],
        only: fatal.every((v) => v.kind === 'unlightable'),
        reason: reasons.find(([kind]) => fatal.some((v) => v.kind === kind))[1],
      };
      if (better(candidate)) found = candidate;
      return;
    }
    if (lamps.length === 3) return;
    for (let i = from; i < white.length; i++) {
      if (lamps.some((c) => sight.get(c).includes(white[i]))) continue;
      search([...lamps, white[i]], i + 1);
    }
  };
  search([], 0);
  if (found) {
    await clear();
    for (const cell of found.lamps) await tap(cellPoint(b, cell));
    await says(found.reason);
    const after = await shot('07-lamps-stuck');
    if (!close(pixel(after, found.cell, -0.25, 0), bad)) problems.push('no hollow square on a cell nothing can light');
  }
  return verdict(
    problems,
    `ring on clashing lamps; frame, underline and outline (${ratios.map((r) => r.toFixed(1)).join(' and ')}:1 to wall and frame, ${darkRatios.map((r) => r.toFixed(1)).join(' and ')}:1 in the dark theme) on a wrong number; status says why${found ? `; hollow square on a cell nothing can light (status there: "${found.reason}")` : ''}`,
    found ? '' : 'the hollow square on a cell nothing can light (no position found on this board)',
  );
}

// ---- planted faults: each must turn its item away from PASS ------------------
let plantedSkip = false;
const inPage = (code) => () => (plant = code);
const FAULTS = [
  { item: 1, game: 'bridges', what: 'a button shrunk to 30px', arm: inPage("document.querySelector('#undo').style.cssText = 'min-height:30px;height:30px'") },
  { item: 3, game: 'pearls', what: 'board touch-action set to auto', arm: inPage("document.querySelector('#board').style.touchAction = 'auto'") },
  { item: 5, game: 'fences', what: 'the second finger hidden from the game', arm: inPage("document.addEventListener('pointerdown', (e) => { if (!e.isPrimary) e.stopImmediatePropagation(); }, true)") },
  { item: 7, game: 'shapes', what: 'status line frozen', arm: inPage("Object.defineProperty(document.querySelector('#status'), 'textContent', { set() {}, get: () => 'frozen' })") },
  { item: 8, game: 'bridges', what: 'one solution step left out', arm: () => (plantedSkip = true) },
  { item: 15, game: 'shapes', what: 'Close button dead', arm: inPage("document.querySelector('#help-close').addEventListener('click', (e) => e.stopImmediatePropagation(), true); document.querySelector('#help').close = () => {}") },
  { item: 16, game: 'pearls', what: 'dark ink painted the background colour', arm: inPage("document.head.insertAdjacentHTML('beforeend', '<style>:root{--ink:#16181c !important}</style>')") },
  { item: 4, game: 'lamps', what: 'the second and later taps swallowed', arm: inPage("let n = 0; document.addEventListener('pointerdown', (e) => { if (e.target.id === 'board' && ++n > 1) e.stopImmediatePropagation(); }, true)") },
  { item: 8, game: 'lamps', what: 'one solution step left out', arm: () => (plantedSkip = true) },
  { item: 16, game: 'lamps', what: 'dark walls painted the background colour', arm: inPage("document.head.insertAdjacentHTML('beforeend', '<style>:root{--wall:#16181c !important}</style>')") },
  { item: 17, game: 'bridges', what: 'the Size list loses its name', arm: inPage("document.querySelector('#size').parentElement.querySelector('.name').remove()") },
  { item: 21, game: 'pearls', what: 'the record is never stored', arm: inPage("const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'puzzles.stats.v1.results') return undefined; return put.call(this, k, v); }") },
  { item: 21, game: 'bridges', what: 'one solution step left out', arm: () => (plantedSkip = true) },
];

async function runCheck(item, game) {
  const errorsBefore = pageErrors.length;
  try {
    const r = await checks[item](game);
    if (r && r.v === P && pageErrors.length > errorsBefore) return { v: F, note: `page error: ${pageErrors.at(-1)}` };
    return r;
  } catch (err) {
    return cannot(`the check could not run: ${err.message.split('\n')[0]}`);
  }
}

async function main() {
  if (opts.falsify && opts.only) {
    const unplanted = opts.only.filter((n) => !FAULTS.some((f) => f.item === n));
    if (unplanted.length) {
      console.error(`--falsify: no planted fault for item ${unplanted.join(', ')} (items with one: ${[...new Set(FAULTS.map((f) => f.item))].join(', ')})`);
      return 2;
    }
  }
  if (opts.shots) await mkdir(opts.shots, { recursive: true });
  await launch();
  console.log(`${(await send('Browser.getVersion')).product} against ${opts.url}`);
  if (opts.falsify) {
    let stayedGreen = 0;
    for (const fault of FAULTS.filter((f) => !opts.only || opts.only.includes(f.item))) {
      plant = null;
      plantedSkip = false;
      const clean = await runCheck(fault.item, fault.game);
      fault.arm();
      const broken = await runCheck(fault.item, fault.game);
      const red = broken.v === F;
      if (!red) stayedGreen++;
      console.log(`item ${fault.item} ${fault.game}: without fault ${clean.v}; with ${fault.what}: ${broken.v} (${broken.note}) -> ${red ? 'went red' : 'DID NOT GO RED'}`);
    }
    return stayedGreen ? 1 : 0;
  }
  const items = opts.only ?? Object.keys(checks).map(Number);
  const results = [];
  for (const vp of VIEWPORTS) {
    viewport = vp;
    for (const item of items) {
      for (const game of GAMES) {
        const r = await runCheck(item, game);
        if (!r) continue;
        results.push({ item, game, vp: `${vp.width}x${vp.height}`, ...r });
        console.log(`${vp.width}x${vp.height} item ${item} ${game}: ${r.v} - ${r.note}`);
      }
    }
  }
  console.log('\nitem | worst verdict over games and both screen sizes');
  for (const item of items) {
    const all = results.filter((r) => r.item === item);
    const worst = all.some((r) => r.v === F) ? F : all.some((r) => r.v === C) || !all.length ? C : P;
    console.log(`${item} | ${worst}`);
  }
  if (results.some((r) => r.v === F)) return 1;
  return results.some((r) => r.v === C) ? 3 : 0;
}

let code = 3;
try {
  code = await main();
} catch (err) {
  console.error(`CANNOT-TELL: the run failed: ${err.stack}`);
} finally {
  await cleanup();
}
process.exit(code);
