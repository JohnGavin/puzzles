// Which puzzle each level is on, and its bridges. Pure: storage, seeds and the
// generator are passed in.

import { generateFresh, signature } from '../core/bridges/generator.js';
import { levelKey, readLevel, serialiseLevel, RECENT_LIMIT } from '../core/save.js';

const UNREADABLE = 'Saved progress for this level could not be read, so this is a new puzzle.';
const LOST = 'Saved bridges could not be read, so the board is empty.';
const FAILED = 'No puzzle could be generated. Press Reset to try again.';

// get(key) -> string | null; set(key, text); newSeed() -> uint32.
export function createSession({ get, set, newSeed, make = generateFresh }) {
  // Kept in memory too, so switching level resumes even when storage is blocked.
  const memory = new Map();
  const read = (level) => {
    const key = levelKey(level);
    return memory.get(key) ?? get(key);
  };
  const write = (level, record) => {
    const key = levelKey(level);
    const text = serialiseLevel(level, record);
    memory.set(key, text);
    set(key, text);
  };

  // A different puzzle from the one this level shows now. Returns
  // {puzzle, bridges, note}; puzzle is null if generation failed.
  function fresh(level, note = null) {
    const stored = readLevel(read(level), level);
    const current = stored.ok ? [signature(stored.puzzle)] : [];
    const recent = stored.ok ? [...stored.recent.filter((s) => s !== current[0]), ...current] : [];
    const seed = newSeed();
    let r = make({ ...level, seed }, recent);
    // A small level can run short of unseen boards: still never repeat the current one.
    if (!r.ok) r = make({ ...level, seed }, current);
    if (!r.ok) return { puzzle: null, bridges: [], note: FAILED };
    write(level, { puzzle: r.puzzle, bridges: [], recent: [...recent, signature(r.puzzle)].slice(-RECENT_LIMIT) });
    return { puzzle: r.puzzle, bridges: [], note };
  }

  // The stored puzzle and bridges, or null when there is nothing readable.
  function resume(level) {
    const r = readLevel(read(level), level);
    return r.ok ? { puzzle: r.puzzle, bridges: r.bridges, note: r.bridgesLost ? LOST : null } : null;
  }

  function open(level) {
    return resume(level) ?? fresh(level, read(level) === null ? null : UNREADABLE);
  }

  function saveBridges(level, bridges) {
    const r = readLevel(read(level), level);
    if (r.ok) write(level, { puzzle: r.puzzle, bridges, recent: r.recent });
  }

  return { open, resume, fresh, saveBridges };
}
