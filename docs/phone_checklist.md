# Phone checklist (all five games, one short list)

Status on a real phone: **NOT YET RUN**, except item 19 (the owner installed the app on a Pixel 8a, 2027-01-02). Nothing here was tested on a real phone by the author of the code. The last column is a scripted run in headless desktop Chrome (see below). Headless desktop Chrome is not a phone: no real touch, no second finger, no system gestures, no Safari.

Use the live site, https://johngavin.github.io/puzzles/ , on one iPhone (Safari) and one Android phone (Chrome), in portrait, in light and dark mode. Device, OS and browser version: ______________________

Each check applies to every game unless the Games column says otherwise (B = Bridges, P = Pearls, S = Shapes, F = Fences, L = Lamps). The five long lists (`m2_`, `m4_`, `shapes_`, `fences_`, [`lamps_device_checklist.md`](lamps_device_checklist.md)) hold the detail for any item that fails.

| # | Check | Games | iPhone Safari | Android Chrome | Headless Chrome |
|---|-------|-------|---------------|----------------|-----------------|
| 1 | Game, Size, Level and toggles sit on one line; "?" is in the button row below; nothing cut off; all easy to tap | all | NOT YET RUN | NOT YET RUN | PASS (2) |
| 2 | Switch between all five games: each comes back at its own size, level and progress | all | NOT YET RUN | NOT YET RUN | PASS |
| 3 | Draw with one finger: a drag draws, the page never scrolls, zooms or selects text (B: drag island to island; P and F: drag cell to cell or dot to dot; S: drag a piece onto the board; L has no drag: a drag does nothing and a tap places) | all | NOT YET RUN | NOT YET RUN | FAIL, intermittent (6): one 2px scroll in Pearls |
| 4 | Tap actions work: B tap a bridge cycles 1, 2, none; P tap an edge gives x, then empty (a tap on a line removes it; a tap never draws a line); F tap an edge for line, x, empty; S tap a placed piece returns it; L tap a white cell for lamp, x, empty (a tap on a wall does nothing) | all | NOT YET RUN | NOT YET RUN | PASS (3) |
| 5 | Second finger during a drag: for S the second finger is ignored and the piece is still dropped where the first finger lifts; for B, P, F, L nothing from the drag or tap is kept. A system gesture (swipe from the edge) or a cancelled touch keeps nothing in any game, and nothing is stuck | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL (4): the second finger and cancelled touch behaved as described |
| 6 | Undo, Redo, Clear: one Undo takes back one whole move; Clear empties the board and Undo brings it back | all | NOT YET RUN | NOT YET RUN | PASS |
| 7 | A rule broken (crossing, branch, wrong count, misfit; L two lamps in line, too many lamps beside a number, a cell nothing can light): marked in more than colour, and the status line says why | all | NOT YET RUN | NOT YET RUN | PASS (5) |
| 8 | Solve a board: status reads "Solved" and the marks (L: the lamps) turn green | all | NOT YET RUN | NOT YET RUN | PASS |
| 9 | Check reports without changing the board | P, F, L | NOT YET RUN | NOT YET RUN | PASS |
| 10 | Reset gives the next board (1 to 5) with an empty board; after the fifth it says it is a repeat (L 10x10 expert has one board, so Reset is greyed) | all | NOT YET RUN | NOT YET RUN | PASS |
| 11 | Reload the page: same game, board and moves. Rotate and switch apps: it redraws and still responds | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: reload and rotate ok; app switch not seen |
| 12 | Biggest board with a thumb (B 11x11, P 11x11, S 8x8, F 9x9, L 10x10): marks and pieces can be placed without mistakes | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: no thumb |
| 13 | Every size and level loads at once (Shapes and Lamps: an empty level is greyed out and cannot be chosen) | all | NOT YET RUN | NOT YET RUN | PASS (desktop speed) |
| 14 | Grid lines and Circles toggles work and stay as set after a reload (no Circles for Pearls; no toggles for Fences or Lamps) | B, P | NOT YET RUN | NOT YET RUN | PASS |
| 15 | Help ("?"): opens only when tapped, text matches the game, Close works, the page behind does not move, readable in dark mode and when rotated | all | NOT YET RUN | NOT YET RUN | PASS (Chrome only) |
| 16 | Dark mode: numbers, pearls, lines, lamps, walls, x marks and outlines stay readable; reduced motion on means nothing animates | all | NOT YET RUN | NOT YET RUN | PASS (contrast measured) |
| 17 | Screen reader: Game, Size and Level lists are named; the status line is announced after a move; the help popup is a dialog and focus returns to "?" | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: names, live line, dialog, focus ok; speech not heard |
| 18 | Shapes only: the piece floats clear of the finger, a faint preview shows where it lands, a misfit goes back to the tray, touching pieces can be told apart without colour | S | NOT YET RUN | NOT YET RUN | PASS |
| 19 | Install: on Android Chrome, More (⋮) → "Install and create shortcut" → Install; a "Puzzles" icon appears in the app drawer and opens full screen | - | n/a | PASS (owner installed it on a Pixel 8a, 2027-01-02) | CANNOT-TELL: `tools/offline_check.mjs` sees no installability errors; the menu and the icon need a phone |
| 20 | Airplane mode: launch "Puzzles" from the app drawer with the network off; all five games open and your saved progress is still there | all | n/a | NOT YET RUN | PASS in `tools/offline_check.mjs` (server stopped, not airplane mode) |
| 21 | My results: solve a board; the status line gives the time and moves and says it is the first solve; the "?" popup ends with "My results at this size and level" showing that board; after one Reset and a solve, a second row appears (solved 1 time); to see a count of 2, Reset until the first board comes round again, then solve it. Rotate and switch apps mid-board: the time does not jump | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: one solve, status line, Help and reload ok; second solve, rotate and app switch not seen (7) |

## Headless Chrome run

`node tools/phone_check.mjs` (Chrome 159, a local `npm run preview` build of the change that added Lamps to this list, emulated 390x844 and 360x640, emulated touch, 2026-12-17). `--falsify` plants a fault for items 1, 3, 5, 7, 8, 15, 16 and 17, and for Lamps items 4, 8 and 16; all eleven turned to FAIL. The Lamps wrong-number part of item 7 was also seen to FAIL on the earlier build of the live site, which lacked the outline. The other items have not been seen to fail. A PASS here is not a phone PASS.

1. Items not marked otherwise ran for every game in the Games column.
2. "?" is in the button row below, with Undo to Check. Each row stays on one line.
3. A Pearls tap cycles x, then empty, and never draws a line (as its help says); item 4 says the same.
4. Shapes: a second finger during a drag is ignored by design (`src/input/shapes_logic.js`), so the piece is still dropped where the first finger lifts. The check expects that drop, the same as one finger. For B, P and F nothing from the drag is kept. A touch cancel keeps nothing in any game. Real system edge swipes cannot be tried.
5. Line games: the branch line gets thicker; Bridges: an underline appears; Shapes: the piece returns and the status says why, with no board mark; Lamps: a ring on lamps that light each other, a frame, underline and outline on a wrong number, a hollow square on a cell nothing can light (the last two measured or seen on screen).
6. Intermittent FAIL: in the full run Pearls at 360x640 scrolled 2px during a board drag. Two reruns of item 3 on the same build passed. The cause is not known, so the passes do not cancel the failure.
7. Item 21 (added with "My results", 2027-01-02, Chrome 159, a local `npm run preview` build, emulated 390x844 and 360x640): one solve per game by touch with a Clear and an Undo after the first step; one record with the expected move count and 2 button presses, the status line and the Help list show it, and a reload keeps it. Seen to FAIL three ways (`--falsify --only 21` for the first two, a scratch edit for the third): the record never stored; one solution step left out; Clear counted as a move (17 moves where the solve took 16). Not seen in a browser: a second solve, rotating, an app switch, a long idle gap and the hidden-page clock (the last three are covered by `test/stats.test.js` only).

## Deferred: needs a real phone (come back later)

Five items need a phone. Headless Chrome could not decide four of them (5, 11, 12, 17; owner, 2026-12-17: leave them for now). The fifth, item 3, failed once in headless Chrome and passed on rerun.

| # | What is still unknown | How to check on a phone |
|---|---|---|
| 3 | Whether the page can scroll during a board drag (Pearls scrolled 2px once at 360x640; cause unknown) | Scroll the page part-way if it can scroll, then draw several long drags, above all in Pearls, and watch for any page movement |
| 5 | Whether an edge swipe during a drag leaves anything stuck (second finger and cancelled touch behaved as described) | Start drawing, swipe in from the screen edge |
| 11 | Whether the board still responds after switching to another app and back (reload and rotate were fine) | Switch away mid-game, return, make a move |
| 12 | Whether the biggest boards can be played with a thumb without mis-taps | Play B 11x11, P 11x11, S 8x8, F 9x9, L 10x10 |
| 17 | What a screen reader actually says (names, status line, dialog and focus were fine) | Turn on VoiceOver or TalkBack, make one move, open help |

## Result

Record pass or fail per item, and any notes, in a pull request or an issue. Do not change "NOT YET RUN" to a pass without running the item on the device.
