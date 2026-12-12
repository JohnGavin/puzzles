# Changelog

## Unreleased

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
