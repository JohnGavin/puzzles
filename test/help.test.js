import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAME_IDS } from '../src/ui/games.js';
import { HELP, MAX_LINES, MAX_LINE_CHARS } from '../src/ui/help_text.js';
import { initialHelp, openHelp, closeHelp, switchGame, focusTarget, helpView, helpLines } from '../src/ui/help_logic.js';

test('every game the app offers has help text, within the line limits', () => {
  for (const id of GAME_IDS) {
    assert.ok(Object.hasOwn(HELP, id), `no help text for ${id}`);
    const entry = HELP[id];
    assert.equal(typeof entry.goal, 'string', `${id}: goal`);
    assert.ok(entry.rules.length > 0, `${id}: rules`);
    assert.ok(entry.controls.length > 0, `${id}: controls`);
    const lines = helpLines(id);
    assert.ok(lines.length <= MAX_LINES, `${id}: ${lines.length} lines`);
    for (const line of lines) {
      assert.ok(line.trim().length > 0 && line.length <= MAX_LINE_CHARS, `${id}: bad line "${line}"`);
    }
  }
});

test('help text has no entry for a game the app does not offer', () => {
  assert.deepEqual(Object.keys(HELP).sort(), [...GAME_IDS].sort());
});

test('the popup uses only the generic game names', () => {
  const text = GAME_IDS.flatMap((id) => [helpView(id).title, ...helpLines(id)]).join('\n');
  assert.doesNotMatch(text, /masyu|hashi|akari|light up|nikoli|conceptis/i);
});

test('helpView gives a title and the three sections, and refuses an unknown game', () => {
  const v = helpView('pearls');
  assert.equal(v.title, 'How to play Pearls');
  assert.deepEqual(v.sections.map((s) => s.heading), ['Goal', 'Rules', 'Controls']);
  assert.equal(v.sections[0].text, HELP.pearls.goal);
  assert.deepEqual(v.sections[2].items, HELP.pearls.controls);
  assert.throws(() => helpView('nonsense'), /no help text/);
  assert.throws(() => helpView('constructor'), /no help text/);
});

test('opening is opt-in: the initial state is closed', () => {
  assert.equal(initialHelp.open, false);
});

test('open, close and focus', () => {
  const opened = openHelp(initialHelp, 'bridges');
  assert.deepEqual(opened, { open: true, game: 'bridges' });
  assert.equal(focusTarget(initialHelp, opened), 'dialog');
  const closed = closeHelp(opened);
  assert.deepEqual(closed, { open: false, game: 'bridges' });
  assert.equal(focusTarget(opened, closed), 'opener');
  assert.equal(focusTarget(closed, closed), null);
  assert.equal(focusTarget(opened, opened), null);
});

test('changing game while open shows that game in place; while closed it stays closed', () => {
  const opened = openHelp(initialHelp, 'bridges');
  const moved = switchGame(opened, 'shapes');
  assert.deepEqual(moved, { open: true, game: 'shapes' });
  assert.equal(focusTarget(opened, moved), null);
  const closed = switchGame(closeHelp(opened), 'pearls');
  assert.equal(closed.open, false);
  assert.equal(closed.game, 'pearls');
});

test('the state functions do not change their input', () => {
  const opened = Object.freeze(openHelp(initialHelp, 'bridges'));
  assert.doesNotThrow(() => {
    closeHelp(opened);
    switchGame(opened, 'pearls');
  });
  assert.equal(opened.open, true);
});
