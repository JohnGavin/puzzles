// Three.js board renderer: orthographic camera, no tilt, render on demand only.
// Browser-only (needs a canvas and WebGL); createBoard throws without WebGL and
// the caller shows an HTML message.
import * as THREE from 'three';
import {
  viewMetrics,
  bridgeSegments,
  NUMBER_EM,
  RING_OUTER,
  RING_INNER,
  CLEAR_PLAIN,
  CLEAR_RING,
  BRIDGE_OFFSET,
} from '../core/view.js';
import { BAD_WALL_FRAMES, BAD_WALL_UNDERLINE } from './wall_frame.js';

// Cap at 3 (was 2): on a 2.875x phone a cap of 2 upscaled the canvas and blurred the
// island numbers (owner's phone test, #1). 3 covers current phones at native sharpness.
const MAX_DPR = 3;
const CLUE_EM = 0.6; // font size of a Fences number, in cells

export function readTheme(el = document.documentElement) {
  const css = getComputedStyle(el);
  const get = (name) => css.getPropertyValue(name).trim();
  return {
    bg: get('--bg'),
    grid: get('--grid'),
    ink: get('--ink'),
    pearlWhite: get('--pearl-white'),
    pearlBlack: get('--pearl-black'),
    island: get('--island'),
    bridge: get('--bridge'),
    text: get('--text'),
    bad: get('--bad'),
    good: get('--good'),
    accent: get('--accent'),
    lit: get('--lit'),
    wall: get('--wall'),
    wallText: get('--wall-text'),
    lamp: get('--lamp'),
    ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`piece${i}`, get(`--piece-${i}`)])),
  };
}

function cappedDpr() {
  return Math.min(window.devicePixelRatio || 1, MAX_DPR);
}

// Crisp text: draw onto a canvas one cell wide in device pixels (so it is shown
// 1:1), use it as a texture.
function numberTexture(text, color, size, em) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = `700 ${Math.round(size * em)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(text), size / 2, size / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

// view: {
//   width, height, showGrid, showCircles,
//   pearls: [{x, y, color: 'white'|'black', bad?}],
//   dots: [{x, y}],                               // Pearls: cell centres; Fences: corners
//   dotTone: 'ink',                               // Fences: the dots are the board
//   clues: [{x, y, n, tone: 'text'|'good'|'bad'}], // Fences: numbers in cells
//   rings: [{x, y}],                              // Fences: a branching dot
//   lines: [{from, to, tone: 'line'|'bad'|'good'}],
//   marks: [{x, y}],                              // "no line here"
//   islands: [{x, y, n, state: 'ok'|'bad', tone: 'text'|'good'|'bad'}],
//   bridges: [{from: {x, y}, to: {x, y}, count, bad}],
//   walls: [{x, y, n, bad}],                      // Lamps: black cells, n or null
//   lit: [{x, y}], stuck: [{x, y}],               // Lamps: lit cells; cells nothing can light
//   lamps: [{x, y, tone: 'lamp'|'bad'|'good'}],
//   solved: boolean,
//   preview: {from: {x, y}, to: {x, y}} | null,   // drag in progress
//   flash: [{from, to}] | null,                   // a refused move
// }
// or {kind: 'shapes', width, height, draw(cssW, cssH)}: flat rectangles in CSS
// pixels (ui/shapes_viewmodel.js).
export function createBoard(canvas, initialView, onFirstFrame) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); // throws without WebGL
  renderer.setPixelRatio(cappedDpr());

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  let view = initialView;
  let scene = null;
  let disposables = [];
  let theme = readTheme();
  let queued = false;
  let firstFrameDone = false;
  const textures = new Map(); // `${n}|${color}|${em}` -> texture, rebuilt when theme or cell size changes
  let texturePx = 0;
  let builtFor = null; // the canvas measure the scene was built for
  const flat = () => view.kind === 'shapes';
  const unitPlane = new THREE.PlaneGeometry(1, 1);

  const wx = (x) => x - (view.width - 1) / 2;
  const wy = (y) => (view.height - 1) / 2 - y;

  function track(obj) {
    disposables.push(obj);
    return obj;
  }

  function numberFor(n, color, em = NUMBER_EM) {
    const key = `${n}|${color}|${em}`;
    let tex = textures.get(key);
    if (!tex) {
      tex = numberTexture(n, color, texturePx, em);
      textures.set(key, tex);
    }
    return tex;
  }

  function clearTextures() {
    for (const t of textures.values()) t.dispose();
    textures.clear();
  }

  function addBar(parent, x0, y0, x1, y1, thickness, color, z) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const mat = track(new THREE.MeshBasicMaterial({ color }));
    const geo = track(new THREE.PlaneGeometry(len, thickness));
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    parent.add(m);
  }

  // Bridges stop short of every number on their line.
  function addBridge(s, b, color, thickness, z) {
    const offsets = b.count === 2 ? [-BRIDGE_OFFSET, BRIDGE_OFFSET] : [0];
    const horizontal = b.from.y === b.to.y;
    const clear = view.showCircles ? CLEAR_RING : CLEAR_PLAIN;
    for (const part of bridgeSegments(b.from, b.to, view.islands, clear)) {
      for (const o of offsets) {
        const x0 = wx(part.from.x) + (horizontal ? 0 : o);
        const x1 = wx(part.to.x) + (horizontal ? 0 : o);
        const y0 = wy(part.from.y) + (horizontal ? o : 0);
        const y1 = wy(part.to.y) + (horizontal ? o : 0);
        addBar(s, x0, y0, x1, y1, thickness, color, z);
      }
    }
  }

  // Device pixels per cell: the size a number texture is drawn at.
  function cellPx() {
    const { w, h } = canvasSize();
    return Math.max(16, Math.round(viewMetrics(view.width, view.height, w, h).scale * cappedDpr()));
  }

  function measure() {
    if (!flat()) return cellPx();
    const { w, h } = canvasSize();
    return `${w}x${h}`;
  }

  function buildFlat(s) {
    const { w, h } = canvasSize();
    const materials = new Map();
    for (const r of view.draw(w, h)) {
      const key = `${r.color}|${r.opacity}`;
      let material = materials.get(key);
      if (!material) {
        material = track(
          new THREE.MeshBasicMaterial({ color: theme[r.color], transparent: r.opacity < 1, opacity: r.opacity }),
        );
        materials.set(key, material);
      }
      const mesh = new THREE.Mesh(unitPlane, material);
      mesh.scale.set(r.w, r.h, 1);
      mesh.position.set(r.x + r.w / 2, -(r.y + r.h / 2), r.z);
      s.add(mesh);
    }
  }

  function buildScene() {
    builtFor = measure();
    if (flat()) {
      for (const d of disposables) d.dispose();
      disposables = [];
      const s = new THREE.Scene();
      s.background = new THREE.Color(theme.bg);
      scene = s;
      buildFlat(s);
      return;
    }
    const px = cellPx();
    if (px !== texturePx) {
      texturePx = px;
      clearTextures();
    }
    for (const d of disposables) d.dispose();
    disposables = [];
    const s = new THREE.Scene();
    s.background = new THREE.Color(theme.bg);
    s.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(-3, 4, 8);
    s.add(sun);

    const w = view.width;
    const h = view.height;
    // Grid lines on cell boundaries.
    if (view.showGrid) {
      for (let i = 0; i <= w; i++) {
        const x = i - w / 2;
        addBar(s, x, -h / 2, x, h / 2, 0.03, theme.grid, 0);
      }
      for (let j = 0; j <= h; j++) {
        const y = j - h / 2;
        addBar(s, -w / 2, y, w / 2, y, 0.03, theme.grid, 0);
      }
    }

    // Bridges under islands. Violations are drawn in the "bad" colour and a
    // little thicker, so colour is not the only cue.
    for (const b of view.bridges) {
      addBridge(s, b, b.bad ? theme.bad : theme.bridge, b.bad ? 0.1 : 0.07, 0.2);
    }
    if (view.preview) addBridge(s, { ...view.preview, count: 1 }, theme.accent, 0.1, 0.22);
    if (view.flash) {
      for (const f of view.flash) addBridge(s, { ...f, count: 1 }, theme.bad, 0.14, 0.24);
    }

    // Islands: the number, with an optional disc and ring behind it.
    for (const isl of view.islands) {
      const cx = wx(isl.x);
      const cy = wy(isl.y);
      const toneColor = isl.tone === 'bad' ? theme.bad : isl.tone === 'good' ? theme.good : theme.text;
      if (view.showCircles) {
        const disc = new THREE.Mesh(
          track(new THREE.CircleGeometry(RING_OUTER - 0.01, 48)),
          track(new THREE.MeshBasicMaterial({ color: theme.island })),
        );
        disc.position.set(cx, cy, 0.3);
        s.add(disc);
        const inner = isl.tone === 'text' ? RING_INNER : RING_INNER - 0.02;
        const ring = new THREE.Mesh(
          track(new THREE.RingGeometry(inner, RING_OUTER, 48)),
          track(new THREE.MeshBasicMaterial({ color: isl.tone === 'text' ? theme.ink : toneColor })),
        );
        ring.position.set(cx, cy, 0.31);
        s.add(ring);
      } else if (isl.tone === 'bad') {
        // Underline, so that colour is not the only sign of a wrong island.
        addBar(s, cx - 0.2, cy - 0.375, cx + 0.2, cy - 0.375, 0.045, theme.bad, 0.35);
      }
      const label = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1, 1)),
        track(new THREE.MeshBasicMaterial({ map: numberFor(isl.n, toneColor), transparent: true })),
      );
      label.position.set(cx, cy, 0.4);
      s.add(label);
    }

    // Pearls board: a dot at each empty cell centre (what a drag aims at), the
    // drawn lines, and the "x" marks.
    for (const d of view.dots ?? []) {
      const dot = new THREE.Mesh(
        track(new THREE.CircleGeometry(view.dotTone ? 0.08 : 0.06, 16)),
        track(new THREE.MeshBasicMaterial({ color: view.dotTone ? theme[view.dotTone] : theme.grid })),
      );
      dot.position.set(wx(d.x), wy(d.y), 0.05);
      s.add(dot);
    }
    for (const l of view.lines ?? []) {
      const bad = l.tone === 'bad';
      const color = bad ? theme.bad : l.tone === 'good' ? theme.good : theme.bridge;
      // A wrong line is thicker, so colour is not the only cue.
      const t = bad ? 0.16 : 0.11;
      // Run on by half the thickness at each end, so corners are filled.
      const ex = (Math.sign(l.to.x - l.from.x) * t) / 2;
      const ey = (Math.sign(l.to.y - l.from.y) * t) / 2;
      addBar(s, wx(l.from.x - ex), wy(l.from.y - ey), wx(l.to.x + ex), wy(l.to.y + ey), t, color, bad ? 0.22 : 0.2);
    }
    for (const m of view.marks ?? []) {
      const cx = wx(m.x);
      const cy = wy(m.y);
      const r = 0.11;
      addBar(s, cx - r, cy - r, cx + r, cy + r, 0.04, theme.ink, 0.25);
      addBar(s, cx - r, cy + r, cx + r, cy - r, 0.04, theme.ink, 0.25);
    }

    // Fences: clue numbers, a wrong one underlined so colour is not the only
    // cue, and a ring round a dot where the line branches.
    for (const c of view.clues ?? []) {
      const cx = wx(c.x);
      const cy = wy(c.y);
      const color = c.tone === 'bad' ? theme.bad : c.tone === 'good' ? theme.good : theme.text;
      const label = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1, 1)),
        track(new THREE.MeshBasicMaterial({ map: numberFor(c.n, color, CLUE_EM), transparent: true })),
      );
      label.position.set(cx, cy, 0.15);
      s.add(label);
      if (c.tone === 'bad') addBar(s, cx - 0.18, cy - 0.28, cx + 0.18, cy - 0.28, 0.06, theme.bad, 0.16);
    }
    for (const d of view.rings ?? []) {
      const ring = new THREE.Mesh(
        track(new THREE.RingGeometry(0.17, 0.25, 32)),
        track(new THREE.MeshBasicMaterial({ color: theme.bad })),
      );
      ring.position.set(wx(d.x), wy(d.y), 0.3);
      s.add(ring);
    }

    // Lamps: lit cells behind the grid lines, walls over them. A wrong number
    // gets a frame and an underline; a lamp that lights another gets a ring; a
    // cell nothing can light gets a hollow square. Shapes, not only colour.
    const addCell = (c, size, color, z) => {
      const m = new THREE.Mesh(
        track(new THREE.PlaneGeometry(size, size)),
        track(new THREE.MeshBasicMaterial({ color })),
      );
      m.position.set(wx(c.x), wy(c.y), z);
      s.add(m);
    };
    const addFrame = (c, half, thickness, color, z) => {
      const cx = wx(c.x);
      const cy = wy(c.y);
      const end = half + thickness / 2;
      for (const side of [-half, half]) {
        addBar(s, cx - end, cy + side, cx + end, cy + side, thickness, color, z);
        addBar(s, cx + side, cy - end, cx + side, cy + end, thickness, color, z);
      }
    };
    for (const c of view.lit ?? []) addCell(c, 1, theme.lit, -0.05);
    for (const c of view.walls ?? []) {
      addCell(c, 0.98, theme.wall, 0.05);
      if (c.n !== null) {
        const label = new THREE.Mesh(
          track(new THREE.PlaneGeometry(1, 1)),
          track(new THREE.MeshBasicMaterial({ map: numberFor(c.n, theme.wallText, CLUE_EM), transparent: true })),
        );
        label.position.set(wx(c.x), wy(c.y), 0.15);
        s.add(label);
      }
      if (c.bad) {
        for (const f of BAD_WALL_FRAMES) addFrame(c, f.half, f.thickness, theme[f.tone], 0.16);
        const u = BAD_WALL_UNDERLINE;
        addBar(s, wx(c.x) - u.half, wy(c.y) - u.y, wx(c.x) + u.half, wy(c.y) - u.y, u.thickness, theme[u.tone], 0.17);
      }
    }
    for (const c of view.stuck ?? []) addFrame(c, 0.25, 0.08, theme.bad, 0.2);
    for (const l of view.lamps ?? []) {
      const cx = wx(l.x);
      const cy = wy(l.y);
      const color = l.tone === 'bad' ? theme.bad : l.tone === 'good' ? theme.good : theme.lamp;
      const bulb = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.19, 32)),
        track(new THREE.MeshBasicMaterial({ color })),
      );
      bulb.position.set(cx, cy, 0.3);
      s.add(bulb);
      for (let i = 0; i < 8; i++) {
        const dx = Math.cos((i * Math.PI) / 4);
        const dy = Math.sin((i * Math.PI) / 4);
        addBar(s, cx + dx * 0.24, cy + dy * 0.24, cx + dx * 0.34, cy + dy * 0.34, 0.06, color, 0.3);
      }
      if (l.tone === 'bad') {
        const ring = new THREE.Mesh(
          track(new THREE.RingGeometry(0.38, 0.46, 40)),
          track(new THREE.MeshBasicMaterial({ color: theme.bad })),
        );
        ring.position.set(cx, cy, 0.31);
        s.add(ring);
      }
    }

    // Pearls: outline disc behind a lit sphere, ringed in red when a rule is
    // broken there.
    for (const p of view.pearls ?? []) {
      const cx = wx(p.x);
      const cy = wy(p.y);
      if (p.bad) {
        const ring = new THREE.Mesh(
          track(new THREE.RingGeometry(0.37, 0.45, 40)),
          track(new THREE.MeshBasicMaterial({ color: theme.bad })),
        );
        ring.position.set(cx, cy, 0.45);
        s.add(ring);
      }
      const outline = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.34, 40)),
        track(new THREE.MeshBasicMaterial({ color: theme.ink })),
      );
      outline.position.set(cx, cy, 0.5);
      s.add(outline);
      const sphere = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.3, 32, 24)),
        track(new THREE.MeshLambertMaterial({ color: p.color === 'white' ? theme.pearlWhite : theme.pearlBlack })),
      );
      sphere.position.set(cx, cy, 1);
      s.add(sphere);
    }
    scene = s;
  }

  function canvasSize() {
    return { w: canvas.clientWidth || window.innerWidth, h: canvas.clientHeight || window.innerHeight };
  }

  function fit() {
    const { w: cw, h: ch } = canvasSize();
    renderer.setPixelRatio(cappedDpr());
    renderer.setSize(cw, ch, false);
    const m = flat() ? null : viewMetrics(view.width, view.height, cw, ch);
    camera.left = m ? -m.halfW : 0;
    camera.right = m ? m.halfW : cw;
    camera.top = m ? m.halfH : 0;
    camera.bottom = m ? -m.halfH : -ch;
    camera.updateProjectionMatrix();
  }

  function renderNow() {
    queued = false;
    if (document.visibilityState === 'hidden') return;
    fit();
    if (measure() !== builtFor) buildScene(); // rotation or resize
    renderer.render(scene, camera);
    if (!firstFrameDone) {
      firstFrameDone = true;
      // One rAF so the measurement includes the frame being presented.
      requestAnimationFrame(() => onFirstFrame?.(performance.now()));
    }
  }

  // Render on demand: coalesce triggers into a single frame; nothing runs when idle.
  function requestRender() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(renderNow);
  }

  function setView(next) {
    view = next;
    buildScene();
    requestRender();
  }

  // Current canvas size in CSS pixels as view metrics (for the input layer).
  function metrics() {
    const { w, h } = canvasSize();
    return viewMetrics(view.width, view.height, w, h);
  }

  buildScene();

  window.addEventListener('resize', requestRender);
  window.addEventListener('orientationchange', requestRender);
  document.addEventListener('visibilitychange', requestRender);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', requestRender);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    theme = readTheme();
    clearTextures();
    buildScene();
    requestRender();
  });

  return { requestRender, setView, metrics, size: canvasSize };
}
