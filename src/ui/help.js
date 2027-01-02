// The help popup: a native modal <dialog>, opened only by the "?" button.
// Browser-only glue; what it says and when focus moves is in help_logic.js and
// help_text.js. A modal dialog makes the page behind inert (no clicks, no drags,
// no focus), and Esc closes it natively.

import './help.css';
import { initialHelp, openHelp, closeHelp, switchGame, focusTarget, helpView } from './help_logic.js';

const OPEN_CLASS = 'help-open'; // on <html>: stops the page scrolling behind the popup

function fill(els, game, extra) {
  const view = helpView(game);
  els.title.textContent = view.title;
  els.body.replaceChildren(
    ...[...view.sections, ...extra()].flatMap((s) => {
      const heading = document.createElement('h3');
      heading.textContent = s.heading;
      const content = document.createElement(s.items ? 'ul' : 'p');
      if (s.items) {
        for (const text of s.items) {
          const li = document.createElement('li');
          li.textContent = text;
          content.append(li);
        }
      } else {
        content.textContent = s.text;
      }
      return [heading, content];
    }),
  );
}

// els: {opener, dialog, title, body, close}. getGame() -> the current game id.
// getExtra() -> more sections ({heading, items} or {heading, text}) after the
// help text, read each time the popup is filled (the player's results).
export function createHelp(els, getGame, getExtra = () => []) {
  const { opener, dialog } = els;
  if (typeof dialog.showModal !== 'function') {
    opener.hidden = true; // no <dialog> support: no button rather than a dead one
    return { setGame() {} };
  }
  let state = initialHelp;
  const move = (next) => {
    const focus = focusTarget(state, next);
    state = next;
    if (focus === 'dialog') {
      fill(els, state.game, getExtra);
      document.documentElement.classList.add(OPEN_CLASS);
      dialog.showModal();
      els.close.focus();
    } else if (focus === 'opener') {
      document.documentElement.classList.remove(OPEN_CLASS);
      opener.focus();
    } else if (state.open) {
      fill(els, state.game, getExtra);
    }
  };

  opener.addEventListener('click', () => move(openHelp(state, getGame())));
  els.close.addEventListener('click', () => dialog.close());
  // Fires for Close, Esc and any other way of closing.
  dialog.addEventListener('close', () => {
    if (state.open) move(closeHelp(state));
  });
  // iOS lets a drag on the dark backdrop scroll the page behind: stop it there.
  dialog.addEventListener(
    'touchmove',
    (ev) => {
      if (ev.target === dialog) ev.preventDefault();
    },
    { passive: false },
  );

  return {
    setGame(game) {
      move(switchGame(state, game));
    },
  };
}
