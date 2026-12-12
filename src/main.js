// Bridges page: picker, board, undo/redo/reset/check, saved progress.
// Browser-only glue; the rules and moves live in pure modules under src/core and
// src/input.

import { createBoard } from './render/board.js';
import { wireInput } from './input/wire.js';
import { cycleBridge } from './input/logic.js';
import { validate } from './core/format.js';
import { check } from './core/bridges/rules.js';
import { createHistory, push, undo, redo, canUndo, canRedo } from './core/history.js';
import { saveKey, serialiseSave, deserialiseSave } from './core/save.js';
import { buildView, statusText, refusalText } from './ui/viewmodel.js';

const LAST_KEY = 'puzzles.bridges.last';
const FLASH_MS = 700;

const els = {
  canvas: document.getElementById('board'),
  picker: document.getElementById('picker'),
  undo: document.getElementById('undo'),
  redo: document.getElementById('redo'),
  reset: document.getElementById('reset'),
  check: document.getElementById('check'),
  status: document.getElementById('status'),
  message: document.getElementById('message'),
};

function showMessage(text) {
  els.message.textContent = text;
  els.message.hidden = false;
}

// ---- puzzles ----------------------------------------------------------------
const modules = import.meta.glob('../puzzles/*.json', { eager: true, import: 'default' });
const puzzles = Object.entries(modules)
  .map(([path, data]) => ({ id: path.split('/').pop().replace(/\.json$/, ''), puzzle: data }))
  .filter((p) => validate(p.puzzle).length === 0)
  .sort((a, b) => a.id.localeCompare(b.id));

if (puzzles.length === 0) {
  showMessage('No puzzles could be loaded.');
  throw new Error('no valid puzzles');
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
    return true;
  } catch {
    if (!storageWarned) {
      storageWarned = true;
      setStatus('Progress cannot be saved in this browser.', 'info');
    }
    return false;
  }
}

// ---- state ------------------------------------------------------------------
let current = null; // {id, puzzle}
let history = createHistory([]);
let checked = false;
let preview = null;
let flash = null;
let flashTimer = 0;
let board = null;
let input = null;

function setStatus(text, state = 'info') {
  els.status.textContent = text;
  els.status.dataset.state = state;
}

function evaluate() {
  return check(current.puzzle, history.present);
}

function save() {
  storageSet(saveKey(current.id), serialiseSave(current.id, current.puzzle.islands.length, history.present));
}

function render() {
  const result = evaluate();
  board.setView(buildView(current.puzzle, history.present, result, { preview, flash }));
  els.undo.disabled = !canUndo(history);
  els.redo.disabled = !canRedo(history);
  return result;
}

function announce(extra) {
  const result = render();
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

function applyBridges(bridges) {
  history = push(history, bridges);
  checked = false;
  save();
}

function onEffect(effect) {
  if (effect.type === 'preview') {
    preview = effect.to === null ? null : { from: effect.from, to: effect.to };
    render();
    return;
  }
  const hadPreview = preview !== null;
  preview = null;
  if (effect.type === 'cycle') {
    const r = cycleBridge(current.puzzle, history.present, effect.a, effect.b);
    if (r.ok) {
      applyBridges(r.bridges);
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

function loadPuzzle(id) {
  current = puzzles.find((p) => p.id === id) ?? puzzles[0];
  els.picker.value = current.id;
  storageSet(LAST_KEY, current.id);
  preview = null;
  flash = null;
  checked = false;
  let start = [];
  let note = null;
  const raw = storageGet(saveKey(current.id));
  if (raw !== null) {
    const r = deserialiseSave(raw, current.id, current.puzzle);
    if (r.ok) start = r.bridges;
    else note = 'Saved progress for this puzzle could not be read, so you are starting fresh.';
  }
  history = createHistory(start);
  els.canvas.style.aspectRatio = `${current.puzzle.width + 0.6} / ${current.puzzle.height + 0.6}`;
  els.canvas.setAttribute(
    'aria-label',
    `Bridges board, ${current.puzzle.width} by ${current.puzzle.height}, ${current.puzzle.islands.length} islands`,
  );
  input?.reset();
  announce(note ?? undefined);
}

// ---- boot -------------------------------------------------------------------
for (const p of puzzles) {
  const opt = document.createElement('option');
  opt.value = p.id;
  opt.textContent = `${p.id.replace(/^bridges-/, '#')} (${p.puzzle.width}x${p.puzzle.height}, ${p.puzzle.islands.length} islands)`;
  els.picker.append(opt);
}

try {
  board = createBoard(
    els.canvas,
    buildView(puzzles[0].puzzle, [], check(puzzles[0].puzzle, []), {}),
    undefined,
  );
} catch (err) {
  console.error(err);
  els.canvas.hidden = true;
  showMessage('This device or browser cannot show the board: WebGL is not available.');
}

if (board) {
  input = wireInput(
    els.canvas,
    () => ({ puzzle: current.puzzle, bridges: history.present, metrics: board.metrics() }),
    { onEffect },
  );

  els.picker.addEventListener('change', () => loadPuzzle(els.picker.value));
  els.undo.addEventListener('click', () => {
    history = undo(history);
    checked = false;
    save();
    announce();
  });
  els.redo.addEventListener('click', () => {
    history = redo(history);
    checked = false;
    save();
    announce();
  });
  els.reset.addEventListener('click', () => {
    applyBridges([]);
    announce('Board cleared. Undo brings it back.');
  });
  els.check.addEventListener('click', () => {
    checked = true;
    announce();
  });

  loadPuzzle(storageGet(LAST_KEY) ?? puzzles[0].id);
}
