# Changelog

## Unreleased

### M2: Bridges play (#1)

- `src/core/history.js` (undo/redo) and `src/core/save.js` (save text keyed by puzzle id and format version; corrupt or wrong-version data is rejected without throwing).
- `src/core/view.js` and `src/input/logic.js`: pointer-to-grid arithmetic, stroke state machine (abandon on a second pointer or cancel), bridge cycling 0 -> 1 -> 2 -> 0, refusal of crossings and bridges over islands.
- `src/input/wire.js` (Pointer Events), renderer extended in `src/render/board.js` (bridges, violation highlights, solved state, drag preview, refusal flash), `src/ui/viewmodel.js`, new page in `index.html` and `src/main.js` (picker, undo, redo, reset, check, aria-live status, dark mode, reduced motion, saved progress in `localStorage`).
- `puzzles/bridges-01..04.json`: four authored puzzles, each `count 1, decided` by the solver; the two small ones also by brute force.
- Tests added for history, save, input logic, view model and the committed puzzles, each falsified once with a mutant.
- `docs/m2_device_checklist.md`: manual real-device checklist, every item NOT YET RUN. M2 acceptance is pending the owner.

### M1: Bridges core (#1)

- `src/core/format.js`: versioned JSON format (`validate` returns problems and never throws; `parse`/`serialise` round-trip byte-identically).
- `src/core/bridges/rules.js`: `check(puzzle, state)` for H-R1..H-R5 returning `solved` / `invalid` / `unsolved` with violations that name islands and bridges.
- `src/core/bridges/solver.js`: propagation plus backtracking with a node budget only; `{count: 0|1|'many', status: 'decided'|'indeterminate'}`, `count: null` when indeterminate.
- Tests: fixtures for every rule, one mutant per rule, brute-force cross-check (`test/helpers/bridges_bruteforce.js`) on 600 seeded instances from `tools/random_instance.mjs`, mutant solver that stops at the first solution.

### M0: scaffold and render spike (#1)

- Toolchain: `three` 0.187.0 and `vite` 8.4.1 at exact versions, lockfile, Node 24, pinned `shell.nix`.
- `src/core/grid.js` with `node:test` tests (written first; one mutant killed).
- Render spike: orthographic Three.js board, 7x7, pearls, islands, one bridge, on-demand rendering, first-frame readout.
- CI: one ubuntu job, 5 minute timeout, SHA-pinned actions.
