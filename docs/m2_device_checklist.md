# M2 real-device checklist (Bridges play)

Status of every item below: **NOT YET RUN**. Nothing here was tested on a real phone by the author of the code (headless desktop Chrome is not a phone). M2 acceptance (issue #1) is pending the owner running it on one iPhone (Safari) and one Android phone (Chrome).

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
| 4 | Refused crossing: try to draw a bridge across an existing one: it is refused, the line flashes, the numbers involved turn red and underlined, the status line says why | NOT YET RUN | NOT YET RUN |
| 5 | Refused over island / diagonal: drag to an island that is not the next one in line: refused with a message; the flash does not cover a number | NOT YET RUN | NOT YET RUN |
| 6 | Second finger: start a drag, touch a second finger down: the stroke is dropped and nothing is drawn on lift | NOT YET RUN | NOT YET RUN |
| 7 | Cancel: start a drag, then trigger a system gesture (swipe from the edge): nothing is drawn, no stuck preview | NOT YET RUN | NOT YET RUN |
| 8 | Rotate to landscape and back: the board redraws at the right size, numbers stay crisp, no blank canvas | NOT YET RUN | NOT YET RUN |
| 9 | Tab switch / app switch and return: the board is still there and still responds | NOT YET RUN | NOT YET RUN |
| 10 | Undo and Redo work, and are disabled when there is nothing to undo or redo | NOT YET RUN | NOT YET RUN |
| 11 | Clear empties the board; Undo brings it back | NOT YET RUN | NOT YET RUN |
| 12 | Reset gives the next of the level's five puzzles ("Puzzle 2 of 5", and so on), with an empty board; after the fifth, the status line says it is a repeat | NOT YET RUN | NOT YET RUN |
| 13 | Reload the page: same puzzle and bridges. Switch size or level and back: same puzzle and bridges | NOT YET RUN | NOT YET RUN |
| 14 | Grid lines and Circles are off at first; each toggles on its own and stays as set after a reload | NOT YET RUN | NOT YET RUN |
| 15 | Numbers are big enough to read at arm's length; bridges (also double ones) stop short of them, with circles on and off | NOT YET RUN | NOT YET RUN |
| 16 | Solve a puzzle: the status line reads "Solved", the numbers turn green (and the circles, if on) | NOT YET RUN | NOT YET RUN |
| 17 | 11x11 (cells about 34 CSS px on a 390 px screen): islands, including diagonal neighbours, can be hit with a thumb without mistakes; bridges can be tapped | NOT YET RUN | NOT YET RUN |
| 18 | Every size (5, 7, 9, 11) at easy, medium and hard loads at once (no "Generating" wait) | NOT YET RUN | NOT YET RUN |
| 19 | Dark mode: switch the phone to dark mode; colours follow, bridges and numbers (including red and green) stay readable | NOT YET RUN | NOT YET RUN |
| 20 | Reduced motion on: nothing animates | NOT YET RUN | NOT YET RUN |
| 21 | WebGL missing (optional, desktop only: disable hardware acceleration): a visible message replaces the board | NOT YET RUN | NOT YET RUN |
| 22 | Screen reader (VoiceOver / TalkBack): the status line is announced after a move | NOT YET RUN | NOT YET RUN |

## Result

Record pass/fail per item above, and any notes, in the pull request. Do not change "NOT YET RUN" to a pass without running the item on the device.
