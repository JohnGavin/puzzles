# puzzles

A phone-first web prototype of two grid logic puzzles, **Pearls** (a single closed loop through marked cells; the Masyu rules) and **Bridges** (connect numbered islands; the Hashiwokakero rules), drawn with Three.js. Genre names appear only in docs; the UI says "Pearls" and "Bridges".

The design is in [issue #1](../../issues/1). Status: milestone M4. Both games are playable at 5x5, 7x7, 9x9 and 11x11, chosen with the Game list. Bridges boards are generated on the device (easy, medium, hard). Pearls boards (easy, medium, hard, expert) come from a committed pool, five per size and level; there is no on-device Pearls generator yet. Real-device acceptance is pending: see `docs/m2_device_checklist.md` and `docs/m4_device_checklist.md`.

**Play:** the site is live on GitHub Pages. `.github/workflows/pages.yml` publishes `dist/` on every push to `main`, and each run of it shows the address.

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

Pearls has its own definition in `src/core/pearls/difficulty.js`: **easy** (local rules only), **medium** (also whole-board rules), **hard** (also one what-if), and a separate **expert** category (deeper search). Only a puzzle with exactly one solution gets a name. A Pearls board is at most 32 on a side; `node tools/measure_pearls.mjs` measures the solver up to 11x11.

Every puzzle comes from our own seeded generator and is kept only when the solver decides it has exactly one solution.

## Pearls pool

`data/pearls_pool.json` is written by `node tools/generate_pearls.mjs` (our own seeded generator; about 3 minutes on a recent laptop). `node tools/generate_pearls.mjs --check` rebuilds it and compares byte for byte. `npm test` re-proves every committed board, rebuilds the 5x5 and 7x7 levels completely, and rebuilds the first 9x9 and 11x11 board of each level from its seed. Reset steps through the five boards of a level in order and says when one is a repeat.

## Controls (Pearls)

Drag from cell to cell to draw the loop; drag back over a line to erase it. Tap near the edge between two cells to mark "no line here" with an x; tap again to remove it (a tap on a line removes the line). A second finger abandons the drag. One drag is one Undo step.

## Layout

- `src/core/`: pure ES modules, no DOM, no Three.js (`grid.js`, `topology.js`, `format_common.js`, `format.js`, `view.js`, `history.js`, `save.js`, `rng.js`, `bridges/rules.js`, `bridges/solver.js`, `bridges/difficulty.js`, `bridges/generator.js`, `pearls/format.js`, `pearls/rules.js`, `pearls/solver.js`, `pearls/difficulty.js`, `pearls/save.js`, `pearls/pool.js`).
- `src/input/`: `logic.js` and `pearls_logic.js` (pure: pointer to grid, stroke machines) and `wire.js` (browser-only Pointer Events).
- `src/ui/`: `games.js` (pure: what differs between the two games), `viewmodel.js` and `pearls_viewmodel.js` (state to what the renderer draws, status text), `session.js` and `pearls_session.js` (which board each level is on); the page itself is `index.html` and `src/main.js`.
- `data/`: the Pearls pool.
- `tools/`: `generate_pearls.mjs` (writes the pool) with `pearls_loops.mjs`; `random_instance.mjs`, a seeded random instance maker (Bridges or Pearls) for the solver cross-checks; `measure_pearls.mjs`, solver timings and node counts.
- `src/render/`: Three.js renderer.
- `test/`: `node:test` tests.

## Supply chain

`three` and `vite` are pinned to exact versions with a committed lockfile. Install only with `npm ci --ignore-scripts`. CI actions are pinned by commit SHA. A dependency bump counts as new external code and gets reviewed.
