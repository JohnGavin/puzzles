// Bridges page: level choice, display toggles, board, undo/redo/clear/reset/check,
// saved progress. Browser-only glue; the rules, the generator and the saved data
// live in pure modules under src/core, src/input and src/ui.

import { createBoard } from './render/board.js';
import { wireInput } from './input/wire.js';
import { cycleBridge } from './input/logic.js';
import { check } from './core/bridges/rules.js';
import { SIZES, DIFFICULTIES } from './core/bridges/difficulty.js';
import { createHistory, push, undo, redo, canUndo, canRedo } from './core/history.js';
import { SETTINGS_KEY, readSettings, serialiseSettings } from './core/save.js';
import { MARGIN } from './core/view.js';
import { createSession } from './ui/session.js';
import { buildView, statusText, refusalText } from './ui/viewmodel.js';

const FLASH_MS = 700;

const els = Object.fromEntries(
  ['board', 'size', 'level', 'grid', 'circles', 'undo', 'redo', 'clear', 'reset', 'check', 'status', 'message'].map(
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
const session = createSession({ get: storageGet, set: storageSet, newSeed });
let settings = readSettings(storageGet(SETTINGS_KEY));
let puzzle = null; // null while a puzzle is being generated
let history = createHistory([]);
let checked = false;
let preview = null;
let flash = null;
let flashTimer = 0;
let pending = 0;
let board = null;
let input = null;

const level = () => ({ size: settings.size, difficulty: settings.difficulty });
const blank = () => ({ width: settings.size, height: settings.size, islands: [] });

function setStatus(text, state = 'info') {
  els.status.textContent = text;
  els.status.dataset.state = state;
}

function render() {
  const shown = puzzle ?? blank();
  const result = puzzle ? check(puzzle, history.present) : { status: 'unsolved', violations: [] };
  board.setView(
    buildView(shown, history.present, result, { preview, flash, showGrid: settings.grid, showCircles: settings.circles }),
  );
  els.undo.disabled = !puzzle || !canUndo(history);
  els.redo.disabled = !puzzle || !canRedo(history);
  for (const b of [els.clear, els.check]) b.disabled = !puzzle;
  return result;
}

function announce(extra) {
  const result = render();
  if (!puzzle) return;
  const state = result.status === 'solved' ? 'solved' : result.status === 'invalid' ? 'invalid' : 'info';
  setStatus(extra ?? statusText(result, { checked }), state);
}

function flashFor(pairs) {
  flash = pairs;
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    flash = null;
    render();
  }, FLASH_MS);
}

function dropTransient() {
  window.clearTimeout(flashTimer);
  preview = null;
  flash = null;
  checked = false;
}

function commit(next) {
  history = next;
  checked = false;
  session.saveBridges(level(), history.present);
}

function onEffect(effect) {
  if (!puzzle) return;
  if (effect.type === 'preview') {
    preview = effect.to === null ? null : { from: effect.from, to: effect.to };
    render();
    return;
  }
  const hadPreview = preview !== null;
  preview = null;
  if (effect.type === 'cycle') {
    const r = cycleBridge(puzzle, history.present, effect.a, effect.b);
    if (r.ok) {
      commit(push(history, r.bridges));
      announce();
    } else {
      flashFor([{ a: r.a, b: r.b }, ...(r.with ? [r.with] : [])]);
      announce(refusalText(r.reason));
    }
  } else if (effect.type === 'refused') {
    flashFor([{ a: effect.a, b: effect.b }]);
    announce(refusalText(effect.reason));
  } else if (hadPreview) {
    render(); // abandon: drop the drag preview, change nothing else
  }
}

function show(entry) {
  puzzle = entry.puzzle;
  history = createHistory(entry.bridges);
  dropTransient();
  input?.reset();
  if (!puzzle) {
    render();
    setStatus(entry.note, 'invalid');
    return;
  }
  els.board.setAttribute(
    'aria-label',
    `Bridges board, ${puzzle.width} by ${puzzle.height}, ${puzzle.islands.length} islands`,
  );
  announce(entry.note ?? undefined);
}

// Shows this level's puzzle, generating one if there is none (or if `reset`).
function load({ reset = false } = {}) {
  const ticket = ++pending;
  const wanted = level();
  storageSet(SETTINGS_KEY, serialiseSettings(settings));
  els.board.style.aspectRatio = `${wanted.size + MARGIN} / ${wanted.size + MARGIN}`;
  const stored = reset ? null : session.resume(wanted);
  if (stored) {
    els.reset.disabled = false;
    show(stored);
    return;
  }
  puzzle = null;
  history = createHistory([]);
  dropTransient();
  input?.reset();
  els.reset.disabled = true;
  render();
  setStatus('Generating a puzzle...');
  // A short delay lets the status paint before the generator blocks the thread.
  window.setTimeout(() => {
    if (ticket !== pending) return; // the level changed meanwhile
    els.reset.disabled = false;
    show(reset ? session.fresh(wanted) : session.open(wanted));
  }, 30);
}

// ---- boot -------------------------------------------------------------------
const label = (word) => word[0].toUpperCase() + word.slice(1);
for (const n of SIZES) els.size.add(new Option(`${n}x${n}`, String(n)));
for (const d of DIFFICULTIES) els.level.add(new Option(label(d), d));
els.size.value = String(settings.size);
els.level.value = settings.difficulty;
els.grid.checked = settings.grid;
els.circles.checked = settings.circles;

try {
  board = createBoard(els.board, buildView(blank(), [], { status: 'unsolved', violations: [] }, {}));
} catch (err) {
  console.error(err);
  els.board.hidden = true;
  showMessage('This device or browser cannot show the board: WebGL is not available.');
}

if (board) {
  input = wireInput(
    els.board,
    () => ({ puzzle: puzzle ?? blank(), bridges: history.present, metrics: board.metrics() }),
    { onEffect },
  );

  els.size.addEventListener('change', () => {
    settings = { ...settings, size: Number(els.size.value) };
    load();
  });
  els.level.addEventListener('change', () => {
    settings = { ...settings, difficulty: els.level.value };
    load();
  });
  for (const key of ['grid', 'circles']) {
    els[key].addEventListener('change', () => {
      settings = { ...settings, [key]: els[key].checked };
      storageSet(SETTINGS_KEY, serialiseSettings(settings));
      render();
    });
  }
  els.undo.addEventListener('click', () => {
    commit(undo(history));
    announce();
  });
  els.redo.addEventListener('click', () => {
    commit(redo(history));
    announce();
  });
  els.clear.addEventListener('click', () => {
    commit(push(history, []));
    announce('Board cleared. Undo brings it back.');
  });
  els.reset.addEventListener('click', () => load({ reset: true }));
  els.check.addEventListener('click', () => {
    checked = true;
    announce();
  });

  load();
}
