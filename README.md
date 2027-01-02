# puzzles

A phone-first web prototype of five grid logic games, drawn with Three.js: **Pearls** (a single closed loop through marked cells; the Masyu rules), **Bridges** (connect numbered islands; the Hashiwokakero rules), **Shapes** (fit every piece into a square board) and **Fences** (one closed loop along a dot grid, with numbers in the cells; the Slitherlink or Loop the Loop rules) and **Lamps** (light every white cell; the Light Up or Akari rules). Genre names appear only in docs; the UI says "Pearls", "Bridges", "Shapes", "Fences" and "Lamps".

The design is in [issue #1](../../issues/1). Status: milestone M4. Bridges and Pearls are playable at 5x5, 7x7, 9x9 and 11x11, Shapes at 5x5 to 8x8, Fences at 5x5, 7x7 and 9x9, and Lamps at 5x5, 7x7 and 10x10, chosen with the Game list. Bridges boards (easy, medium, hard) and Pearls boards (easy, medium, hard, expert) come from committed pools, five per size and level; nothing is generated on the device. Real-device acceptance is pending: see `docs/m2_device_checklist.md` and `docs/m4_device_checklist.md`.

**Play:** [johngavin.github.io/puzzles](https://johngavin.github.io/puzzles/), live on GitHub Pages. `.github/workflows/pages.yml` publishes `dist/` on every push to `main`.

## Install on your phone

The site is an installable web app that works offline. On Android, in Chrome:

1. Open [johngavin.github.io/puzzles](https://johngavin.github.io/puzzles/) once, while online.
2. Tap More (⋮) → "Install and create shortcut" (older Chrome versions call it "Add to home screen") → Install.
3. Launch "Puzzles" from the app drawer. It opens full screen and plays in airplane mode.

New versions arrive by themselves: open the app while online, close it fully, and the next launch runs the new version. Progress is kept in Chrome's storage for the site, shared by the browser and the installed app, so clearing Chrome's site data clears it. Installed this way on a Pixel 8a; iPhone has not been tried.

How it works: `tools/vite_pwa_plugin.mjs` writes `manifest.webmanifest` and `sw.js` at build time (the app name has one home, `<meta name="application-name">` in `index.html`; the icons are drawn by `tools/make_icons.mjs`). The worker (`src/sw/sw.js`, our own, no library) stores every built file under `puzzles-<hash>`. A new version installs in the background on an online launch and takes over only after the app has been fully closed, so a game is never swapped mid-play. `node tools/offline_check.mjs` (after `npm run build`; run in CI and before deploy) checks installability, the stored files, a reload with no request for the page, play with the server stopped, and the update, and the kill switch.

**Kill switch:** if a bad worker ever pins a bad version, remove the offline copy from every phone like this. The switch has one home, the variable `PWA_KILL_SWITCH` at the top of `.github/workflows/pages.yml`.

1. Change `PWA_KILL_SWITCH: "0"` to `"1"` in that file, and merge the change to `main`. The deploy builds with the switch on: `dist/sw.js` is `src/sw/kill_sw.js` (it skips waiting, deletes every `puzzles-*` cache, unregisters itself and reloads the open windows), and the page no longer registers a worker, so nothing puts it back. The offline check in that run proves exactly this and skips its caching checks, saying so.
2. A phone gets the clean version the next time the app is opened while online: the old worker fetches the new `sw.js`, the kill worker takes over at once, and the app reloads once with no worker and no cache. Progress is kept (it is in the site's storage, which is not touched).
3. When every phone has been opened online once, set the variable back to `"0"` and merge, to get the offline app again. A phone that never opens the app online keeps its old copy.

To try it locally: `PWA_KILL_SWITCH=1 npm run build`, then `PWA_KILL_SWITCH=1 node tools/offline_check.mjs`. Every normal run of `node tools/offline_check.mjs` (CI included) also proves this path (check 6). The design is in [`docs/pwa_plan.md`](docs/pwa_plan.md).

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

## Bridges pool

`data/bridges_pool.json` holds five boards for each of 5, 7, 9 and 11 at easy, medium and hard, written by `node tools/generate_bridges.mjs` (our own seeded generator, `src/core/bridges/generator.js`; under a second on a laptop). `node tools/generate_bridges.mjs --check` rebuilds it and compares byte for byte. A board is kept only when the solver decides exactly one solution within a node budget (never a time limit) and the grading in `difficulty.js` gives the level's name. `npm test` re-proves every committed board and rebuilds the first board of each level from its seed. Reset steps through the five boards of a level in order and says when one is a repeat. A size and level with no board would be greyed out in the Level list, never filled from another level. Bridges progress saved before the pool keeps its keys and loads as before.

## Help

The **?** button (last in the row of buttons) opens a short how-to-play popup for the game you are on; it never opens by itself. The text, one entry per game, is in `src/ui/help_text.js`.

## My results

Each time you solve a board, the game keeps how long it took and how many moves it needed, on your device only (two keys in the browser's storage, `puzzles.stats.v1.current` and `puzzles.stats.v1.results`; nothing is sent anywhere). The status line says the time and moves and whether it is a best for that board; the **?** popup ends with "My results at this size and level": for each board, your first solve, your best time and how many times you solved it.

- A record starts only from a board shown fresh (new, or after Reset). A board first seen with moves on it, or already solved, makes no record, and neither does Clear then Undo on a solved board.
- The clock runs only while the page is visible, from showing the board to the first Solved; a gap of more than 5 minutes between actions counts as 5 minutes. Leaving a level part-way pauses it; coming back resumes it.
- A move is one Undo step (a whole drag is one). Undo, Redo, Clear and Check are counted apart, as button presses.
- Clearing the browser's site data deletes the results. The design, and the later stages (copy results between devices, compare with other players; not built), are in [`docs/stats_plan.md`](docs/stats_plan.md). The logic is `src/core/stats.js` (pure, the clock passed in).

## Controls (Pearls)

Drag from cell to cell to draw the loop; drag back over a line to erase it. Tap near the edge between two cells to mark "no line here" with an x; tap again to remove it (a tap on a line removes the line). A second finger abandons the drag. One drag is one Undo step.

## Shapes

Pieces made of squares fill an n by n board exactly, n being 5, 6, 7 or 8. Every piece is used, none overlaps, and pieces are shown the way they must go in: they are never turned or flipped. No score and no countdown. Any full fill wins.

**Controls:** drag a piece from the tray; it floats above the finger, with a faint preview where it will land. Dropped where it does not fit, it goes back to the tray. A placed piece can be dragged to move it, or tapped or dragged off the board to return it. A second finger is ignored. One drop is one Undo step.

**Difficulty**, defined in `src/core/shapes/difficulty.js` (a "placement" is one shape at one position):

- **Easy:** forced moves only: a square that only one placement can cover, or a piece with only one position left.
- **Medium:** also crossing off a placement that would at once leave a square nothing can cover, or a piece with nowhere to go.
- **Hard:** also supposing a placement, following the consequences, and finding a contradiction.
- **Expert:** deeper search.

Only a puzzle with exactly one solution gets a level (identical pieces count as one). `data/shapes_pool.json` holds up to five boards per size and level, written by `node tools/generate_shapes.mjs` (our own seeded generator, about 7 minutes on a recent laptop; `--check` rebuilds it and compares byte for byte). Pieces have 2 to 5 squares, except easy boards of 6x6 (up to 6), 7x7 and 8x8 (up to 7). A level the generator could not fill is greyed out in the Level list: expert at 5x5 and 6x6. Easy at 8x8 is thin: only two boards, even with a larger search budget. Real-device acceptance is pending: see `docs/shapes_device_checklist.md`.

## Fences

Draw one closed loop along the edges between dots. A number says how many of its cell's four sides the loop uses (0 to 3); a cell with no number is free.

**Controls:** drag from dot to dot to draw; drag back over a line to erase it. A tap cycles the nearest edge: line, x (no line here), empty. A second finger or a cancelled touch abandons the drag; one drag is one Undo step. There is no grid-lines toggle, because a grid line would look like a drawn line.

**Touch zones:** an edge owns the area nearer to it than to any other edge, one cell across. At 390 CSS px width that is about 59 px at 5x5, 45 px at 7x7 and 37 px at 9x9; at 360 px, about 55, 42 and 34 px. So the 44 px target is not met at 9x9, nor at 7x7 on a 360 px screen.

**Difficulty**, defined in `src/core/fences/difficulty.js`: **easy** (number counting and dot forcing), **medium** (also never closing a loop early or cutting a line off), **hard** (also one what-if) and **expert** (deeper search). Only a board with exactly one solution gets a level.

`data/fences_pool.json` holds five boards for each of 5, 7 and 9 at each level, written by `node tools/generate_fences.mjs` (our own seeded generator, under a minute on a recent laptop; `--check` rebuilds it and compares byte for byte). Real-device acceptance is pending: see `docs/fences_device_checklist.md`.

## Lamps

Place lamps in white cells so that every white cell is lit. A lamp lights its row and column up to the next black wall; no lamp may light another; a wall numbered 0 to 4 has exactly that many lamps on its four sides.

**Controls:** tap a white cell to cycle lamp, x (no lamp here), empty. There is no drag. One tap is one Undo step.

**Touch zones:** a cell is about 70 px at 5x5, 51 px at 7x7 and 37 px at 10x10 on a 390 px screen; 64, 47 and 34 px at 360 px. So 10x10 is below the 44 px target.

**Difficulty**, defined in `src/core/lamps/difficulty.js`: **easy** (forced moves: a number that decides its sides, a dark cell only one cell can light), **medium** (also crossing off a cell where a lamp would at once starve a number or a dark cell), **hard** (also one what-if) and **expert** (deeper search). Only a board with exactly one solution gets a level.

`data/lamps_pool.json` holds five boards per size and level at easy, medium and hard, written by `node tools/generate_lamps.mjs` (our own seeded generator, under a minute on a recent laptop; `--check` rebuilds it and compares byte for byte). Expert boards are rare: none at 5x5 or 7x7 (greyed out) and one at 10x10. Real-device acceptance is pending: see `docs/lamps_device_checklist.md`.

## Layout

- `src/core/`: pure ES modules, no DOM, no Three.js (`grid.js`, `topology.js`, `format_common.js`, `format.js`, `view.js`, `history.js`, `save.js`, `stats.js`, `rng.js`, `bridges/rules.js`, `bridges/solver.js`, `bridges/difficulty.js`, `bridges/generator.js`, `bridges/pool.js`, `pearls/format.js`, `pearls/rules.js`, `pearls/solver.js`, `pearls/difficulty.js`, `pearls/save.js`, `pearls/pool.js`, in `fences/`: `format.js`, `rules.js`, `solver.js`, `difficulty.js`, `save.js`, `pool.js`, the same six in `lamps/`, and in `shapes/`: `format.js`, `limits.js`, `rules.js`, `solver.js`, `difficulty.js`, `save.js`, `pool.js`).
- `src/input/`: `logic.js`, `pearls_logic.js`, `shapes_logic.js`, `fences_logic.js` and `lamps_logic.js` (pure: stroke machines) and `wire.js` (browser-only Pointer Events).
- `src/ui/`: `games.js` (pure: what differs between the games), `shapes_layout.js` (board and tray positions), `viewmodel.js` and `pearls_viewmodel.js` (state to what the renderer draws, status text), `pool_session.js`, `bridges_session.js`, `pearls_session.js`, `fences_session.js`, `lamps_session.js` and `shapes_session.js` (which board each level is on); `shapes_viewmodel.js`, `fences_viewmodel.js` and `lamps_viewmodel.js`; the page itself is `index.html` and `src/main.js`.
- `data/`: the Bridges, Pearls, Shapes, Fences and Lamps pools.
- `tools/`: `generate_lamps.mjs` (writes the Lamps pool); `generate_fences.mjs` (writes the Fences pool) with `fences_loops.mjs`; `generate_bridges.mjs` (writes the Bridges pool); `generate_shapes.mjs` (writes the Shapes pool); `generate_pearls.mjs` (writes the Pearls pool) with `pearls_loops.mjs`; `random_instance.mjs`, a seeded random instance maker (Bridges, Pearls, Fences or Lamps) for the solver cross-checks; `measure_pearls.mjs`, solver timings and node counts.
- `src/render/`: Three.js renderer.
- `test/`: `node:test` tests.

## Supply chain

`three` and `vite` are pinned to exact versions with a committed lockfile. Install only with `npm ci --ignore-scripts`. CI actions are pinned by commit SHA. A dependency bump counts as new external code and gets reviewed.
