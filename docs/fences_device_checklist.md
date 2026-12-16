# Fences real-device checklist

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. Headless desktop Chrome with synthetic touch events is not a phone: no real fingers, no system gestures, no Safari.

Set up as in `docs/m2_device_checklist.md`, or use the live site. Test in portrait, in light and dark mode.

A touch goes to the nearest edge, so the zone of one edge is one cell across. At 390 CSS px width that is about 59 px (5x5), 45 px (7x7) and 37 px (9x9); at 360 px, about 55, 42 and 34 px. So 9x9 is below 44 px, and 7x7 is below it at 360 px.

Device, OS and browser version: ______________________

## Items (one column per device)

| # | Check | iPhone Safari | Android Chrome |
|---|-------|---------------|----------------|
| 1 | Game list: Fences is offered; switching games keeps each game's size, level and progress | NOT YET RUN | NOT YET RUN |
| 2 | The top row stays on one line and no name is cut off | NOT YET RUN | NOT YET RUN |
| 3 | Drag from dot to dot: the line follows the finger, including turns; the page does not scroll or zoom | NOT YET RUN | NOT YET RUN |
| 4 | A fast drag leaves no gaps; a diagonal drag never draws a diagonal | NOT YET RUN | NOT YET RUN |
| 5 | Drag back over a line erases it; holding still between two dots does not flicker | NOT YET RUN | NOT YET RUN |
| 6 | Tap between two dots: line, then x, then empty. A wobbly tap does not count as a drag | NOT YET RUN | NOT YET RUN |
| 7 | Second finger during a drag: nothing from that drag is kept | NOT YET RUN | NOT YET RUN |
| 8 | System gesture during a drag (swipe from the edge): nothing is kept, no stuck line | NOT YET RUN | NOT YET RUN |
| 9 | One Undo removes one whole drag; Redo restores it; Clear empties the board and Undo brings it back | NOT YET RUN | NOT YET RUN |
| 10 | Dots, numbers, lines and x marks are sharp and readable in light and in dark mode | NOT YET RUN | NOT YET RUN |
| 11 | A branch (ring), a number with too many lines (underline), a closed loop with a number short, a second loop: thicker lines or a shape, not only colour, and the status line says why | NOT YET RUN | NOT YET RUN |
| 12 | Solve a board: status reads "Solved" and the loop and numbers turn green | NOT YET RUN | NOT YET RUN |
| 13 | Check reports without changing the board | NOT YET RUN | NOT YET RUN |
| 14 | Reset gives the next board (1 to 5) with an empty board, and after the fifth says it is a repeat | NOT YET RUN | NOT YET RUN |
| 15 | Reload the page: same game, board, lines and x marks | NOT YET RUN | NOT YET RUN |
| 16 | Help (?) shows the Fences text and it matches what the board does | NOT YET RUN | NOT YET RUN |
| 17 | 9x9 (zones about 37 px): lines and x marks can be placed with a thumb without mistakes | NOT YET RUN | NOT YET RUN |
| 18 | Outer edges can be tapped and drawn without triggering a browser gesture | NOT YET RUN | NOT YET RUN |
| 19 | Rotate and switch apps: the board redraws and still responds | NOT YET RUN | NOT YET RUN |
| 20 | Screen reader: the status line is announced after a move | NOT YET RUN | NOT YET RUN |

## Result

Record pass or fail per item, and any notes, in the pull request. Do not change "NOT YET RUN" to a pass without running the item on the device.
