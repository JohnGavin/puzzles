# Plan v3: time and moves per solved board, kept over time

Reviewed by Fable in two rounds: round 1 found F1 to F10 (all fixed in v2); round 2 found F11 (fixed here) and recommended stopping. Each change names the finding it answers.

## Goal
For each board a player solves, record how long it took and how many actions it needed, keep those records on the device, and show the player their own history. Later, only if asked: the same records on a second device, and a look at other players' times. At most a handful of players (fewer than 5).

## Facts (checked 2027-01-02)
- Progress is saved in `localStorage`; every storage call is in `src/main.js`, inside try/catch. Nothing leaves the device; no account.
- Boards come from committed pools (`data/*_pool.json`, 313 boards in all), up to five per size and level. Six levels have fewer: Lamps expert has 0, 0 and 1; Shapes expert has 0 at 5x5 and 6x6; Shapes 8x8 easy has 2 (F6). Reset steps through a level's boards in order, so the same boards come round again.
- Each game's `pool.js` has a `signature()` for a board; `src/ui/games.js` exposes no board identity to `main.js` today (F5).
- All five games share one path in `main.js`: `commit()` (2 call sites), one `step()` helper for Undo, Redo and Clear, one Check handler, `load()` (5 call sites). Every render reports Solved without Check.
- In Pearls and Fences one drag of any length is one committed move; a board can be solved in one drag (F1, F4).
- micromort (corrected by the owner, 2027-01-02) keeps each player's own history in the browser, and also records every submitted score centrally, for all users and all time: the quiz page POSTs the result to a Google Form (no key, `mode: 'no-cors'`) that fills a Google Sheet; a weekly GitHub Actions job (`leaderboard-refresh.yml`, targets plan `R/tar_plans/plan_leaderboard_stats.R`) reads the Sheet and writes `api/quiz_stats.json` (percentiles) to the Pages site; the page fetches that JSON and tells the player their percentile, with the Sheet's public query feed as a fallback. Clunky but workable, with no server of our own.

## Stage 1: record on the device (recommended)

**Definitions**
- **Attempt:** starts only when a board is shown fresh: a board not played before, or after Reset (F6). Clear does not start one: Clear is an undo step, so Clear then Undo on a solved board would bring it back and record a false best of a second or two with 0 moves (F11, round 2). So the one-board level (Lamps 10x10 expert) gets one record ever.
- **Time:** one clock. It runs from when the board is shown until the first Solved, counting only while the page is visible, and a gap of more than 5 minutes between actions counts as 5 minutes (F1, F7). One number, `ms`.
- **Moves:** committed changes to the board, one per undo step (so a whole drag is one move in Pearls, Fences and Shapes; in Bridges a drag or a tap; in Lamps a tap). Refused moves do not count. A personal number, not one to compare between players, since drawing style changes it (F4).
- **Buttons:** presses of Undo, Redo, Clear and Check, as one count. Clear is counted here only, never as a move (F4).
- **Untimed boards:** a board first seen with moves already on it, or already solved (progress from before this feature, or in-progress numbers lost), makes no record (F2).

**Build**
1. `src/core/stats.js` (pure): a reducer `(attempt, event, nowMs) -> attempt` for events show, move, button, hide, visible, leave, solved; and `record(attempt) -> {game, size, level, board, ms, moves, buttons, solvedAt}`. The clock is passed in.
2. One new member of the games interface, `boardId(puzzle)`, from each pool's `signature()` (hashed if long) (F5).
3. Storage, two new keys; the five save formats are untouched (F8):
   - `puzzles.stats.v1.current`: the in-progress attempt per (game, level, board), so leaving a level mid-board and coming back keeps its clock (a leave event pauses it).
   - `puzzles.stats.v1.results`: every record, no cap (313 boards, about 100 bytes a record; a thousand solves is about 100 KB) (F6).
4. Display: on Solved, the status line says the time and moves, and whether it is a best for that board. A "My results" list for the level on screen (at most five rows): each board's first solve, best and number of solves (F6, F8). No player id yet (F7).
5. Tests: the counts; hidden time and long gaps; a board solved by its first move (F1); a board already part done or solved makes no record (F2); switching level mid-board and back (F8); Reset starts a new attempt; Clear then Undo on a solved board makes no record (F11); a `tools/phone_check.mjs` item that solves a board and finds the record. Each seen to fail once.
6. Size: Judgement, about a day to a day and a half, one PR. Only building settles it.

## Stage 2: move results between devices, by hand (only when asked)
- "Copy results" puts the records on the clipboard as JSON; "Add results" merges pasted JSON, dropping duplicates by (board, solvedAt, ms). On import the player says whether the records are their own (merged into their history) or another player's (kept apart, under a name they type, on this device only).
- No server, no sign-in, works offline. Size: half a day.

## Stage 3: where a player stands among all players (documented, not planned for now)
Options, simplest first:
- **A. From stage 2 imports:** for the board on screen, each other player's first-solve time as a plain list beside the player's own. No server, nothing shared beyond what players paste to each other.
- **B. The micromort pattern (recommended if a comparison across all users is wanted):** on a first solve, the app POSTs an anonymous row (board id, size, level, ms, moves; no player id, no name, the date only to the day) to a Google Form, which fills a Google Sheet. A scheduled GitHub Actions job reads the Sheet and publishes per-level percentiles as a static JSON file on the Pages site; the app fetches it when online and says "faster than N% of solves at this level". Offline, the POST is queued and sent later. Reuses a pattern that already works in micromort; no server, no secret in the page.
  - Compare per game, size and level, not per board: with fewer than 5 players one board has at most 4 values, so a per-board percentile means nothing (F9). Show the percentile only once a level has, say, 10 solves.
  - Privacy: Google Forms adds its own Timestamp column (to the second), which the app cannot suppress, and the Sheet's query feed is readable by anyone with its address. So keep the response Sheet private and publish only the aggregated per-level percentiles from the scheduled job (or expose only a derived sheet without the Timestamp). Rows carry no player id, but for so small a group a solve may still be tied to a person by its time and board, so do not claim it cannot be. Nothing about players goes in the git repo (F3). Each player is told before the first send, and can turn sending off. UNVERIFIED until B is built: submit one test row then and check what the published feed shows.
  - Cost: Judgement, about a day (Form, Sheet, workflow, JSON, display, tests), plus a Google account to hold the Form, and a job to watch.
  - The Form accepts anything anyone posts, so a bad actor could post fake times; with a handful of friends, accepted.
- **C. A server of our own** (a Cloudflare Worker and database): automatic and private, but tokens, abuse limits, a second deploy and upkeep. Judgement: not worth it for fewer than 5 players. Third-party backends (Firebase, Supabase) are not recommended.

Sync between a player's phone and laptop is a separate question: B does not give it (rows are anonymous); stage 2's copy and paste does.

## Is it worth it?
Owner decision 2027-01-02: build stage 1 now; document stages 2 and 3. Judgement: stage 2 when someone asks to move devices; stage 3 B if a comparison across all users is wanted, since micromort already runs that pattern. No data settles the benefit side.

## Risks
- Clearing the browser's site data deletes the results; stage 2's copy is the backup. On Android the installed app asks for persistent storage.
- iPhone (UNVERIFIED): Safari is understood to clear a site's storage after about 7 days without a visit unless the site is added to the home screen. Check on an iPhone before promising kept history there (F10).
- A button added later must report its press; the phone check item guards the main path.
