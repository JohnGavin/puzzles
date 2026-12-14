// The page: game, size and level choice, display toggles, board,
// undo/redo/clear/reset/check, saved progress. Browser-only glue; everything
// game-specific is in src/ui/games.js, which is pure.

import pool from '../data/pearls_pool.json' with { type: 'json' };
import shapesPool from '../data/shapes_pool.json' with { type: 'json' };
import { createBoard } from './render/board.js';
import { wireInput } from './input/wire.js';
import { createHistory, push, undo, redo, canUndo, canRedo } from './core/history.js';
import { MARGIN } from './core/view.js';
import { createGames, readGame, GAME_KEY } from './ui/games.js';

const FLASH_MS = 700;

const els = Object.fromEntries(
  ['title', 'board', 'game', 'size', 'level', 'grid', 'grid-label', 'circles', 'circles-label', 'undo', 'redo', 'clear', 'reset', 'check', 'status', 'message'].map(
    (id) => [id, document.getElementById(id)],
  ),
);

function showMessage(text) {
  els.message.textContent = text;
  els.message.hidden = false;
}

// ---- storage (always inside try/catch: it can be blocked or full) -----------
function storageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
let storageWarned = false;
function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    if (!storageWarned) {
      storageWarned = true;
      showMessage('Progress cannot be saved in this browser.');
    }
  }
}

function newSeed() {
  if (window.crypto?.getRandomValues) return window.crypto.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 4294967296);
}

// ---- state ------------------------------------------------------------------
const games = createGames({ get: storageGet, set: storageSet, newSeed, pool, shapesPool });
let game = games[readGame(storageGet(GAME_KEY))];
let settings = game.readSettings();
let puzzle = null; // null while a puzzle is being generated
let history = createHistory(game.empty);
let checked = false;
let preview = null;
let flash = null;
let flashTimer = 0;
let pending = 0;
let board = null;
let input = null;

const level = () => ({ size: settings.size, difficulty: settings.difficulty });

function setStatus(text, state = 'info') {
  els.status.textContent = text;
  els.status.dataset.state = state;
}

function currentView() {
  const shown = puzzle ?? game.blank(level());
  const state = puzzle ? history.present : game.empty;
  const result = puzzle ? game.check(puzzle, state) : { status: 'unsolved', violations: [] };
  const extras = { preview, flash, showGrid: settings.grid, showCircles: settings.circles };
  return { result, view: game.view(shown, state, result, extras) };
}

function render() {
  const { result, view } = currentView();
  board.setView(view);
  els.undo.disabled = !puzzle || !canUndo(history);
  els.redo.disabled = !puzzle || !canRedo(history);
  for (const b of [els.clear, els.check]) b.disabled = !puzzle;
  els.reset.disabled = !puzzle || !game.canReset(level());
  return result;
}

function announce(extra) {
  const result = render();
  if (!puzzle) return;
  const state = result.status === 'solved' ? 'solved' : result.status === 'invalid' ? 'invalid' : 'info';
  setStatus(extra ?? game.statusText(result, { checked }), state);
}

function flashFor(pairs) {
  flash = pairs;
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    flash = null;
    render();
  }, FLASH_MS);
}

// Also ends any stroke in progress, so it cannot land on a changed board.
function dropTransient() {
  window.clearTimeout(flashTimer);
  preview = null;
  flash = null;
  checked = false;
  input?.reset();
}

function commit(next) {
  history = next;
  checked = false;
  game.save(level(), history.present);
}

function onEffect(effect) {
  if (!puzzle) return;
  const r = game.apply(effect, puzzle, history.present);
  preview = r.preview;
  if (r.next !== undefined) {
    commit(push(history, r.next));
    announce(r.message);
  } else if (r.message) {
    flashFor(r.flash);
    announce(r.message);
  } else {
    render();
  }
}

function show(entry) {
  puzzle = entry.puzzle;
  history = createHistory(entry.state);
  dropTransient();
  if (!puzzle) {
    render();
    setStatus(entry.note, 'invalid');
    return;
  }
  els.board.setAttribute('aria-label', game.describe(puzzle));
  announce(entry.note ?? undefined);
}

// Shows this level's puzzle, getting one if there is none (or if `reset`).
function load({ reset = false } = {}) {
  const ticket = ++pending;
  const wanted = level();
  const current = game;
  game.writeSettings(settings);
  storageSet(GAME_KEY, game.id);
  sizeBoard();
  const get = () => (reset ? current.fresh(wanted) : current.open(wanted));
  const stored = reset ? null : current.resume(wanted);
  if (stored) return show(stored);
  if (!current.generates) return show(get());
  puzzle = null;
  history = createHistory(current.empty);
  dropTransient();
  render();
  setStatus('Generating a puzzle...');
  // A short delay lets the status paint before the generator blocks the thread.
  window.setTimeout(() => {
    if (ticket !== pending) return; // the game or level changed meanwhile
    show(get());
  }, 30);
}

// ---- board size -------------------------------------------------------------
const MIN_FLAT_HEIGHT = 360; // room for the fullest tray; below this the page scrolls

// The grid games use a square board as wide as the page. Shapes needs the tray
// on screen too, so its canvas takes the height left above the status line.
function sizeBoard() {
  const { style } = els.board;
  if (!game.pixels) {
    const side = level().size + MARGIN;
    style.height = '';
    style.aspectRatio = `${side} / ${side}`;
    return;
  }
  const top = els.board.getBoundingClientRect().top + window.scrollY;
  const room = window.innerHeight - top - els.status.offsetHeight;
  const height = Math.max(MIN_FLAT_HEIGHT, Math.min(Math.floor(room), Math.round(els.board.clientWidth * 1.7)));
  style.aspectRatio = 'auto';
  style.height = `${height}px`;
}

// ---- controls ---------------------------------------------------------------
const label = (word) => word[0].toUpperCase() + word.slice(1);

// Size and level lists for this game. A level with no puzzle is shown, disabled.
function fillLevels() {
  els.level.replaceChildren(
    ...game.levels.map((d) => {
      const there = game.available({ size: settings.size, difficulty: d });
      const option = new Option(there ? label(d) : `${label(d)} (${game.noneLabel ?? 'none'})`, d);
      option.disabled = !there;
      return option;
    }),
  );
  els.level.value = settings.difficulty;
}

function showGame() {
  settings = game.readSettings();
  if (!game.available(level())) settings = { ...settings, ...game.nearest(level()) };
  els.title.textContent = game.title;
  document.title = game.title;
  document.body.dataset.game = game.id;
  els.game.value = game.id;
  els.size.replaceChildren(...game.sizes.map((n) => new Option(`${n}x${n}`, String(n))));
  els.size.value = String(settings.size);
  fillLevels();
  els.grid.checked = settings.grid;
  els['grid-label'].hidden = game.hasGrid === false;
  els['circles-label'].hidden = !game.hasCircles;
  els.circles.checked = settings.circles === true;
}

// ---- boot -------------------------------------------------------------------
for (const g of Object.values(games)) els.game.add(new Option(g.title, g.id));
showGame();

try {
  board = createBoard(els.board, currentView().view);
} catch (err) {
  console.error(err);
  els.board.hidden = true;
  showMessage('This device or browser cannot show the board: WebGL is not available.');
}

if (board) {
  input = wireInput(
    els.board,
    () => {
      const current = puzzle ?? game.blank(level());
      const state = puzzle ? history.present : game.empty;
      const step = (stroke, ev) => game.stroke(stroke, current, state, ev, board.size());
      return game.pixels ? { pixels: true, step } : { metrics: board.metrics(), step };
    },
    { onEffect },
  );

  els.game.addEventListener('change', () => {
    game = games[readGame(els.game.value)];
    showGame();
    load();
  });
  els.size.addEventListener('change', () => {
    const wanted = { size: Number(els.size.value), difficulty: settings.difficulty };
    settings = { ...settings, ...(game.available(wanted) ? wanted : game.nearest(wanted)) };
    fillLevels();
    load();
  });
  els.level.addEventListener('change', () => {
    settings = { ...settings, difficulty: els.level.value };
    load();
  });
  for (const key of ['grid', 'circles']) {
    els[key].addEventListener('change', () => {
      settings = { ...settings, [key]: els[key].checked };
      game.writeSettings(settings);
      render();
    });
  }
  const step = (change, message) => {
    dropTransient();
    commit(change(history));
    announce(message);
  };
  els.undo.addEventListener('click', () => step(undo));
  els.redo.addEventListener('click', () => step(redo));
  els.clear.addEventListener('click', () => step((h) => push(h, game.empty), 'Board cleared. Undo brings it back.'));
  // A rotated or resized screen moves the tray, so any drag ends first.
  window.addEventListener('resize', () => {
    if (!game.pixels) return;
    dropTransient();
    sizeBoard();
    render();
  });
  els.reset.addEventListener('click', () => load({ reset: true }));
  els.check.addEventListener('click', () => {
    checked = true;
    announce();
  });

  load();
}
