const moduleStart = performance.now();

import { createBoard } from './render/board.js';

// Demo layout for the render spike (not a puzzle).
const layout = {
  width: 7,
  height: 7,
  pearls: [
    { x: 1, y: 3, color: 'white' },
    { x: 3, y: 3, color: 'white' },
    { x: 5, y: 3, color: 'white' },
    { x: 1, y: 5, color: 'black' },
    { x: 3, y: 5, color: 'black' },
    { x: 5, y: 5, color: 'black' },
  ],
  islands: [
    { x: 1, y: 1, n: 3 },
    { x: 5, y: 1, n: 2 },
  ],
  bridges: [{ from: { x: 1, y: 1 }, to: { x: 5, y: 1 }, count: 1 }],
};

const canvas = document.getElementById('board');
const readout = document.getElementById('readout');
const message = document.getElementById('message');

function showMessage(text) {
  message.textContent = text;
  message.hidden = false;
  readout.hidden = true;
}

try {
  const board = createBoard(canvas, layout, (frameTime) => {
    const dpr = window.devicePixelRatio || 1;
    readout.textContent =
      `first frame: ${(frameTime - moduleStart).toFixed(0)} ms after module start ` +
      `(${frameTime.toFixed(0)} ms after navigation) · devicePixelRatio ${dpr}`;
  });
  board.requestRender();
} catch (err) {
  console.error(err);
  showMessage('This device or browser cannot show the board: WebGL is not available.');
}
