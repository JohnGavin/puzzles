# puzzles

A phone-first web prototype of two grid logic puzzles, **Pearls** (a single closed loop through marked cells; the Masyu rules) and **Bridges** (connect numbered islands; the Hashiwokakero rules), drawn with Three.js. Genre names appear only in docs; the UI says "Pearls" and "Bridges".

The design is in [issue #1](https://github.com/JohnGavin/puzzles/issues/1). Status: milestone M0 (scaffold and render spike). No game logic yet.

## Run

Needs Node 24 (see `.nvmrc`), or use the pinned shell: `nix-shell shell.nix`.

```sh
npm ci --ignore-scripts     # install exactly the locked versions, no install scripts
npm test                    # node:test
npm run dev                 # desktop only, http://localhost:5173
npm run build               # production bundle into dist/
```

### On a phone

Test the built bundle, never the dev server:

```sh
npm run build
npm run preview -- --host   # serves dist/ on your LAN
```

Use a trusted LAN only. Never expose the dev server to a network: Vite dev servers have had file-read vulnerabilities.

The spike screen shows two numbers at the bottom: first-frame time (after module start and after navigation) and `devicePixelRatio`. Reload a few times, note the "after navigation" figure, and check by eye that the island numbers (3 and 2) are crisp.

**Decision rule (from issue #1):** keep Three.js if the first frame is under 1 s and the numbers are crisp; otherwise switch the renderer to SVG (the core does not change).

## Layout

- `src/core/`: pure ES modules, no DOM, no Three.js (`grid.js`, `format.js`, `bridges/rules.js`, `bridges/solver.js`).
- `tools/`: `random_instance.mjs`, a seeded random Bridges instance maker for the solver cross-check.
- `src/render/`: Three.js renderer.
- `test/`: `node:test` tests.

## Supply chain

`three` and `vite` are pinned to exact versions with a committed lockfile. Install only with `npm ci --ignore-scripts`. CI actions are pinned by commit SHA. A dependency bump counts as new external code and gets reviewed.
