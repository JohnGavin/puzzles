// Checks the built app (dist/) as an installable, offline web app, in headless
// Chrome with a throwaway profile. It serves dist/ itself, below /puzzles/ like
// GitHub Pages: a real 404 for a missing file and Cache-Control: max-age=600.
// It drives Chrome through the browser-level DevTools socket, so closing the
// last page does not end the session. Only Node built-ins are used.
//
//   npm run build && node tools/offline_check.mjs [--dist DIR]
//   CHROME=/path/to/chrome overrides the browser (default: macOS Google Chrome).
//
// Checks (each reports PASS or FAIL on its own):
//   1 installability  Page.getInstallabilityErrors is empty
//   2 precache        the Cache Storage keys equal the precache list in dist/
//   3 no network      an online reload sends no request for the document, and
//                     the navigation was handled by the worker (workerStart > 0)
//   4 offline         with the server stopped, a reload shows all five games
//                     drawn, and a move made before the reload is still there
//   5 update          a rebuild with one changed file installs in the
//                     background, takes over after every page is closed, and
//                     the old cache is gone
//   6 kill switch     with the normal build installed, a build made with
//                     PWA_KILL_SWITCH=1 (served from the same origin) removes
//                     the registration and every puzzles-* cache, reloads the
//                     page a bounded number of times (no loop), and the page
//                     still draws online with no worker. It runs every time.
// When PWA_KILL_SWITCH=1 is set (a real kill deploy: dist/ is the kill build)
// checks 1 to 5 are skipped, and the output says so; only check 6 runs, with a
// normal build made on the spot as the build that is installed first.
// Exit: 0 all PASS; 1 some FAIL; 2 usage; 3 the run itself failed (no verdict).

import http from 'node:http';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePng } from './png.mjs';
import { KILL_ENV, fillWorker, hashFiles, killSwitchOn } from './vite_pwa_plugin.mjs';
import { viewMetrics, gridToPoint } from '../src/core/view.js';
import { boardOf as lampsBoardOf } from '../src/core/lamps/format.js';

const GAMES = ['bridges', 'pearls', 'shapes', 'fences', 'lamps'];
const BASE_PATH = '/puzzles/';
const VIEWPORT = { width: 390, height: 844 };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.png': 'image/png',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- arguments ---------------------------------------------------------------
let dist = resolve(fileURLToPath(new URL('../dist/', import.meta.url)));
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--dist' && argv[i + 1]) dist = resolve(argv[++i]);
  else {
    console.error('usage: node tools/offline_check.mjs [--dist DIR]');
    process.exit(2);
  }
}

// ---- a server that behaves like GitHub Pages ---------------------------------
const site = { root: dist, hits: [], server: null, port: 0 };

function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  site.hits.push(url.pathname);
  const miss = () => {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  };
  if (!url.pathname.startsWith(BASE_PATH)) return miss();
  const rel = decodeURIComponent(url.pathname.slice(BASE_PATH.length)) || 'index.html';
  const file = resolve(site.root, rel);
  if (!file.startsWith(site.root + sep)) return miss();
  readFile(file).then(
    (body) => {
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'max-age=600',
        'content-length': body.length,
      });
      res.end(body);
    },
    miss,
  );
}

async function startServer() {
  site.server = http.createServer(handler);
  await new Promise((resolveListen, reject) => {
    site.server.once('error', reject);
    site.server.listen(site.port, '127.0.0.1', resolveListen);
  });
  site.port = site.server.address().port; // the same port for every later start
}
async function stopServer() {
  const server = site.server;
  site.server = null;
  if (!server) return;
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
}
const pageUrl = () => `http://127.0.0.1:${site.port}${BASE_PATH}`;

// ---- Chrome over the browser-level DevTools socket ---------------------------
let chrome = null;
let profile = null;
let ws = null;
let nextId = 0;
const pending = new Map();
const pageErrors = [];
let mainFrameNavigations = 0; // every committed navigation of a top frame, on any page

function killChrome() {
  if (chrome && chrome.exitCode === null) {
    try {
      process.kill(-chrome.pid, 'SIGKILL');
    } catch {
      chrome.kill('SIGKILL');
    }
  }
}
process.on('exit', killChrome);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));

function send(method, params = {}, sessionId, timeout = 20000) {
  const id = ++nextId;
  return new Promise((resolveSend, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method} timed out`));
    }, timeout);
    pending.set(id, { resolve: resolveSend, reject, timer, method });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}

async function launch() {
  const bin = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  profile = await mkdtemp(join(tmpdir(), 'offline-check-'));
  const flags = [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
  ];
  if (process.env.CI) flags.push('--no-sandbox'); // runner images restrict user namespaces
  chrome = spawn(bin, [...flags, 'about:blank'], { stdio: 'ignore', detached: true });
  let failed = null;
  chrome.on('error', (e) => (failed = e));
  let port = null;
  for (let i = 0; i < 150 && !port; i++) {
    if (failed) throw new Error(`cannot start Chrome (${bin}): ${failed.message}`);
    await sleep(100);
    try {
      port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
    } catch {
      // not written yet
    }
  }
  if (!port) throw new Error('Chrome did not report a DevTools port');
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => {
    ws.onopen = resolveOpen;
    ws.onerror = () => reject(new Error('DevTools socket failed'));
  });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.method === 'Page.frameNavigated' && !msg.params.frame.parentId) mainFrameNavigations++;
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
}

// ---- pages -------------------------------------------------------------------
async function pages() {
  return (await send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page');
}

// A new page, attached, at the viewport of a phone.
async function openPage() {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params, timeout) => send(method, params, sessionId, timeout);
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, deviceScaleFactor: 1, mobile: true });
  await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const page = {
    targetId,
    s,
    async js(expression, timeout) {
      const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeout);
      if (r.exceptionDetails) throw new Error(`page script failed: ${r.exceptionDetails.exception?.description}`);
      return r.result.value;
    },
    async frames() {
      await page.js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    },
    // True when the app has drawn its controls (also after a reload).
    async ready(ms = 15000) {
      for (let waited = 0; waited < ms; waited += 150) {
        const ok = await page
          .js("document.readyState === 'complete' && !!document.querySelector('#status')?.textContent && document.querySelector('#game').options.length > 0")
          .catch(() => false);
        if (ok) {
          await page.frames();
          return true;
        }
        await sleep(150);
      }
      return false;
    },
    async navigate(url = pageUrl()) {
      await s('Page.navigate', { url });
      await sleep(200);
      return page.ready();
    },
    async reload() {
      await s('Page.reload', { ignoreCache: false });
      await sleep(200);
      return page.ready();
    },
    async touchTap(p) {
      await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.frames();
    },
    async shot() {
      await page.frames();
      await sleep(60);
      return decodePng(Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    },
  };
  return page;
}

async function closeAllPages() {
  for (const t of await pages()) await send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
  for (let i = 0; i < 20 && (await pages()).length; i++) await sleep(100);
}

// What the worker must store: every file in dist/ except sw.js. Listed here on its
// own, not with the build plugin's function, so that a fault in that function shows.
async function walk(dir, rel = '') {
  const out = [];
  for (const e of await readdir(join(dir, rel), { withFileTypes: true })) {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await walk(dir, path)));
    else if (path !== 'sw.js') out.push(path);
  }
  return out.sort();
}
async function expectedPrecache(dir) {
  const files = await walk(dir);
  return { files, hash: await hashFiles(dir, files) };
}

// ---- the checks --------------------------------------------------------------
const pass = (note) => ({ ok: true, note });
const fail = (note) => ({ ok: false, note });
const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Waits (in the page) until a worker controls it, or says why not.
const controlled = (page) =>
  page.js(
    `(async () => {
      const ready = await Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 10000))]);
      if (!ready) return 'no worker became active';
      for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100));
      return navigator.serviceWorker.controller ? 'ok' : 'a worker is active but does not control the page';
    })()`,
    30000,
  );

async function installability(page) {
  let errors = [];
  for (let i = 0; i < 20; i++) {
    errors = (await page.s('Page.getInstallabilityErrors')).installabilityErrors.map((e) => e.errorId);
    if (!errors.length) return pass('Page.getInstallabilityErrors is []');
    await sleep(250);
  }
  return fail(`Page.getInstallabilityErrors: ${errors.join(', ')}`);
}

async function precacheCheck(page, expected) {
  const state = await controlled(page);
  if (state !== 'ok') return fail(state);
  const built = await readFile(join(dist, 'sw.js'), 'utf8');
  const builtHash = /const HASH = "([0-9a-f]+)"/.exec(built)?.[1];
  const builtFiles = JSON.parse(/const FILES = (\[.*\]);/.exec(built)?.[1] ?? 'null');
  if (builtHash !== expected.hash || !builtFiles || !sameSet(builtFiles, expected.files)) {
    return fail(`dist/sw.js lists ${builtFiles?.length ?? 'no'} files with hash ${builtHash}; dist/ holds ${expected.files.length} files with hash ${expected.hash}`);
  }
  const got = await page.js(
    `(async () => { const names = await caches.keys(); const urls = {};
      for (const n of names) urls[n] = (await (await caches.open(n)).keys()).map((r) => r.url);
      return urls; })()`,
  );
  const names = Object.keys(got);
  if (!sameSet(names, [`puzzles-${expected.hash}`])) return fail(`cache names are ${JSON.stringify(names)}, expected ["puzzles-${expected.hash}"]`);
  const want = expected.files.map((f) => new URL(f, pageUrl()).href);
  const have = got[names[0]];
  const missing = want.filter((u) => !have.includes(u));
  const extra = have.filter((u) => !want.includes(u));
  if (missing.length || extra.length) return fail(`cache differs from the list: missing ${missing.join(', ') || 'none'}; extra ${extra.join(', ') || 'none'}`);
  return pass(`${have.length} files cached under puzzles-${expected.hash}, equal to the list in dist/`);
}

async function noNetwork(page) {
  site.hits.length = 0;
  if (!(await page.reload())) return fail('the page did not come back after a reload');
  const entry = await page.js("(() => { const n = performance.getEntriesByType('navigation')[0]; return { type: n.type, workerStart: n.workerStart }; })()");
  const documentHits = site.hits.filter((p) => p === BASE_PATH || p === `${BASE_PATH}index.html`);
  const problems = [];
  if (documentHits.length) problems.push(`the server saw ${documentHits.length} request(s) for the document (${documentHits.join(', ')})`);
  if (!(entry.workerStart > 0)) problems.push(`workerStart is ${entry.workerStart}: the worker did not handle the navigation`);
  if (problems.length) return fail(problems.join('; '));
  return pass(`reload sent no document request (the server saw ${site.hits.length} other: ${[...new Set(site.hits)].join(', ') || 'none'}); workerStart ${entry.workerStart.toFixed(1)} ms`);
}

// ---- a move, and the games drawn ---------------------------------------------
const lampsKey = (page) =>
  page.js("(() => { const s = document.querySelector('#size').value, d = document.querySelector('#level').value; return 'lamps.v1.level.' + s + '.' + d; })()");

async function selectGame(page, id) {
  const ok = await page.js(`(() => { const e = document.getElementById('game'); e.value = ${JSON.stringify(id)};
    e.dispatchEvent(new Event('change', { bubbles: true })); return e.value === ${JSON.stringify(id)}; })()`);
  if (!ok) throw new Error(`cannot choose ${id} in the Game list`);
  await page.frames();
}

// One tap on a white cell of the Lamps board puts a lamp there. Returns the saved lamps.
async function makeLampsMove(page) {
  await selectGame(page, 'lamps');
  const key = await lampsKey(page);
  const record = JSON.parse(await page.js(`localStorage.getItem(${JSON.stringify(key)})`));
  const { puzzle } = record;
  const cell = lampsBoardOf(puzzle).white[0];
  const rect = await page.js("(() => { window.scrollTo(0, 0); const r = document.querySelector('#board').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()");
  const m = viewMetrics(puzzle.width, puzzle.height, rect.width, rect.height);
  const [x, y] = cell.split(',').map(Number);
  const p = gridToPoint(m, x, y);
  await page.touchTap({ x: rect.left + p.x, y: rect.top + p.y });
  const after = JSON.parse(await page.js(`localStorage.getItem(${JSON.stringify(key)})`));
  if (after.lamps.length !== 1) throw new Error(`the setup tap did not place a lamp (${JSON.stringify(after.lamps)})`);
  return { key, lamps: after.lamps };
}

// Pixels of the board that differ from the page background.
async function drawnPixels(page) {
  const rect = await page.js("(() => { window.scrollTo(0, 0); const r = document.querySelector('#board').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()");
  const bgText = await page.js("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()");
  const bg = [1, 3, 5].map((i) => parseInt(bgText.slice(i, i + 2), 16));
  const img = await page.shot();
  let n = 0;
  const y1 = Math.min(img.height - 1, Math.floor(rect.top + rect.height));
  const x1 = Math.min(img.width - 1, Math.floor(rect.left + rect.width));
  for (let y = Math.max(0, Math.ceil(rect.top)); y < y1; y++) {
    for (let x = Math.max(0, Math.ceil(rect.left)); x < x1; x++) {
      const i = (y * img.width + x) * img.bpp;
      if (Math.abs(img.data[i] - bg[0]) + Math.abs(img.data[i + 1] - bg[1]) + Math.abs(img.data[i + 2] - bg[2]) > 30) n++;
    }
  }
  return n;
}

async function offline(page, move) {
  // The server sends max-age=600, so the browser's HTTP cache could answer for a
  // file the worker did not store. Empty it and keep it off, so that only the
  // worker's own cache can answer.
  await page.s('Network.enable');
  await page.s('Network.clearBrowserCache');
  await page.s('Network.setCacheDisabled', { cacheDisabled: true });
  await stopServer();
  const back = await page.reload();
  await page.s('Network.setCacheDisabled', { cacheDisabled: false });
  if (!back) return fail('with the server stopped (HTTP cache emptied), the page did not come back after a reload');
  const problems = [];
  const game = await page.js("document.querySelector('#game').value");
  if (game !== 'lamps') problems.push(`reload changed the game to ${game}`);
  const saved = JSON.parse((await page.js(`localStorage.getItem(${JSON.stringify(move.key)})`)) ?? 'null');
  if (JSON.stringify(saved?.lamps) !== JSON.stringify(move.lamps)) problems.push(`the move made before the reload is gone (${JSON.stringify(saved?.lamps)})`);
  const counts = [];
  for (const id of GAMES) {
    await selectGame(page, id);
    const n = await drawnPixels(page);
    counts.push(`${id} ${n}`);
    if (n < 300) problems.push(`${id} board looks blank (${n} drawn pixels)`);
  }
  if (problems.length) return fail(problems.join('; '));
  return pass(`server stopped; reload ok; the lamp placed before is still there; drawn pixels: ${counts.join(', ')}`);
}

// ---- the update --------------------------------------------------------------
// A rebuild with one changed file, made from dist/ with the code that builds sw.js.
async function rebuild() {
  const dir = await mkdtemp(join(tmpdir(), 'offline-check-b-'));
  await cp(dist, dir, { recursive: true });
  const js = (await readdir(join(dir, 'assets'))).find((f) => f.endsWith('.js'));
  if (!js) throw new Error('dist/assets has no .js file');
  const file = join(dir, 'assets', js);
  await writeFile(file, `${await readFile(file, 'utf8')}\n;window.__rebuilt = 1;\n`);
  const next = await expectedPrecache(dir);
  const template = await readFile(new URL('../src/sw/sw.js', import.meta.url), 'utf8');
  await writeFile(join(dir, 'sw.js'), fillWorker(template, next.files, next.hash));
  return { dir, ...next };
}

async function update(page, current, next) {
  site.root = next.dir;
  await startServer();
  let p = page;
  if (!(await p.reload())) return fail('the page did not come back online with the rebuilt site');
  const waiting = () => p.js("navigator.serviceWorker.getRegistration().then((r) => !!r?.waiting)");
  let found = false;
  for (let i = 0; i < 40 && !found; i++) {
    found = await waiting();
    if (!found) await sleep(250);
  }
  let how = 'by the reload';
  if (!found) {
    // A browser may skip the check on a navigation; ask it directly, and say so.
    await p.js('navigator.serviceWorker.getRegistration().then((r) => r.update())').catch(() => {});
    for (let i = 0; i < 40 && !found; i++) {
      found = await waiting();
      if (!found) await sleep(250);
    }
    how = 'by an explicit update()';
  }
  if (!found) return fail('the rebuilt worker never reached the waiting state');
  if ((await p.js('window.__rebuilt')) === 1) return fail('the new version took over while the app was still open (no skipWaiting expected)');
  const during = await p.js('caches.keys()');
  await closeAllPages();
  await sleep(1000);
  p = await openPage();
  await p.s('Page.navigate', { url: pageUrl() });
  await sleep(300);
  let names = [];
  for (let i = 0; i < 40; i++) {
    names = await p.js('caches.keys()').catch(() => []);
    if (sameSet(names, [`puzzles-${next.hash}`])) break;
    await sleep(250);
  }
  if (!sameSet(names, [`puzzles-${next.hash}`])) {
    return fail(`after closing every page and relaunching, the caches are ${JSON.stringify(names)}, expected only ["puzzles-${next.hash}"] (while open: ${JSON.stringify(during)})`);
  }
  if (!(await p.reload())) return fail('the page did not come back after the update');
  if ((await p.js('window.__rebuilt')) !== 1) return fail('the new cache is there but the page still runs the old file');
  return pass(`update found ${how}; installed in the background while the old version ran (caches then ${JSON.stringify(during)}); after every page closed the new version runs and only puzzles-${next.hash} remains (old was puzzles-${current.hash})`);
}

// ---- the kill switch ---------------------------------------------------------
const repo = fileURLToPath(new URL('..', import.meta.url));

// A real build with the switch on or off, into a folder of its own.
async function buildTo(kill) {
  const dir = await mkdtemp(join(tmpdir(), kill ? 'offline-check-kill-' : 'offline-check-normal-'));
  const vite = join(repo, 'node_modules/vite/bin/vite.js');
  const env = { ...process.env, [KILL_ENV]: kill ? '1' : '0' };
  await new Promise((done, reject) => {
    const child = spawn(process.execPath, [vite, 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { cwd: repo, env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? done() : reject(new Error(`vite build (kill ${kill}) exited ${code}: ${err.trim().split('\n')[0]}`))));
  });
  return dir;
}

const BOUND = 3; // navigations allowed after the kill build is served: the reload, the worker's reload, one spare

// State of the origin as seen from a page: registrations, a controller, caches.
const originState = (page) =>
  page.js(`(async () => ({
    registrations: (await navigator.serviceWorker.getRegistrations()).length,
    controlled: !!navigator.serviceWorker.controller,
    caches: await caches.keys(),
  }))()`, 4000); // short: a page that is being reloaded must not hold the check up

async function killCheck(normalDir, killDir) {
  await closeAllPages();
  let page = await openPage();
  // Start clean: the origin may hold a worker from an earlier check.
  site.root = normalDir;
  if (!site.server) await startServer();
  if (!(await page.navigate())) return fail('the normal build did not load online');
  await page.js(`(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k); })()`);
  await page.navigate(); // no worker now: a fresh page, which registers the normal worker
  const first = await controlled(page);
  if (first !== 'ok') return fail(`the normal build did not get a worker: ${first}`);
  const before = await originState(page);
  if (before.registrations !== 1 || !before.caches.some((k) => k.startsWith('puzzles-'))) {
    return fail(`before the kill build the origin holds ${before.registrations} registration(s) and caches ${JSON.stringify(before.caches)}, expected 1 and a puzzles-* cache`);
  }
  // Serve the kill build and open the page the way a user does: a reload while online.
  site.root = killDir;
  const navBefore = mainFrameNavigations;
  try {
    return await observeKill(page, navBefore);
  } catch (err) {
    // A page that cannot be driven because it keeps navigating is the loop this check is for.
    const n = mainFrameNavigations - navBefore;
    const note = `the page could not be driven after the kill build was served (${err.message.split('\n')[0]}); ${n} navigation(s) since, bound ${BOUND}`;
    return n > BOUND ? fail(`${note}: a reload loop`) : { ok: null, note };
  }
}

async function observeKill(page, navBefore) {
  await page.s('Page.reload', { ignoreCache: false });
  let state = null;
  let lastSeen = null;
  const deadline = Date.now() + 25000; // the whole wait for the kill worker is bounded
  while (Date.now() < deadline) {
    await sleep(250);
    state = await originState(page).catch(() => null);
    if (state) lastSeen = state;
    if (state && state.registrations === 0 && state.caches.length === 0 && !state.controlled) break;
  }
  await sleep(2500); // long enough for a loop to show
  const settled = mainFrameNavigations - navBefore;
  await sleep(2500);
  const total = mainFrameNavigations - navBefore;
  const problems = [];
  for (let i = 0; i < 5; i++) {
    state = await originState(page).catch((e) => ({ error: e.message }));
    if (!state.error) break;
    if (i === 1) {
      // The page may be stuck; read the origin from a fresh page instead.
      await closeAllPages();
      page = await openPage();
      await page.s('Page.navigate', { url: pageUrl() }).catch(() => {});
    }
    await sleep(1000);
  }
  if (state.error) return fail(`could not read the origin after the kill build (${state.error}); last state read: ${JSON.stringify(lastSeen)}; ${mainFrameNavigations - navBefore} navigation(s) since the kill build was served`);
  if (state.registrations !== 0) problems.push(`${state.registrations} service worker registration(s) remain`);
  if (state.controlled) problems.push('the page is still controlled by a worker');
  const left = state.caches.filter((k) => k.startsWith('puzzles-'));
  if (left.length) problems.push(`cache(s) remain: ${left.join(', ')}`);
  if (total > BOUND) problems.push(`${total} navigations after the kill build was served (bound ${BOUND}): a reload loop`);
  if (total !== settled) problems.push(`the page was still navigating after settling (${settled} then ${total})`);
  if (!(await page.ready(5000))) problems.push('the page does not draw online after the kill');
  // A page that registers again would show here, after one more online reload.
  if (await page.reload()) {
    await sleep(1500);
    const again = await originState(page).catch(() => ({ registrations: -1, caches: [] }));
    if (again.registrations !== 0) problems.push(`a later online reload put ${again.registrations} registration(s) back`);
  } else problems.push('the page did not come back on a later online reload');
  if (problems.length) return fail(problems.join('; '));
  return pass(`kill build served over the installed worker: no registration, no puzzles-* cache, ${total} navigation(s) (bound ${BOUND}), page draws online with no worker, no registration after another reload`);
}

// ---- main --------------------------------------------------------------------
async function main() {
  const killMode = killSwitchOn();
  let expected;
  try {
    expected = await expectedPrecache(dist);
    await readFile(join(dist, 'sw.js'));
  } catch (err) {
    console.error(`CANNOT-TELL: ${dist} is not a built app (${err.message}); run npm run build first`);
    return 3;
  }
  await startServer();
  await launch();
  console.log(`${(await send('Browser.getVersion')).product} against ${pageUrl()} (${dist})`);
  for (const t of await pages()) await send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
  const page = await openPage();
  const results = [];
  const record = (name, r) => {
    results.push({ name, ...r });
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${name}: ${r.note}`);
  };
  const run = async (name, fn) => {
    try {
      record(name, await fn());
    } catch (err) {
      record(name, { ok: null, note: `could not run: ${err.message.split('\n')[0]}` });
    }
  };

  if (killMode) {
    console.log(`SKIP checks 1 to 5 (installability, precache, no network, offline, update): ${KILL_ENV}=1, so ${dist} is a kill-switch build; only the kill check runs`);
  } else {
    if (!(await page.navigate())) {
      console.error('CANNOT-TELL: the app did not load online');
      return 3;
    }
    await page.js('localStorage.clear()');
    await run('installability', () => installability(page));
    await run('precache', () => precacheCheck(page, expected));
    await run('no network', () => noNetwork(page));
    let move = null;
    await run('setup move', async () => {
      move = await makeLampsMove(page);
      return pass(`a lamp at ${move.lamps[0]} is saved`);
    });
    await run('offline', () => (move ? offline(page, move) : fail('there was no move to look for')));
    const next = await rebuild();
    try {
      await run('update', () => update(page, expected, next));
    } finally {
      await rm(next.dir, { recursive: true, force: true });
    }
  }
  // The kill check always runs: the normal build is installed, then the kill build is served over it.
  const other = await buildTo(!killMode);
  try {
    await run('kill switch', () => (killMode ? killCheck(other, dist) : killCheck(dist, other)));
  } finally {
    await rm(other, { recursive: true, force: true });
  }
  if (pageErrors.length) console.log(`note: ${pageErrors.length} page error(s), first: ${pageErrors[0]}`);

  const checks = results.filter((r) => r.name !== 'setup move');
  if (checks.some((r) => r.ok === false) || results.some((r) => r.name === 'setup move' && r.ok === false)) return 1;
  return results.some((r) => r.ok === null) ? 3 : 0;
}

let code = 3;
try {
  code = await main();
} catch (err) {
  console.error(`CANNOT-TELL: the run failed: ${err.stack}`);
} finally {
  await stopServer();
  if (ws) ws.close();
  killChrome();
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(code);
