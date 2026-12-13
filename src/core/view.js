// Orthographic view arithmetic shared by the renderer and the input layer.
// Pure: no DOM, no Three.js. The renderer's camera and pointer mapping both come
// from viewMetrics(), so they cannot drift apart.
//
// World units: one grid cell is 1 unit; the board is centred on the origin;
// x grows right, y grows up (grid y grows down). The visible area is the board
// plus a margin of MARGIN cells in total, letterboxed to the canvas aspect.

export const MARGIN = 0.6;

// Drawing sizes, in cells.
export const NUMBER_EM = 0.8; // font size of an island number
export const RING_OUTER = 0.45; // optional circle round a number
export const RING_INNER = 0.41; // inner edge when the ring is thin
export const CLEAR_PLAIN = 0.4; // bridges stop this far from a bare number's centre
export const CLEAR_RING = RING_OUTER; // ... and at the circle's edge with circles on
export const BRIDGE_OFFSET = 0.09; // half the spacing of a double bridge

// The drawable parts of the straight line from `from` to `to` (grid points):
// everything further than `clear` from any island the line runs through,
// including its two ends. Returns [{from: {x, y}, to: {x, y}}].
export function bridgeSegments(from, to, islands, clear) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return [];
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  const stops = [0, length];
  for (const i of islands) {
    const along = (i.x - from.x) * ux + (i.y - from.y) * uy;
    const across = Math.abs((i.x - from.x) * uy - (i.y - from.y) * ux);
    if (across < 1e-9 && along > 1e-9 && along < length - 1e-9) stops.push(along);
  }
  stops.sort((a, b) => a - b);
  const point = (t) => ({ x: from.x + t * ux, y: from.y + t * uy });
  const out = [];
  for (let k = 1; k < stops.length; k++) {
    const start = stops[k - 1] + clear;
    const end = stops[k] - clear;
    if (end - start > 1e-9) out.push({ from: point(start), to: point(end) });
  }
  return out;
}

// width, height: grid size in cells. cssW, cssH: canvas size in CSS pixels.
export function viewMetrics(width, height, cssW, cssH) {
  if (!(cssW > 0) || !(cssH > 0) || !(width > 0) || !(height > 0)) {
    throw new RangeError('width, height, cssW and cssH must be positive');
  }
  const aspect = cssW / cssH;
  const viewW = width + MARGIN;
  const viewH = height + MARGIN;
  const halfH = Math.max(viewH / 2, viewW / 2 / aspect);
  const halfW = halfH * aspect;
  return { width, height, cssW, cssH, halfW, halfH, scale: cssH / (2 * halfH) };
}

// CSS pixels (relative to the canvas top-left) -> fractional grid coordinates.
// A cell centre is an integer pair; the cell (x, y) spans x +- 0.5, y +- 0.5.
export function pointToGrid(m, px, py) {
  const wx = (px - m.cssW / 2) / m.scale;
  const wy = (m.cssH / 2 - py) / m.scale;
  return { x: wx + (m.width - 1) / 2, y: (m.height - 1) / 2 - wy };
}

// Inverse of pointToGrid, used by tests and by hit-target drawing.
export function gridToPoint(m, gx, gy) {
  const wx = gx - (m.width - 1) / 2;
  const wy = (m.height - 1) / 2 - gy;
  return { x: m.cssW / 2 + wx * m.scale, y: m.cssH / 2 - wy * m.scale };
}

// Size of one cell in CSS pixels.
export function cellSize(m) {
  return m.scale;
}
