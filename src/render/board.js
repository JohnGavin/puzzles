// Three.js board renderer: orthographic camera, no tilt, render on demand only.
import * as THREE from 'three';

// Cap at 3 (was 2): on a 2.875x phone a cap of 2 upscaled the canvas and blurred the
// island numbers (owner's phone test, #1). 3 covers current phones at native sharpness.
const MAX_DPR = 3;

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
  };
}

function cappedDpr() {
  return Math.min(window.devicePixelRatio || 1, MAX_DPR);
}

// Crisp text: draw at devicePixelRatio (capped) onto a canvas, use it as a texture.
function numberTexture(text, color) {
  const size = Math.round(128 * cappedDpr());
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = `600 ${Math.round(size * 0.62)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(text), size / 2, size / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

// layout: { width, height, pearls: [{x,y,color:'white'|'black'}],
//           islands: [{x,y,n}], bridges: [{from:{x,y}, to:{x,y}, count}] }
export function createBoard(canvas, layout, onFirstFrame) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); // throws without WebGL
  renderer.setPixelRatio(cappedDpr());

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);

  let scene = null;
  let disposables = [];
  let theme = readTheme();
  let queued = false;
  let firstFrameDone = false;

  const wx = (x) => x - (layout.width - 1) / 2;
  const wy = (y) => (layout.height - 1) / 2 - y;

  function track(obj) {
    disposables.push(obj);
    return obj;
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

  function buildScene() {
    for (const d of disposables) d.dispose();
    disposables = [];
    const s = new THREE.Scene();
    s.background = new THREE.Color(theme.bg);
    s.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(-3, 4, 8);
    s.add(sun);

    const w = layout.width;
    const h = layout.height;
    // Grid lines on cell boundaries.
    for (let i = 0; i <= w; i++) {
      const x = i - w / 2;
      addBar(s, x, -h / 2, x, h / 2, 0.03, theme.grid, 0);
    }
    for (let j = 0; j <= h; j++) {
      const y = j - h / 2;
      addBar(s, -w / 2, y, w / 2, y, 0.03, theme.grid, 0);
    }

    // Bridges under islands.
    for (const b of layout.bridges) {
      const offsets = b.count === 2 ? [-0.07, 0.07] : [0];
      const horizontal = b.from.y === b.to.y;
      for (const o of offsets) {
        const x0 = wx(b.from.x) + (horizontal ? 0 : o);
        const x1 = wx(b.to.x) + (horizontal ? 0 : o);
        const y0 = wy(b.from.y) + (horizontal ? o : 0);
        const y1 = wy(b.to.y) + (horizontal ? o : 0);
        addBar(s, x0, y0, x1, y1, 0.07, theme.bridge, 0.2);
      }
    }

    // Islands: disc + outline ring + number.
    for (const isl of layout.islands) {
      const cx = wx(isl.x);
      const cy = wy(isl.y);
      const disc = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.36, 48)),
        track(new THREE.MeshBasicMaterial({ color: theme.island })),
      );
      disc.position.set(cx, cy, 0.3);
      s.add(disc);
      const ring = new THREE.Mesh(
        track(new THREE.RingGeometry(0.33, 0.37, 48)),
        track(new THREE.MeshBasicMaterial({ color: theme.ink })),
      );
      ring.position.set(cx, cy, 0.31);
      s.add(ring);
      const tex = track(numberTexture(isl.n, theme.text));
      const label = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.6, 0.6)),
        track(new THREE.MeshBasicMaterial({ map: tex, transparent: true })),
      );
      label.position.set(cx, cy, 0.4);
      s.add(label);
    }

    // Pearls: outline disc behind a lit sphere.
    for (const p of layout.pearls) {
      const cx = wx(p.x);
      const cy = wy(p.y);
      const outline = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.3, 40)),
        track(new THREE.MeshBasicMaterial({ color: theme.ink })),
      );
      outline.position.set(cx, cy, 0.5);
      s.add(outline);
      const sphere = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.27, 32, 24)),
        track(
          new THREE.MeshLambertMaterial({
            color: p.color === 'white' ? theme.pearlWhite : theme.pearlBlack,
          }),
        ),
      );
      sphere.position.set(cx, cy, 1);
      s.add(sphere);
    }
    scene = s;
  }

  function fit() {
    const cw = canvas.clientWidth || window.innerWidth;
    const ch = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(cappedDpr());
    renderer.setSize(cw, ch, false);
    const aspect = cw / ch;
    const viewW = layout.width + 0.6;
    const viewH = layout.height + 0.6;
    const halfH = Math.max(viewH / 2, viewW / 2 / aspect);
    const halfW = halfH * aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
  }

  function renderNow() {
    queued = false;
    if (document.visibilityState === 'hidden') return;
    fit();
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

  buildScene();

  window.addEventListener('resize', requestRender);
  window.addEventListener('orientationchange', requestRender);
  document.addEventListener('visibilitychange', requestRender);
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', requestRender);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    theme = readTheme();
    buildScene();
    requestRender();
  });

  return { requestRender };
}
