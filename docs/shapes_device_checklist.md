# Shapes real-device checklist

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. Headless desktop Chrome at a phone's screen size is not a phone: no real touch, no thumb covering the screen, no browser bars, no Safari.

Set up as in `docs/m2_device_checklist.md`, or use the live site. Test in portrait, in light and dark mode.

Device, OS and browser version: ______________________

## Items (one column per device)

| # | Check | iPhone Safari | Android Chrome |
|---|-------|---------------|----------------|
| 1 | Game list: switch to Shapes and back; Bridges and Pearls progress is unchanged | NOT YET RUN | NOT YET RUN |
| 2 | Board, tray, lists, buttons and status line are all on screen at once, with the browser bars showing | NOT YET RUN | NOT YET RUN |
| 3 | Every tray piece can be picked up first time with a thumb, including the small ones | NOT YET RUN | NOT YET RUN |
| 4 | While dragging, the piece floats clear of the finger and can be seen whole | NOT YET RUN | NOT YET RUN |
| 5 | The faint preview shows where it will land; it can be placed on the top and bottom rows | NOT YET RUN | NOT YET RUN |
| 6 | The page never scrolls, zooms or selects text during a drag | NOT YET RUN | NOT YET RUN |
| 7 | A piece dropped where it does not fit goes back to the tray | NOT YET RUN | NOT YET RUN |
| 8 | A placed piece can be moved by dragging, and returned by a tap or by dragging it off the board | NOT YET RUN | NOT YET RUN |
| 9 | A second finger during a drag changes nothing | NOT YET RUN | NOT YET RUN |
| 10 | System gesture during a drag (swipe from the edge): nothing changes, no stuck piece | NOT YET RUN | NOT YET RUN |
| 11 | One Undo takes back one drop; Redo restores it; Clear empties the board and Undo brings it back | NOT YET RUN | NOT YET RUN |
| 12 | Touching pieces can be told apart by their outlines, in light and dark mode, also without colour (greyscale filter) | NOT YET RUN | NOT YET RUN |
| 13 | Solve a board: status reads "Solved" and the outlines turn green | NOT YET RUN | NOT YET RUN |
| 14 | Reset gives the next board (1 to 5) with an empty board, then says it is a repeat | NOT YET RUN | NOT YET RUN |
| 15 | Reload the page: same game, board and placed pieces | NOT YET RUN | NOT YET RUN |
| 16 | 8x8: squares are big enough to aim at; the tray pieces are readable | NOT YET RUN | NOT YET RUN |
| 17 | In the Level list, an empty level is greyed out and cannot be chosen | NOT YET RUN | NOT YET RUN |
| 18 | Rotate and switch apps: the screen is laid out again and still responds | NOT YET RUN | NOT YET RUN |
| 19 | Screen reader: the lists are named Game, Size and Level; the status line is announced after a move | NOT YET RUN | NOT YET RUN |

## Help button (added with the "?" popup; all three games)

Status of every item below: **NOT YET RUN**. Repeat on Bridges, Pearls and Shapes.

| # | Check | iPhone Safari | Android Chrome |
|---|-------|---------------|----------------|
| H1 | The "?" button is the last button in the row, easy to hit with a thumb, and "Check" still reads fully | NOT YET RUN | NOT YET RUN |
| H2 | Tap "?": the popup opens with the current game's help, readable without scrolling or with only a short scroll | NOT YET RUN | NOT YET RUN |
| H3 | Tap "Close": it closes; the board still works at once | NOT YET RUN | NOT YET RUN |
| H4 | Dragging or swiping on the dark area behind the popup does not scroll or move the page or the board | NOT YET RUN | NOT YET RUN |
| H5 | Light and dark mode: text and Close are readable | NOT YET RUN | NOT YET RUN |
| H6 | The popup never opens by itself, also on a first visit | NOT YET RUN | NOT YET RUN |
| H7 | Screen reader: "Help" button announced; the popup is announced as a dialog named "How to play ..."; focus starts on Close and returns to "?" afterwards | NOT YET RUN | NOT YET RUN |
| H8 | Rotate the phone with the popup open: it stays on screen and Close is reachable | NOT YET RUN | NOT YET RUN |
| H9 | Top row (all games): Game, Size, Level and the Grid / Circles toggles sit on one row without wrapping, each at least 44 px, and each toggle can be hit first time | NOT YET RUN | NOT YET RUN |
| H10 | The game name is no longer shown as a heading; the screen reader still announces the Game list, and the page title is the game name | NOT YET RUN | NOT YET RUN |

## Result

Record pass or fail per item, and any notes, in the pull request. Do not change "NOT YET RUN" to a pass without running the item on the device.
