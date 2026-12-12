# M2 real-device checklist (Bridges play)

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code. M2 acceptance (issue #1) is pending the owner running it on one iPhone (Safari) and one Android phone (Chrome).

## Setup

```sh
nix-shell shell.nix --run "npm ci --ignore-scripts"
nix-shell shell.nix --run "npm run build"
nix-shell shell.nix --run "npm run preview -- --host"
```

Open the printed LAN address on the phone. Trusted LAN only; never serve the dev server. Test in portrait, in light and dark mode.

Device, OS and browser version: ______________________

## Items (one column per device)

| # | Check | iPhone Safari | Android Chrome |
|---|-------|---------------|----------------|
| 1 | First frame: the board appears in under 1 s after load, numbers are crisp (not blurred) | NOT YET RUN | NOT YET RUN |
| 2 | Drag a bridge: press an island, drag to a neighbouring island in line, lift: one bridge appears; the page does not scroll or zoom during the drag | NOT YET RUN | NOT YET RUN |
| 3 | Tap cycle: repeat the same drag (or tap the bridge): 1 bridge, then 2, then none | NOT YET RUN | NOT YET RUN |
| 4 | Refused crossing: try to draw a bridge across an existing one: it is refused, both bridges flash, the status line says why | NOT YET RUN | NOT YET RUN |
| 5 | Refused over island / diagonal: drag to an island that is not the next one in line: refused with a message | NOT YET RUN | NOT YET RUN |
| 6 | Second finger: start a drag, touch a second finger down: the stroke is dropped and nothing is drawn on lift | NOT YET RUN | NOT YET RUN |
| 7 | Cancel: start a drag, then trigger a system gesture (swipe from the edge): nothing is drawn, no stuck preview | NOT YET RUN | NOT YET RUN |
| 8 | Rotate to landscape and back: the board redraws at the right size, no blank canvas | NOT YET RUN | NOT YET RUN |
| 9 | Tab switch / app switch and return: the board is still there and still responds | NOT YET RUN | NOT YET RUN |
| 10 | Undo and Redo buttons work, and are disabled when there is nothing to undo or redo | NOT YET RUN | NOT YET RUN |
| 11 | Reset clears the board; Undo brings it back | NOT YET RUN | NOT YET RUN |
| 12 | Reload the page: the bridges you drew are still there (saved progress); picking another puzzle and coming back also keeps them | NOT YET RUN | NOT YET RUN |
| 13 | Solve puzzle #1 (the 5x5): the status line reads "Solved", the island rings turn green | NOT YET RUN | NOT YET RUN |
| 14 | Largest puzzle (8x8, #3 and #4): each cell is at least 44 CSS px wide on a 390 px screen and island numbers can be hit with a thumb | NOT YET RUN | NOT YET RUN |
| 15 | Dark mode: switch the phone to dark mode; colours follow, bridges and numbers stay readable | NOT YET RUN | NOT YET RUN |
| 16 | Reduced motion on: nothing animates | NOT YET RUN | NOT YET RUN |
| 17 | WebGL missing (optional, desktop only: disable hardware acceleration): a visible message replaces the board | NOT YET RUN | NOT YET RUN |
| 18 | Screen reader (VoiceOver / TalkBack): the status line is announced after a move | NOT YET RUN | NOT YET RUN |

## Result

Record pass/fail per item above, and any notes, in the pull request. Do not change "NOT YET RUN" to a pass without running the item on the device.
