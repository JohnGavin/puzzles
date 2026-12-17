# Lamps real-device checklist

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. Headless desktop Chrome with synthetic touch events is not a phone: no real fingers, no system gestures, no Safari.

Set up as in `docs/m2_device_checklist.md`, or use the live site. Test in portrait, in light and dark mode.

A touch goes to the cell under it. At 390 CSS px width a cell is about 70 px (5x5), 51 px (7x7) and 37 px (10x10); at 360 px, about 64, 47 and 34 px. So 10x10 is below 44 px.

Device, OS and browser version: ______________________

## Items (one column per device)

| # | Check | iPhone Safari | Android Chrome |
|---|-------|---------------|----------------|
| 1 | Game list: Lamps is offered; switching games keeps each game's size, level and progress | NOT YET RUN | NOT YET RUN |
| 2 | The top row stays on one line and no name is cut off | NOT YET RUN | NOT YET RUN |
| 3 | Tap a white cell: lamp, then x, then empty. A tap on a wall does nothing | NOT YET RUN | NOT YET RUN |
| 4 | A slightly wobbly tap still counts; a drag does nothing, and the page does not scroll or zoom | NOT YET RUN | NOT YET RUN |
| 5 | Quick repeated taps on one cell do not zoom the page | NOT YET RUN | NOT YET RUN |
| 6 | Second finger or a system gesture during a tap: nothing changes | NOT YET RUN | NOT YET RUN |
| 7 | One Undo removes one tap; Redo restores it; Clear empties the board and Undo brings it back | NOT YET RUN | NOT YET RUN |
| 8 | Walls, numbers, lit cells, lamps and x marks are sharp and readable in light and in dark mode | NOT YET RUN | NOT YET RUN |
| 9 | Two lamps in line (rings), a number with too many lamps (frame and underline), a cell nothing can light (hollow square): a shape as well as colour, and the status line says why | NOT YET RUN | NOT YET RUN |
| 10 | Lit and dark cells are easy to tell apart, also outdoors | NOT YET RUN | NOT YET RUN |
| 11 | Solve a board: status reads "Solved" and the lamps turn green | NOT YET RUN | NOT YET RUN |
| 12 | Check reports without changing the board | NOT YET RUN | NOT YET RUN |
| 13 | Reset gives the next board (1 to 5) with an empty board, and after the fifth says it is a repeat; at 10x10 expert (one board) Reset is greyed | NOT YET RUN | NOT YET RUN |
| 14 | Expert is greyed out ("none found") at 5x5 and 7x7 | NOT YET RUN | NOT YET RUN |
| 15 | Reload the page: same game, board, lamps and x marks | NOT YET RUN | NOT YET RUN |
| 16 | Help (?) shows the Lamps text and it matches what the board does | NOT YET RUN | NOT YET RUN |
| 17 | 10x10 (cells about 34 to 37 px): lamps can be placed with a thumb without mistakes | NOT YET RUN | NOT YET RUN |
| 18 | Rotate and switch apps: the board redraws and still responds | NOT YET RUN | NOT YET RUN |
| 19 | Screen reader: the status line is announced after a move | NOT YET RUN | NOT YET RUN |

## Result

Record pass or fail per item, and any notes, in the pull request. Do not change "NOT YET RUN" to a pass without running the item on the device.
