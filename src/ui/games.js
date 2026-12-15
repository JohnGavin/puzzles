// What differs between the games, behind one interface, so the page code
// (main.js) is the same for all. Pure: storage, seeds, the generator and the
// pools are passed in.

import { check as checkBridges } from '../core/bridges/rules.js';
import { SIZES, DIFFICULTIES } from '../core/bridges/difficulty.js';
import * as bridgesSave from '../core/save.js';
import { check as checkPearls } from '../core/pearls/rules.js';
import * as pearlsSave from '../core/pearls/save.js';
import { POOL_SIZES, POOL_LEVELS, nearestLevel } from '../core/pearls/pool.js';
import { check as checkShapes } from '../core/shapes/rules.js';
import * as shapesSave from '../core/shapes/save.js';
import * as shapesPools from '../core/shapes/pool.js';
import { shapesStroke } from '../input/shapes_logic.js';
import { createShapesSession } from './shapes_session.js';
import { layoutShapes } from './shapes_layout.js';
import { buildShapesView, shapesStatusText, DOES_NOT_FIT } from './shapes_viewmodel.js';
import { strokeEvent, initialStroke, cycleBridge } from '../input/logic.js';
import { pearlStroke, initialPearlStroke } from '../input/pearls_logic.js';
import { createSession } from './session.js';
import { createPearlsSession } from './pearls_session.js';
import { buildView, statusText, refusalText } from './viewmodel.js';
import { buildPearlsView, pearlsStatusText } from './pearls_viewmodel.js';

export const GAME_KEY = 'games.v1.current';
export const GAME_IDS = Object.freeze(['bridges', 'pearls', 'shapes']);
export const readGame = (text) => (GAME_IDS.includes(text) ? text : 'bridges');

// apply(effect, puzzle, state) -> {next?, preview, flash?, message?}
//   next     the new state to commit (one undo step)
//   preview  what to show while a drag is in progress (null: nothing)

function bridgesGame({ get, set, newSeed, make }) {
  const session = createSession({ get, set, newSeed, ...(make ? { make } : {}) });
  return {
    id: 'bridges',
    title: 'Bridges',
    sizes: SIZES,
    levels: DIFFICULTIES,
    hasCircles: true,
    generates: true, // slow enough to show a message first
    empty: [],
    readSettings: () => bridgesSave.readSettings(get(bridgesSave.SETTINGS_KEY)),
    writeSettings: (s) => set(bridgesSave.SETTINGS_KEY, bridgesSave.serialiseSettings(s)),
    available: () => true,
    nearest: (level) => level,
    canReset: () => true,
    resume(level) {
      const e = session.resume(level);
      return e && { puzzle: e.puzzle, state: e.bridges, note: e.note };
    },
    open(level) {
      const e = session.open(level);
      return { puzzle: e.puzzle, state: e.bridges, note: e.note };
    },
    fresh(level) {
      const e = session.fresh(level);
      return { puzzle: e.puzzle, state: e.bridges, note: e.note };
    },
    save: (level, state) => session.saveBridges(level, state),
    blank: ({ size }) => ({ width: size, height: size, islands: [] }),
    check: (puzzle, state) => checkBridges(puzzle, state),
    view: (puzzle, state, result, extras) => buildView(puzzle, state, result, extras),
    statusText,
    describe: (p) => `Bridges board, ${p.width} by ${p.height}, ${p.islands.length} islands`,
    stroke: (stroke, puzzle, state, ev) => strokeEvent(stroke ?? initialStroke, puzzle, state, ev),
    apply(effect, puzzle, state) {
      if (effect.type === 'preview') {
        return { preview: effect.to === null ? null : { from: effect.from, to: effect.to } };
      }
      if (effect.type === 'cycle') {
        const r = cycleBridge(puzzle, state, effect.a, effect.b);
        if (r.ok) return { next: r.bridges, preview: null };
        return { preview: null, flash: [{ a: r.a, b: r.b }, ...(r.with ? [r.with] : [])], message: refusalText(r.reason) };
      }
      if (effect.type === 'refused') {
        return { preview: null, flash: [{ a: effect.a, b: effect.b }], message: refusalText(effect.reason) };
      }
      return { preview: null };
    },
  };
}

function pearlsGame({ get, set, pool }) {
  const session = createPearlsSession({ get, set, pool });
  return {
    id: 'pearls',
    title: 'Pearls',
    sizes: POOL_SIZES,
    levels: POOL_LEVELS,
    hasCircles: false,
    generates: false,
    empty: pearlsSave.EMPTY_STATE,
    readSettings: () => pearlsSave.readSettings(get(pearlsSave.SETTINGS_KEY)),
    writeSettings: (s) => set(pearlsSave.SETTINGS_KEY, pearlsSave.serialiseSettings(s)),
    available: (level) => session.count(level) > 0,
    nearest: (level) => nearestLevel(pool, level) ?? level,
    canReset: (level) => session.count(level) > 1,
    resume: session.resume,
    open: session.open,
    fresh: session.fresh,
    save: session.save,
    blank: ({ size }) => ({ topology: { kind: 'square', w: size, h: size }, pearls: [] }),
    check: (puzzle, state) => checkPearls(puzzle, state.lines.map(pearlsSave.segmentOf)),
    view: (puzzle, state, result, extras) => buildPearlsView(puzzle, extras.preview ?? state, result, extras),
    statusText: pearlsStatusText,
    describe: (p) => `Pearls board, ${p.topology.w} by ${p.topology.h}, ${p.pearls.length} pearls`,
    stroke: (stroke, puzzle, state, ev) =>
      pearlStroke(stroke ?? initialPearlStroke, { width: puzzle.topology.w, height: puzzle.topology.h }, state, ev),
    apply(effect) {
      if (effect.type === 'preview') return { preview: effect.state };
      if (effect.type === 'commit') return { next: effect.state, preview: null };
      return { preview: null };
    },
  };
}

function shapesGame({ get, set, shapesPool }) {
  const session = createShapesSession({ get, set, pool: shapesPool });
  return {
    id: 'shapes',
    title: 'Shapes',
    sizes: shapesPools.POOL_SIZES,
    levels: shapesPools.POOL_LEVELS,
    hasCircles: false,
    hasGrid: false, // the squares are always drawn
    generates: false,
    pixels: true, // pointer events in canvas pixels; the canvas fills the screen
    noneLabel: 'none found',
    empty: shapesSave.EMPTY_STATE,
    readSettings: () => shapesSave.readSettings(get(shapesSave.SETTINGS_KEY)),
    writeSettings: (s) => set(shapesSave.SETTINGS_KEY, shapesSave.serialiseSettings(s)),
    available: (level) => session.count(level) > 0,
    nearest: (level) => shapesPools.nearestLevel(shapesPool, level) ?? level,
    canReset: (level) => session.count(level) > 1,
    resume: session.resume,
    open: session.open,
    fresh: session.fresh,
    save: session.save,
    blank: ({ size }) => ({ size, pieces: [] }),
    check: (puzzle, state) => checkShapes(puzzle, state),
    view: (puzzle, state, result, extras) => buildShapesView(puzzle, state, result, extras),
    statusText: shapesStatusText,
    describe: (p) => `Shapes board, ${p.size} by ${p.size}, ${p.pieces.length} pieces to fit`,
    // canvas: {w, h} in CSS pixels, for the board and tray layout.
    stroke: (stroke, puzzle, state, ev, canvas) =>
      shapesStroke(stroke ?? null, { puzzle, state, layout: layoutShapes(canvas.w, canvas.h, puzzle) }, ev),
    apply(effect) {
      if (effect.type === 'preview') return { preview: effect.drag };
      if (effect.type === 'commit') {
        return { next: effect.state, preview: null, ...(effect.refused ? { message: DOES_NOT_FIT } : {}) };
      }
      if (effect.type === 'refused') return { preview: null, message: DOES_NOT_FIT };
      return { preview: null };
    },
  };
}

// {get, set, newSeed, pool, shapesPool, make?} -> {bridges, pearls, shapes}
export function createGames(deps) {
  return { bridges: bridgesGame(deps), pearls: pearlsGame(deps), shapes: shapesGame(deps) };
}
