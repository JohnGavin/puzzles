# M4 real-device checklist (Pearls play)

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. Headless desktop Chrome with mouse events is not a phone: no touch input, no second finger, no Safari. M4 acceptance (issue #1) is pending the owner running it on one iPhone (Safari) and one Android phone (Chrome).

Set up as in `docs/m2_device_checklist.md`, or use the live site. Test in portrait, in light and dark mode.

Device, OS and browser version: ______________________

## Items (one column per device)

| # | Check | iPhone Safari | Android Chrome |
|---|-------|---------------|----------------|
| 1 | Game list: switch between Bridges and Pearls; each comes back at its own size, level and progress | NOT YET RUN | NOT YET RUN |
| 2 | Bridges progress saved before this version is still there | NOT YET RUN | NOT YET RUN |
| 3 | Drag from cell to cell: the line follows the finger, including turns; the page does not scroll or zoom | NOT YET RUN | NOT YET RUN |
| 4 | A fast drag leaves no gaps; a diagonal drag never draws a diagonal | NOT YET RUN | NOT YET RUN |
| 5 | Drag back over a line erases it; holding still on a cell boundary does not flicker | NOT YET RUN | NOT YET RUN |
| 6 | Tap near the edge between two cells: an x appears; tap again: it goes. A tap on a line removes the line. A tap on a cell centre does nothing | NOT YET RUN | NOT YET RUN |
| 7 | Second finger during a drag: nothing from that drag is kept | NOT YET RUN | NOT YET RUN |
| 8 | System gesture during a drag (swipe from the edge): nothing is kept, no stuck line | NOT YET RUN | NOT YET RUN |
| 9 | One Undo removes one whole drag; Redo restores it; Clear empties the board and Undo brings it back | NOT YET RUN | NOT YET RUN |
| 10 | White and black pearls are clearly different, in light and in dark mode; lines and x marks are readable | NOT YET RUN | NOT YET RUN |
| 11 | A branch, a turn on a white pearl, a straight line through a black pearl: red lines or a red ring, and the status line says why | NOT YET RUN | NOT YET RUN |
| 12 | Solve a board: status reads "Solved" and the loop turns green | NOT YET RUN | NOT YET RUN |
| 13 | Check reports without changing the board | NOT YET RUN | NOT YET RUN |
| 14 | Reset gives the next board (1 to 5) with an empty board, and after the fifth says it is a repeat | NOT YET RUN | NOT YET RUN |
| 15 | Reload the page: same game, board, lines and x marks | NOT YET RUN | NOT YET RUN |
| 16 | Grid lines are off at first, toggle, and stay as set; there is no Circles box for Pearls | NOT YET RUN | NOT YET RUN |
| 17 | 11x11 (cells about 34 CSS px): lines and x marks can be placed with a thumb without mistakes | NOT YET RUN | NOT YET RUN |
| 18 | Every size at every level (including Expert) loads at once | NOT YET RUN | NOT YET RUN |
| 19 | Rotate and switch apps: the board redraws and still responds | NOT YET RUN | NOT YET RUN |
| 20 | Screen reader: the status line is announced after a move | NOT YET RUN | NOT YET RUN |

## Result

Record pass or fail per item, and any notes, in the pull request. Do not change "NOT YET RUN" to a pass without running the item on the device.
