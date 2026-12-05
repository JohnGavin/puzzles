# Changelog

## Unreleased

### M0: scaffold and render spike (#1)

- Toolchain: `three` 0.187.0 and `vite` 8.4.1 at exact versions, lockfile, Node 24, pinned `shell.nix`.
- `src/core/grid.js` with `node:test` tests (written first; one mutant killed).
- Render spike: orthographic Three.js board, 7x7, pearls, islands, one bridge, on-demand rendering, first-frame readout.
- CI: one ubuntu job, 5 minute timeout, SHA-pinned actions.
