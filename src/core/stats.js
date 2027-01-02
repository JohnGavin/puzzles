// Time and moves per solved board. Pure: no DOM, no storage, no clock. Every
// function that needs the time takes it as an argument (milliseconds).
//
// An attempt is one go at one board, from the moment the board is shown fresh to
// its first Solved. It is a plain value; reduce() returns a new one.
//   {game, size, level, board, ms, moves, buttons, running, at, status, solvedAt}
//   ms        visible time so far, gaps over GAP_MS cut to GAP_MS
//   moves     committed undo steps (refused moves and Clear are not moves)
//   buttons   presses of Undo, Redo, Clear and Check, as one count
//   running   the clock is running (page visible, board on screen)
//   at        when the clock was last brought up to date
//   status    'open' | 'solved'
//
// A board with no attempt to keep is stored as CLOSED: it was first seen with
// moves on it or already solved, or it has been solved, so it never makes a
// record (until Reset brings the board round again as a fresh one).

export const GAP_MS = 5 * 60 * 1000;
export const CLOSED = Object.freeze({ status: 'closed' });

// ---- board identity ----------------------------------------------------------
// A 53-bit text hash (cyrb53), in base 36.
export function hashText(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const SHORT_ID = 24;
// A board signature as an id: itself when short, else "h" and its hash.
export const compactId = (signature) => (signature.length <= SHORT_ID ? signature : `h${hashText(signature)}`);

// One key per board, across games, sizes and levels.
export const attemptKey = ({ game, size, level, board }) => `${game}|${size}|${level}|${board}`;

// ---- the reducer -------------------------------------------------------------
const finite = (n) => typeof n === 'number' && Number.isFinite(n);

// The clock brought up to date at `now`.
function accrue(a, now) {
  if (!a.running) return a;
  return { ...a, ms: a.ms + Math.min(Math.max(now - a.at, 0), GAP_MS), at: now };
}

// events: {type:'show', id?, visible?} (id starts an attempt when there is none),
// 'move', 'button', 'hide', 'visible', 'leave', 'solved'.
// Anything but a show does nothing to a missing or finished attempt.
export function reduce(attempt, event, now) {
  if (event.type === 'show' && !attempt) {
    const { game, size, level, board } = event.id;
    const running = event.visible !== false;
    return { game, size, level, board, ms: 0, moves: 0, buttons: 0, running, at: now, status: 'open', solvedAt: null };
  }
  if (!attempt || attempt.status !== 'open') return attempt;
  switch (event.type) {
    case 'show': // coming back to the board: the time away is not counted
      return { ...attempt, running: event.visible !== false, at: now };
    case 'move':
      return { ...accrue(attempt, now), moves: attempt.moves + 1 };
    case 'button':
      return { ...accrue(attempt, now), buttons: attempt.buttons + 1 };
    case 'hide':
    case 'leave':
      return { ...accrue(attempt, now), running: false };
    case 'visible':
      return attempt.running ? attempt : { ...attempt, running: true, at: now };
    case 'solved':
      return { ...accrue(attempt, now), running: false, status: 'solved', solvedAt: now };
    default:
      return attempt;
  }
}

// The result of a solved attempt, or null while it is not solved.
export function record(attempt) {
  if (!attempt || attempt.status !== 'solved') return null;
  const { game, size, level, board, ms, moves, buttons, solvedAt } = attempt;
  return { game, size, level, board, ms: Math.round(ms), moves, buttons, solvedAt };
}

// ---- which boards get an attempt ---------------------------------------------
// attempts: {key: attempt | CLOSED}. Board `id` has just been shown.
//   fresh      it came from the pool just now (first visit, or after Reset)
//   untouched  nothing is on it: no moves and not solved
// Returns {attempts, attempt}; attempt is null when this board makes no record.
export function enter(attempts, id, { fresh, untouched }, now, visible = true) {
  const key = attemptKey(id);
  const old = attempts[key];
  let next;
  if (fresh) next = reduce(null, { type: 'show', id, visible }, now);
  else if (old?.status === 'open') next = reduce(old, { type: 'show', visible }, now);
  else if (old) next = CLOSED;
  else if (untouched) next = reduce(null, { type: 'show', id, visible }, now);
  else next = CLOSED;
  return { attempts: { ...attempts, [key]: next }, attempt: next.status === 'open' ? next : null };
}

// ---- reading and writing the two stored texts --------------------------------
const OPEN_FIELDS = ['ms', 'moves', 'buttons', 'at'];

function validAttempt(a) {
  return (
    a &&
    a.status === 'open' &&
    typeof a.game === 'string' &&
    typeof a.level === 'string' &&
    typeof a.board === 'string' &&
    finite(a.size) &&
    OPEN_FIELDS.every((f) => finite(a[f])) &&
    typeof a.running === 'boolean'
  );
}

function parseJson(text) {
  if (typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// -> {key: attempt | CLOSED}; anything unreadable is dropped.
export function parseCurrent(text) {
  const raw = parseJson(text);
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, a] of Object.entries(raw)) {
    if (a?.status === 'closed') out[key] = CLOSED;
    // A page that was closed while the clock ran lost its running state.
    else if (validAttempt(a)) out[key] = { ...a, running: false, solvedAt: null };
  }
  return out;
}

export const serialiseCurrent = (attempts) => JSON.stringify(attempts);

export function validRecord(r) {
  return (
    r &&
    typeof r.game === 'string' &&
    typeof r.level === 'string' &&
    typeof r.board === 'string' &&
    finite(r.size) &&
    finite(r.ms) &&
    finite(r.moves) &&
    finite(r.buttons) &&
    finite(r.solvedAt)
  );
}

// -> [record]; anything unreadable is dropped.
export function parseResults(text) {
  const raw = parseJson(text);
  return Array.isArray(raw) ? raw.filter(validRecord) : [];
}

export const serialiseResults = (results) => JSON.stringify(results);

// Another tab may have saved records since this page loaded: the union of both
// lists, without duplicates (same board, solve time and duration), oldest first.
export function mergeResults(a, b) {
  const seen = new Set();
  const out = [];
  for (const r of [...a, ...b]) {
    const key = `${attemptKey(r)}|${r.solvedAt}|${r.ms}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out.sort((x, y) => x.solvedAt - y.solvedAt);
}

// The stored map with only this board's entry replaced by ours.
export const mergeCurrent = (stored, key, entry) => ({ ...stored, [key]: entry });

// ---- what the player sees ----------------------------------------------------
export function formatTime(ms) {
  // Choose the form after rounding, so 59950 ms reads 1:00, never "60.0 s".
  if (ms < 59950) return `${(ms / 1000).toFixed(1)} s`;
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const sameBoard = (a, b) => a.game === b.game && a.size === b.size && a.level === b.level && a.board === b.board;

// The status-line sentence after a solve. `rec` is the new record; `before` is
// every earlier record (any board), so the best can be told.
export function solveText(rec, before) {
  const earlier = before.filter((r) => sameBoard(r, rec));
  const head = `Time ${formatTime(rec.ms)}, ${plural(rec.moves, 'move')}.`;
  if (earlier.length === 0) return `${head} First solve of this board.`;
  const bestMs = Math.min(...earlier.map((r) => r.ms));
  const bestMoves = Math.min(...earlier.map((r) => r.moves));
  const notes = [];
  if (rec.ms < bestMs) notes.push('New best time for this board.');
  if (rec.moves < bestMoves) notes.push('Fewest moves yet for this board.');
  if (notes.length === 0) notes.push(`Your best time here is ${formatTime(bestMs)}.`);
  return `${head} ${notes.join(' ')}`;
}

// One row per board solved at this game, size and level, in the order first
// solved: {n, first, best, solves}. At most `limit` rows.
export function summarise(results, { game, size, level }, limit = 5) {
  const rows = new Map();
  const mine = results.filter((r) => r.game === game && r.size === size && r.level === level);
  for (const r of [...mine].sort((a, b) => a.solvedAt - b.solvedAt)) {
    const row = rows.get(r.board);
    if (!row) rows.set(r.board, { n: rows.size + 1, first: r.ms, best: r.ms, solves: 1 });
    else {
      row.best = Math.min(row.best, r.ms);
      row.solves += 1;
    }
  }
  return [...rows.values()].slice(0, limit);
}

// The help-dialog section: {heading, items} or {heading, text}.
export function resultsSection(results, where) {
  const rows = summarise(results, where);
  const heading = 'My results at this size and level';
  if (rows.length === 0) return { heading, text: 'No boards solved here yet.' };
  return {
    heading,
    items: rows.map(
      (r) => `Board ${r.n}: first solve ${formatTime(r.first)}, best ${formatTime(r.best)}, solved ${plural(r.solves, 'time')}.`,
    ),
  };
}
