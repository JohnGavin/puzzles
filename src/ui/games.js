// What differs between the games, behind one interface, so the page code
// (main.js) is the same for all. Pure: storage, seeds, the generator and the
// pools are passed in.

import { check as checkLamps } from '../core/lamps/rules.js';
import * as lampsSave from '../core/lamps/save.js';
import * as lampsPools from '../core/lamps/pool.js';
import { lampStroke, initialLampStroke } from '../input/lamps_logic.js';
import { createLampsSession } from './lamps_session.js';
import { buildLampsView, lampsStatusText } from './lamps_viewmodel.js';
import { check as checkFences } from '../core/fences/rules.js';
import * as fencesSave from '../core/fences/save.js';
import * as fencesPools from '../core/fences/pool.js';
import { segmentOf as fenceSegment } from '../core/fences/format.js';
import { fenceStroke, initialFenceStroke } from '../input/fences_logic.js';
import { createFencesSession } from './fences_session.js';
import { buildFencesView, fencesStatusText } from './fences_viewmodel.js';
import { check as checkBridges } from '../core/bridges/rules.js';
import {
  POOL_SIZES as BRIDGES_SIZES,
  POOL_LEVELS as BRIDGES_LEVELS,
  nearestLevel as nearestBridges,
  signature as bridgesSignature,
} from '../core/bridges/pool.js';
import * as bridgesSave from '../core/save.js';
import { check as checkPearls } from '../core/pearls/rules.js';
import * as pearlsSave from '../core/pearls/save.js';
import { POOL_SIZES, POOL_LEVELS, nearestLevel, signature as pearlsSignature } from '../core/pearls/pool.js';
import { compactId } from '../core/stats.js';
import { check as checkShapes } from '../core/shapes/rules.js';
import * as shapesSave from '../core/shapes/save.js';
import * as shapesPools from '../core/shapes/pool.js';
import { shapesStroke } from '../input/shapes_logic.js';
import { createShapesSession } from './shapes_session.js';
import { layoutShapes } from './shapes_layout.js';
import { buildShapesView, shapesStatusText, DOES_NOT_FIT } from './shapes_viewmodel.js';
import { strokeEvent, initialStroke, cycleBridge } from '../input/logic.js';
import { pearlStroke, initialPearlStroke } from '../input/pearls_logic.js';
import { createBridgesSession } from './bridges_session.js';
import { createPearlsSession } from './pearls_session.js';
import { buildView, statusText, refusalText } from './viewmodel.js';
import { buildPearlsView, pearlsStatusText } from './pearls_viewmodel.js';

export const GAME_KEY = 'games.v1.current';
export const GAME_IDS = Object.freeze(['bridges', 'pearls', 'shapes', 'fences', 'lamps']);
export const readGame = (text) => (GAME_IDS.includes(text) ? text : 'bridges');

// boardId(puzzle) -> a short text that names the board across sessions (the
//   pool signature, hashed when long); see src/core/stats.js
// apply(effect, puzzle, state) -> {next?, preview, flash?, message?}
//   next     the new state to commit (one undo step)
//   preview  what to show while a drag is in progress (null: nothing)

function bridgesGame({ get, set, bridgesPool }) {
  const session = createBridgesSession({ get, set, pool: bridgesPool });
  return {
    id: 'bridges',
    title: 'Bridges',
    sizes: BRIDGES_SIZES,
    levels: BRIDGES_LEVELS,
    hasCircles: true,
    noneLabel: 'none found',
    empty: [],
    readSettings: () => bridgesSave.readSettings(get(bridgesSave.SETTINGS_KEY)),
    writeSettings: (s) => set(bridgesSave.SETTINGS_KEY, bridgesSave.serialiseSettings(s)),
    available: (level) => session.count(level) > 0,
    nearest: (level) => nearestBridges(bridgesPool, level) ?? level,
    canReset: (level) => session.count(level) > 1,
    resume: session.resume,
    open: session.open,
    fresh: session.fresh,
    save: session.save,
    boardId: (p) => compactId(bridgesSignature(p)),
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
    boardId: (p) => compactId(pearlsSignature(p)),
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
    boardId: (p) => compactId(shapesPools.signature(p)),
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

function fencesGame({ get, set, fencesPool }) {
  const session = createFencesSession({ get, set, pool: fencesPool });
  return {
    id: 'fences',
    title: 'Fences',
    sizes: fencesPools.POOL_SIZES,
    levels: fencesPools.POOL_LEVELS,
    hasCircles: false,
    hasGrid: false, // a grid line would look like a line the player drew
    extraCells: 1, // the board is measured in dots, one more than its cells
    empty: fencesSave.EMPTY_STATE,
    readSettings: () => fencesSave.readSettings(get(fencesSave.SETTINGS_KEY)),
    writeSettings: (s) => set(fencesSave.SETTINGS_KEY, fencesSave.serialiseSettings(s)),
    available: (level) => session.count(level) > 0,
    nearest: (level) => fencesPools.nearestLevel(fencesPool, level) ?? level,
    canReset: (level) => session.count(level) > 1,
    resume: session.resume,
    open: session.open,
    fresh: session.fresh,
    save: session.save,
    boardId: (p) => compactId(fencesPools.signature(p)),
    blank: ({ size }) => ({ width: size, height: size, clues: [] }),
    check: (puzzle, state) => checkFences(puzzle, state.lines.map(fenceSegment)),
    view: (puzzle, state, result, extras) => buildFencesView(puzzle, extras.preview ?? state, result, extras),
    statusText: fencesStatusText,
    describe: (p) => `Fences board, ${p.width} by ${p.height}, ${p.clues.length} numbers`,
    stroke: (stroke, puzzle, state, ev) => fenceStroke(stroke ?? initialFenceStroke, puzzle.width, state, ev),
    apply(effect) {
      if (effect.type === 'preview') return { preview: effect.state };
      if (effect.type === 'commit') return { next: effect.state, preview: null };
      return { preview: null };
    },
  };
}

function lampsGame({ get, set, lampsPool }) {
  const session = createLampsSession({ get, set, pool: lampsPool });
  return {
    id: 'lamps',
    title: 'Lamps',
    sizes: lampsPools.POOL_SIZES,
    levels: lampsPools.POOL_LEVELS,
    hasCircles: false,
    hasGrid: false, // the cells are always drawn
    noneLabel: 'none found',
    empty: lampsSave.EMPTY_STATE,
    readSettings: () => lampsSave.readSettings(get(lampsSave.SETTINGS_KEY)),
    writeSettings: (s) => set(lampsSave.SETTINGS_KEY, lampsSave.serialiseSettings(s)),
    available: (level) => session.count(level) > 0,
    nearest: (level) => lampsPools.nearestLevel(lampsPool, level) ?? level,
    canReset: (level) => session.count(level) > 1,
    resume: session.resume,
    open: session.open,
    fresh: session.fresh,
    save: session.save,
    boardId: (p) => compactId(lampsPools.signature(p)),
    blank: ({ size }) => ({ width: size, height: size, walls: [] }),
    check: (puzzle, state) => checkLamps(puzzle, state.lamps),
    view: (puzzle, state, result) => buildLampsView(puzzle, state, result),
    statusText: lampsStatusText,
    describe: (p) => `Lamps board, ${p.width} by ${p.height}, ${p.walls.length} walls`,
    stroke: (stroke, puzzle, state, ev) => lampStroke(stroke ?? initialLampStroke, puzzle, state, ev),
    apply(effect) {
      if (effect.type === 'commit') return { next: effect.state, preview: null };
      return { preview: null };
    },
  };
}

// {get, set, bridgesPool, pool (Pearls), shapesPool, fencesPool, lampsPool} -> {bridges, pearls, shapes, fences, lamps}
export function createGames(deps) {
  return {
    bridges: bridgesGame(deps),
    pearls: pearlsGame(deps),
    shapes: shapesGame(deps),
    fences: fencesGame(deps),
    lamps: lampsGame(deps),
  };
}
