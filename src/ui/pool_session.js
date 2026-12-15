// Which pool board each level is on, and the progress on it. Shared by the games
// whose boards come from a committed pool. Pure: storage and the pool are passed
// in, and `codec` says how one game reads and writes its records.
//
// codec: {poolFor(pool, level), signature(puzzle), levelKey(level),
//   readLevel(text, level), serialiseLevel(level, record), empty, lost}

const UNREADABLE = 'Saved progress for this level could not be read, so it starts again.';
const NONE = 'There is no puzzle at this size and level.';

// get(key) -> string | null; set(key, text); pool: the parsed pool file.
export function createPoolSession({ get, set, pool }, codec) {
  const { poolFor, signature, levelKey, readLevel, serialiseLevel, empty, lost } = codec;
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

  const count = (level) => poolFor(pool, level).length;
  const position = (list, puzzle) => (puzzle ? list.findIndex((p) => signature(p) === signature(puzzle)) : -1);
  const place = (list, puzzle) => {
    const at = position(list, puzzle);
    return at < 0 ? '' : `Puzzle ${at + 1} of ${list.length} at this size and level.`;
  };

  // The next board in the pool, in order, so it is never the one on screen.
  // Returns {puzzle, state, note}; puzzle is null when the level is empty.
  function fresh(level, note = null) {
    const list = poolFor(pool, level);
    if (list.length === 0) return { puzzle: null, state: empty, note: NONE };
    const stored = readLevel(read(level), level);
    const puzzle = list[(position(list, stored.ok ? stored.puzzle : null) + 1) % list.length];
    const shown = stored.ok ? stored.shown : [];
    const repeat = shown.includes(signature(puzzle));
    write(level, { puzzle, state: empty, shown: repeat ? shown : [...shown, signature(puzzle)] });
    const said = repeat ? `You have seen all ${list.length} at this size and level, so this is a repeat.` : note;
    return { puzzle, state: empty, note: [said, place(list, puzzle)].filter(Boolean).join(' ') };
  }

  // The stored board, or null when there is nothing readable.
  function resume(level) {
    const r = readLevel(read(level), level);
    return r.ok ? { puzzle: r.puzzle, state: r.state, note: r.stateLost ? lost : null } : null;
  }

  function open(level) {
    return resume(level) ?? fresh(level, read(level) === null ? null : UNREADABLE);
  }

  function save(level, state) {
    const r = readLevel(read(level), level);
    if (r.ok) write(level, { puzzle: r.puzzle, state, shown: r.shown });
  }

  return { open, resume, fresh, save, count };
}
