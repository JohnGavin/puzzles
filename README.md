# puzzles

A phone-first web prototype of two grid logic puzzles, **Pearls** (a single closed loop through marked cells; the Masyu rules) and **Bridges** (connect numbered islands; the Hashiwokakero rules), drawn with Three.js. Genre names appear only in docs; the UI says "Pearls" and "Bridges".

The design is in [issue #1](https://github.com/JohnGavin/puzzles/issues/1). Status: milestone M2 (Bridges is playable, with puzzles generated on the device at 5x5, 7x7, 9x9 and 11x11, easy, medium and hard; Pearls has its core: format, rules, solver and difficulty grading, but no screen yet). Real-device acceptance is pending: see `docs/m2_device_checklist.md`.

**Play:** https://johngavin.github.io/puzzles/ (not live until the repository is public and GitHub Pages is enabled). `.github/workflows/pages.yml` publishes `dist/` on every push to `main`.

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

Then work through `docs/m2_device_checklist.md` on a real phone. **Decision rule (from issue #1):** keep Three.js if the first frame is under 1 s and the numbers are crisp; otherwise switch the renderer to SVG (the core does not change).

## Difficulty

Defined in one place, `src/core/bridges/difficulty.js`, by the strongest reasoning a puzzle needs:

- **Easy:** counting only (each number against what its neighbours can take, plus no crossings).
- **Medium:** also ruling out a choice that would at once split the islands into groups that can never join.
- **Hard:** also supposing a choice, following it through, and finding a contradiction.

Pearls has its own definition in `src/core/pearls/difficulty.js`: **easy** (local rules only), **medium** (also whole-board rules), **hard** (also one what-if), and a separate **expert** category (deeper search). Only a puzzle with exactly one solution gets a name. A Pearls board is at most 32 on a side. It has no generator yet (M5); `node tools/measure_pearls.mjs` measures the solver up to 11x11.

Every puzzle comes from our own seeded generator and is kept only when the solver decides it has exactly one solution.

## Layout

- `src/core/`: pure ES modules, no DOM, no Three.js (`grid.js`, `topology.js`, `format_common.js`, `format.js`, `view.js`, `history.js`, `save.js`, `rng.js`, `bridges/rules.js`, `bridges/solver.js`, `bridges/difficulty.js`, `bridges/generator.js`, `pearls/format.js`, `pearls/rules.js`, `pearls/solver.js`, `pearls/difficulty.js`).
- `src/input/`: `logic.js` (pure: pointer to grid, stroke machine, bridge cycling) and `wire.js` (browser-only Pointer Events).
- `src/ui/`: `viewmodel.js` (pure: state to what the renderer draws, status text) and `session.js` (pure: which puzzle each level is on); the page itself is `index.html` and `src/main.js`.
- `tools/`: `random_instance.mjs`, a seeded random instance maker (Bridges or Pearls) for the solver cross-checks; `measure_pearls.mjs`, solver timings and node counts.
- `src/render/`: Three.js renderer.
- `test/`: `node:test` tests.

## Supply chain

`three` and `vite` are pinned to exact versions with a committed lockfile. Install only with `npm ci --ignore-scripts`. CI actions are pinned by commit SHA. A dependency bump counts as new external code and gets reviewed.
