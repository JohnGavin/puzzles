# Phone checklist (all four games, one short list)

Status of every item on a real phone: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. The last column is a scripted run in headless desktop Chrome (see below). Headless desktop Chrome is not a phone: no real touch, no second finger, no system gestures, no Safari.

Use the live site, https://johngavin.github.io/puzzles/ , on one iPhone (Safari) and one Android phone (Chrome), in portrait, in light and dark mode. Device, OS and browser version: ______________________

Each check applies to every game unless the Games column says otherwise (B = Bridges, P = Pearls, S = Shapes, F = Fences). The four long lists (`m2_`, `m4_`, `shapes_`, `fences_device_checklist.md`) hold the detail for any item that fails.

| # | Check | Games | iPhone Safari | Android Chrome | Headless Chrome |
|---|-------|-------|---------------|----------------|-----------------|
| 1 | Top row (Game, Size, Level, toggles, "?") sits on one line, nothing cut off, every control easy to hit with a thumb | all | NOT YET RUN | NOT YET RUN | PASS (2) |
| 2 | Switch between all four games: each comes back at its own size, level and progress | all | NOT YET RUN | NOT YET RUN | PASS |
| 3 | Draw with one finger: a drag draws, the page never scrolls, zooms or selects text (B: drag island to island; P and F: drag cell to cell or dot to dot; S: drag a piece onto the board) | all | NOT YET RUN | NOT YET RUN | PASS |
| 4 | Tap actions work: B tap a bridge cycles 1, 2, none; P and F tap an edge for line, x, empty; S tap a placed piece returns it | all | NOT YET RUN | NOT YET RUN | PASS (3) |
| 5 | Second finger during a drag, or a system gesture (swipe from the edge): nothing is kept, nothing is stuck | all | NOT YET RUN | NOT YET RUN | FAIL for S; CANNOT-TELL for B, P, F (4) |
| 6 | Undo, Redo, Clear: one Undo takes back one whole move; Clear empties the board and Undo brings it back | all | NOT YET RUN | NOT YET RUN | PASS |
| 7 | A rule broken (crossing, branch, wrong count, misfit): marked in more than colour, and the status line says why | all | NOT YET RUN | NOT YET RUN | PASS (5) |
| 8 | Solve a board: status reads "Solved" and the marks turn green | all | NOT YET RUN | NOT YET RUN | PASS |
| 9 | Check reports without changing the board | P, F | NOT YET RUN | NOT YET RUN | PASS |
| 10 | Reset gives the next board (1 to 5) with an empty board; after the fifth it says it is a repeat | all | NOT YET RUN | NOT YET RUN | PASS |
| 11 | Reload the page: same game, board and moves. Rotate and switch apps: it redraws and still responds | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: reload and rotate ok; app switch not seen |
| 12 | Biggest board with a thumb (B 11x11, P 11x11, S 8x8, F 9x9): marks and pieces can be placed without mistakes | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: no thumb |
| 13 | Every size and level loads at once (Shapes: an empty level is greyed out and cannot be chosen) | all | NOT YET RUN | NOT YET RUN | PASS (desktop speed) |
| 14 | Grid lines and Circles toggles work and stay as set after a reload (no Circles for Pearls; no toggles for Fences) | B, P | NOT YET RUN | NOT YET RUN | PASS |
| 15 | Help ("?"): opens only when tapped, text matches the game, Close works, the page behind does not move, readable in dark mode and when rotated | all | NOT YET RUN | NOT YET RUN | PASS (Chrome only) |
| 16 | Dark mode: numbers, pearls, lines, x marks and outlines stay readable; reduced motion on means nothing animates | all | NOT YET RUN | NOT YET RUN | PASS (contrast measured) |
| 17 | Screen reader: Game, Size and Level lists are named; the status line is announced after a move; the help popup is a dialog and focus returns to "?" | all | NOT YET RUN | NOT YET RUN | CANNOT-TELL: names, live line, dialog, focus ok; speech not heard |
| 18 | Shapes only: the piece floats clear of the finger, a faint preview shows where it lands, a misfit goes back to the tray, touching pieces can be told apart without colour | S | NOT YET RUN | NOT YET RUN | PASS |

## Headless Chrome run

`node tools/phone_check.mjs` (Chrome 159, live site at commit ecbffb5, emulated 390x844 and 360x640, emulated touch, 2026-12-17). `--falsify` plants a fault for items 1, 3, 5, 7, 8, 15, 16 and 17; all eight turned to FAIL. The other items have not been seen to fail. A PASS here is not a phone PASS.

1. Items not marked otherwise ran for every game in the Games column.
2. "?" is in the second row, with Undo to Check, not in the top row as item 1 says. Both rows stay on one line.
3. A Pearls tap cycles x, empty and never draws a line (as its help says); the item 4 wording says line, x, empty.
4. Shapes: a second finger during a drag is ignored by design (`src/input/shapes_logic.js`), so lifting both still places the piece. The item says nothing is kept. A touch cancel keeps nothing. Real system edge swipes cannot be tried.
5. Line games: the branch line gets thicker; Bridges: an underline appears; Shapes: the piece returns and the status says why, with no board mark.

## Result

Record pass or fail per item, and any notes, in a pull request or an issue. Do not change "NOT YET RUN" to a pass without running the item on the device.
