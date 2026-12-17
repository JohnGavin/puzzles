# Phone checklist (all four games, one short list)

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. Headless desktop Chrome is not a phone: no real touch, no second finger, no system gestures, no Safari.

Use the live site, https://johngavin.github.io/puzzles/ , on one iPhone (Safari) and one Android phone (Chrome), in portrait, in light and dark mode. Device, OS and browser version: ______________________

Each check applies to every game unless the Games column says otherwise (B = Bridges, P = Pearls, S = Shapes, F = Fences). The four long lists (`m2_`, `m4_`, `shapes_`, `fences_device_checklist.md`) hold the detail for any item that fails.

| # | Check | Games | iPhone Safari | Android Chrome |
|---|-------|-------|---------------|----------------|
| 1 | Top row (Game, Size, Level, toggles, "?") sits on one line, nothing cut off, every control easy to hit with a thumb | all | NOT YET RUN | NOT YET RUN |
| 2 | Switch between all four games: each comes back at its own size, level and progress | all | NOT YET RUN | NOT YET RUN |
| 3 | Draw with one finger: a drag draws, the page never scrolls, zooms or selects text (B: drag island to island; P and F: drag cell to cell or dot to dot; S: drag a piece onto the board) | all | NOT YET RUN | NOT YET RUN |
| 4 | Tap actions work: B tap a bridge cycles 1, 2, none; P and F tap an edge for line, x, empty; S tap a placed piece returns it | all | NOT YET RUN | NOT YET RUN |
| 5 | Second finger during a drag, or a system gesture (swipe from the edge): nothing is kept, nothing is stuck | all | NOT YET RUN | NOT YET RUN |
| 6 | Undo, Redo, Clear: one Undo takes back one whole move; Clear empties the board and Undo brings it back | all | NOT YET RUN | NOT YET RUN |
| 7 | A rule broken (crossing, branch, wrong count, misfit): marked in more than colour, and the status line says why | all | NOT YET RUN | NOT YET RUN |
| 8 | Solve a board: status reads "Solved" and the marks turn green | all | NOT YET RUN | NOT YET RUN |
| 9 | Check reports without changing the board | P, F | NOT YET RUN | NOT YET RUN |
| 10 | Reset gives the next board (1 to 5) with an empty board; after the fifth it says it is a repeat | all | NOT YET RUN | NOT YET RUN |
| 11 | Reload the page: same game, board and moves. Rotate and switch apps: it redraws and still responds | all | NOT YET RUN | NOT YET RUN |
| 12 | Biggest board with a thumb (B 11x11, P 11x11, S 8x8, F 9x9): marks and pieces can be placed without mistakes | all | NOT YET RUN | NOT YET RUN |
| 13 | Every size and level loads at once (Shapes: an empty level is greyed out and cannot be chosen) | all | NOT YET RUN | NOT YET RUN |
| 14 | Grid lines and Circles toggles work and stay as set after a reload (no Circles for Pearls; no toggles for Fences) | B, P | NOT YET RUN | NOT YET RUN |
| 15 | Help ("?"): opens only when tapped, text matches the game, Close works, the page behind does not move, readable in dark mode and when rotated | all | NOT YET RUN | NOT YET RUN |
| 16 | Dark mode: numbers, pearls, lines, x marks and outlines stay readable; reduced motion on means nothing animates | all | NOT YET RUN | NOT YET RUN |
| 17 | Screen reader: Game, Size and Level lists are named; the status line is announced after a move; the help popup is a dialog and focus returns to "?" | all | NOT YET RUN | NOT YET RUN |
| 18 | Shapes only: the piece floats clear of the finger, a faint preview shows where it lands, a misfit goes back to the tray, touching pieces can be told apart without colour | S | NOT YET RUN | NOT YET RUN |

## Result

Record pass or fail per item, and any notes, in a pull request or an issue. Do not change "NOT YET RUN" to a pass without running the item on the device.
