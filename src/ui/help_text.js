// The help text: the one home for it, keyed by game id (see GAME_IDS in
// games.js). Pure data. Each entry is a one-line goal, the rules and the
// controls; the popup reads it through help_logic.js and nothing else copies it.
//
// Limits (checked in test/help.test.js): goal + rules + controls is at most
// MAX_LINES lines per game, each at most MAX_LINE_CHARS characters.

export const MAX_LINES = 8;
export const MAX_LINE_CHARS = 110;

export const HELP = Object.freeze({
  bridges: {
    goal: 'Join all the islands into one connected group with bridges.',
    rules: [
      'A number is how many bridges touch that island.',
      'Bridges run straight, to the next island up, down, left or right.',
      'At most 2 bridges join the same two islands.',
      'Bridges never cross each other or pass over an island.',
    ],
    controls: [
      'Drag from an island to the next one: 1 bridge, again for 2, again for none.',
      'Tap a bridge to change it the same way.',
    ],
  },
  pearls: {
    goal: 'Draw one closed loop through cell centres that passes every pearl (the circles).',
    rules: [
      'The loop never branches or crosses itself.',
      'White pearl: the loop goes straight through it, and turns in the cell just before or after it (or both).',
      'Black pearl: the loop turns on it, then runs straight through the next cell on both sides.',
    ],
    controls: [
      'Drag from cell to cell to draw. Drag back over a line to erase it.',
      'Tap near the edge between two cells to mark an x (no line here). Tap an x or a line to clear it.',
    ],
  },
  shapes: {
    goal: 'Fit every piece into the square board so that it is exactly full.',
    rules: [
      'Use every piece once: no overlaps, nothing over the edge, no gaps.',
      'Pieces are never turned or flipped.',
    ],
    controls: [
      'Drag a piece from the tray. It floats above your finger; a faint preview shows where it will snap.',
      'Lift to drop it. If it does not fit, it goes back to the tray.',
      'Drag a placed piece to move it. Tap it, or drag it off the board, to return it to the tray.',
    ],
  },
  fences: {
    goal: 'Draw one closed loop from dot to dot so that every number is right.',
    rules: [
      'A number is how many of the four sides of its cell the loop uses.',
      'A cell with no number can have any number of its sides used.',
      'The loop never branches or crosses itself, and there is only one loop.',
    ],
    controls: [
      'Drag from dot to dot to draw. Drag back over a line to erase it.',
      'Tap between two dots: a line, then an x (no line here), then empty again.',
    ],
  },
  lamps: {
    goal: 'Put lamps in white cells until every white cell is lit.',
    rules: [
      'A lamp lights its own row and column, as far as the next black wall.',
      'No lamp may light another lamp.',
      'A number on a wall is how many lamps sit beside it: up, down, left and right.',
      'A wall with no number can have any number of lamps beside it.',
    ],
    controls: ['Tap a white cell: a lamp, then an x (no lamp here), then empty again.'],
  },
});
