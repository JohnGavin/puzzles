# Changelog

## Unreleased

### My results: time and moves per solved board (stage 1 of `docs/stats_plan.md`, refs #21)

- Each solve is recorded on the device: time (visible time only, a gap over 5 minutes counts as 5), moves (one per Undo step; a whole drag is one) and button presses (Undo, Redo, Clear, Check). The status line shows time and moves and whether it is a best for that board; the Help popup ends with a "My results" list for the size and level on screen (first solve, best, number of solves per board). The top bar is unchanged.
- An attempt starts only from a board shown fresh (new, or after Reset). A board first seen with moves on it or already solved, and Clear then Undo on a solved board, make no record.
- `src/core/stats.js` (pure reducer, the clock passed in); `boardId(puzzle)` added to the games interface (pool signature, hashed when long); two new storage keys `puzzles.stats.v1.current` and `puzzles.stats.v1.results`. The five save formats are untouched.
- `test/stats.test.js`; `tools/phone_check.mjs` item 21 (solves a board by touch and finds the record with the expected move count); a NOT YET RUN row in `docs/phone_checklist.md`.
- Stages 2 (move results between devices by hand) and 3 (compare with other players) are documentation only.

### README: install steps

- The Play line links the live site; "Install on your phone" is a three-step list, with how updates arrive.
- `docs/phone_checklist.md` item 19 (install) is PASS on Android: the owner installed the app on a Pixel 8a on 2027-01-02.

### Installable, offline web app

- The site can be installed from Chrome's menu on a phone and played in airplane mode. No account, no fee.
- `tools/vite_pwa_plugin.mjs` writes `manifest.webmanifest` and `sw.js` at build time; `src/sw/sw.js` is our own worker (atomic install into `puzzles-<hash>`, old caches deleted on activate, no `skipWaiting`). `src/main.js` registers `./sw.js` in the built page only.
- The app name has one home, `<meta name="application-name">` in `index.html`. Icons are drawn by `tools/make_icons.mjs` (own PNG writer, `--check` runs in `npm test` and compares pixels).
- `tools/offline_check.mjs` (headless Chrome, its own Pages-like server under `/puzzles/`): installability, precache, no request for the page on an online reload, five games drawn with the server stopped and the HTTP cache emptied, and the update path. Runs in `ci.yml` and before deploy in `pages.yml`. Each check was seen to fail once.
- README "Install on your phone" with the kill switch; two new items in `docs/phone_checklist.md`; the plan is `docs/pwa_plan.md`.

### Lamps: a fifth game

- Light every white cell; no lamp may light another; numbered walls (0 to 4) count the lamps beside them. 5x5, 7x7 and 10x10. A tap cycles lamp, x, empty.
- `src/core/lamps/`: format, rules, solver (node budget), difficulty, saves under `lamps.v1.*`.
- `data/lamps_pool.json` from `tools/generate_lamps.mjs` (`--check` compares byte for byte): five boards per size at easy, medium and hard. Expert: none at 5x5 and 7x7 (greyed out), one at 10x10.
- Wrong states are shown by shape as well as colour: a ring round a lamp that lights another, a framed and underlined wall number, a hollow square on a cell nothing can light.
- `docs/lamps_device_checklist.md`, every item NOT YET RUN.
- The mark on a wrong wall number gained a thin outline, so it stands out by brightness as well as hue (`src/render/wall_frame.js`).
- `tools/phone_check.mjs` and `docs/phone_checklist.md` now cover Lamps.

### Fences: a fourth game

- One closed loop on a dot grid with clue numbers, at 5x5, 7x7 and 9x9 and easy to expert. Drag dot to dot to draw, drag back to erase, tap to cycle line, x, empty.
- `src/core/fences/`: format, rules, solver (node budget), difficulty, saves under `fences.v1.*`; other games' saves are untouched.
- `data/fences_pool.json` from `tools/generate_fences.mjs` (`--check` compares byte for byte): five boards per size and level.
- Wrong states are shown by shape as well as colour: thicker lines, a ring on a branching dot, an underline on a wrong number.
- Touch zones are one cell across: about 37 px at 9x9 on a 390 px screen.
- `docs/fences_device_checklist.md`, every item NOT YET RUN.

### Bridges: a committed pool

- `data/bridges_pool.json` from `tools/generate_bridges.mjs` (seeded, node budgets only; `--check` compares byte for byte): five boards for each of 5, 7, 9, 11 at easy, medium and hard, each decided to have one solution and graded by `difficulty.js`.
- The page plays Bridges from the pool through the shared `pool_session.js` (`src/ui/bridges_session.js`). Reset steps through the five boards and says when it repeats. A level with no board is greyed out ("none found").
- Saved progress keeps its keys: records from before the pool load as before; `recent` is replaced by `shown`.
- Removed the in-browser generation path (`ui/session.js`, `generateFresh`, the "Generating" status). `generate()` stays: the pool tool uses it and `generator.test.js` covers it.
- Device checklist: M2 items 12 and 18 reworded (Reset order, no generation wait); all items stay NOT YET RUN.

### Help button

- A "?" button opens a short how-to-play popup (a native modal dialog) for the current game: goal, rules, controls. Opt-in only; Esc or Close closes it and focus returns to the button.
- The text is one data module keyed by game id (`src/ui/help_text.js`); `test/help.test.js` fails if a game has none or exceeds 8 lines.
- One top row for every game: the visible game-name heading is gone (kept for screen readers; the Game list shows it), and Grid and Circles sit beside the Game, Size and Level lists. "Grid lines" is shown as "Grid". Fits 360 px with every target at least 44 px.
- Help items added to `docs/shapes_device_checklist.md`, every item NOT YET RUN.

### Shapes: a third game

- Fit every piece into an n by n board (5 to 8); pieces are never turned. Drag from a tray, with a floating piece and a snapped preview; tap or drag off to return one.
- `src/core/shapes/`: format, rules, solver (node budget; identical pieces count as one tiling), difficulty (forced, rejecting, what-if, deeper search), saves under `shapes.v1.*`.
- `data/shapes_pool.json` from `tools/generate_shapes.mjs` (`--check` compares byte for byte).
- The saved-board session is now shared by Pearls and Shapes (`src/ui/pool_session.js`).
- `docs/shapes_device_checklist.md`, every item NOT YET RUN.

### M4: Pearls play (#1)

- A Game list switches between Bridges and Pearls; size, level, toggles and progress are kept per game, size and level. Saved Bridges progress is unchanged.
- Pearls pool (`data/pearls_pool.json`): five boards for each of 5, 7, 9, 11 at easy, medium, hard and expert, each proven to have one solution, written by `tools/generate_pearls.mjs` (`--check` compares byte for byte; 157 s on the build machine). Slowest level: 9x9 expert, 36 s for five boards.
- `src/input/pearls_logic.js`: drag to draw, drag back to erase, tap an edge for an x; a second finger or pointercancel abandons; one drag is one undo step.
- Renderer: loop lines (red when wrong, green when solved), x marks, larger pearls, a dot at each empty cell centre; grid lines optional and off by default. The circles toggle is hidden for Pearls.
- Reset steps through the level's boards; Clear is undoable.
- `tools/pearls_loops.mjs`: loop helpers moved out of `measure_pearls.mjs`, which now shares them.
- `docs/m4_device_checklist.md`, every item NOT YET RUN.
- README: the site is live.

### Publish the site to GitHub Pages

- `.github/workflows/pages.yml`: on push to `main` or a manual run, install, test, build and deploy `dist/`. Actions are pinned by commit SHA; only the deploy job can write to Pages, and only from `main`.
- `vite.config.js`: `base: './'`, so asset paths are relative and the build works under a sub-path.
- README: a "Play" link, not live until the repository is public and Pages is enabled.

### M3: Pearls core (#1)

- `src/core/topology.js`: the board as a graph (`nodes`, `neighbours`, `edgeBetween`, `isStraight`). Pearls rules, solver and grader see only this, never coordinates.
- `src/core/pearls/format.js`, `rules.js` (M-R1..M-R4), `solver.js` (node budget only; `indeterminate` when it runs out; reports search nodes and depth) and `difficulty.js` (reasoning tiers 1-4).
- Difficulty names: tier 1 easy, 2 medium, 3 hard, and tier 4 a separate "expert" category. `difficultyLabel()` gives a name only to a puzzle with exactly one solution.
- A Pearls board is at most 32 on a side (Bridges stays at 64): the solver overflowed the stack on 50x50.
- `src/core/format_common.js`: helpers shared with the Bridges format.
- Tests: fixtures and one mutant per rule; brute-force cross-check (all simple cycles) on 600 seeded boards and every 3x3 pearl layout; a fake topology and renamed node ids.
- `tools/random_instance.mjs` also makes Pearls instances; `tools/measure_pearls.mjs` measures the solver up to 11x11.

### M2: owner's feedback on the board (#1)

- Grid lines and the circles round numbers are optional, each off by default and remembered. State (solved, wrong, refused) shows in the number's colour, with an underline on a wrong number when circles are off. Bridges stop short of the numbers.
- Numbers about 2.15 times bigger: font size 0.8 of a cell (was 0.37).
- Board sizes 5, 7, 9 and 11; easy, medium and hard (`src/core/bridges/difficulty.js`).
- Own seeded generator (`src/core/bridges/generator.js`), each puzzle proven to have one solution. On-device generation was a non-goal in issue #1, brought forward at the owner's request.
- Reset now loads a different puzzle; the new Clear button empties the board (undoable). Each level resumes its own puzzle and bridges. Saved data is version 2; version 1 data is ignored.
- Larger island hit area (0.75 of a cell from the centre).
- Removed the four hand-made puzzles and their test.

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
