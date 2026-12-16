// Help popup logic. Pure: no DOM. help.js is the thin browser glue.
//
// State is {open, game}. Opening is opt-in (never automatic). When the game
// changes while the popup is open, the popup shows the new game's help in place;
// with a modal dialog the page behind is inert, so this is a safety net rather
// than something a player can trigger.

import { HELP } from './help_text.js';

export const initialHelp = Object.freeze({ open: false, game: null });

export const openHelp = (state, game) => ({ open: true, game });
export const closeHelp = (state) => ({ open: false, game: state.game });
export const switchGame = (state, game) => ({ open: state.open, game });

// Where focus goes for a state change: into the popup when it opens, back to the
// "?" button when it closes, nowhere otherwise.
export function focusTarget(before, after) {
  if (!before.open && after.open) return 'dialog';
  if (before.open && !after.open) return 'opener';
  return null;
}

// What the popup shows for a game: {title, sections: [{heading, text?, items?}]}.
export function helpView(game) {
  const entry = Object.hasOwn(HELP, game) ? HELP[game] : undefined;
  if (!entry) throw new Error(`no help text for game "${game}"`);
  return {
    title: `How to play ${game[0].toUpperCase()}${game.slice(1)}`,
    sections: [
      { heading: 'Goal', text: entry.goal },
      { heading: 'Rules', items: entry.rules },
      { heading: 'Controls', items: entry.controls },
    ],
  };
}

// Every line a game shows: goal, rules and controls.
export const helpLines = (game) => {
  const e = HELP[game];
  return [e.goal, ...e.rules, ...e.controls];
};
