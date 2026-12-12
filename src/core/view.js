// Orthographic view arithmetic shared by the renderer and the input layer.
// Pure: no DOM, no Three.js. The renderer's camera and pointer mapping both come
// from viewMetrics(), so they cannot drift apart.
//
// World units: one grid cell is 1 unit; the board is centred on the origin;
// x grows right, y grows up (grid y grows down). The visible area is the board
// plus a margin of MARGIN cells in total, letterboxed to the canvas aspect.

export const MARGIN = 0.6;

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
