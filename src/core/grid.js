// Pure grid helpers: no DOM, no Three.js. x grows right, y grows down.

export function inBounds(width, height, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < width && y < height;
}

const STEPS = [
  [0, -1], // up
  [1, 0], // right
  [0, 1], // down
  [-1, 0], // left
];

export function neighbours(width, height, x, y) {
  const out = [];
  for (const [dx, dy] of STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(width, height, nx, ny)) out.push({ x: nx, y: ny });
  }
  return out;
}

export function toIndex(width, x, y) {
  return y * width + x;
}

export function fromIndex(width, index) {
  return { x: index % width, y: Math.floor(index / width) };
}
