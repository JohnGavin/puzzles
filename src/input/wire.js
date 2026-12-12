// Browser-only event wiring: Pointer Events (one path for touch, pen and mouse)
// -> the pure stroke machine in logic.js. Nothing here is covered by node tests;
// it is on the manual device checklist (docs/m2_device_checklist.md).
//
// The board element needs `touch-action: none` (set in the page CSS and again
// here) so the browser does not start scrolling or zooming during a drag.

import { pointToGrid } from '../core/view.js';
import { strokeEvent, initialStroke } from './logic.js';

// canvas: the board element.
// getState(): {puzzle, bridges, metrics} for the current moment.
// handlers: {onEffect(effect)} called for every non-'none' effect.
// Returns {detach()}.
export function wireInput(canvas, getState, handlers) {
  canvas.style.touchAction = 'none';
  let stroke = initialStroke;

  function feed(type, e) {
    const { puzzle, bridges, metrics } = getState();
    let x = 0;
    let y = 0;
    if (type !== 'cancel') {
      const rect = canvas.getBoundingClientRect();
      const g = pointToGrid(metrics, e.clientX - rect.left, e.clientY - rect.top);
      x = g.x;
      y = g.y;
    }
    const r = strokeEvent(stroke, puzzle, bridges, { type, id: e.pointerId, x, y });
    stroke = r.stroke;
    // A lift or cancel always reports, even as 'none', so the page can drop a stale preview.
    if (r.effect.type !== 'none' || type === 'up' || type === 'cancel') handlers.onEffect(r.effect);
  }

  const onDown = (e) => {
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture can fail for a pointer that already ended; the stroke still works.
    }
    feed('down', e);
  };
  const onMove = (e) => feed('move', e);
  const onUp = (e) => feed('up', e);
  const onCancel = (e) => feed('cancel', e);
  const onContext = (e) => e.preventDefault();

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('contextmenu', onContext);

  return {
    detach() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('contextmenu', onContext);
    },
    // Called when the puzzle changes (picker, reset) so no stroke straddles two boards.
    reset() {
      stroke = initialStroke;
    },
  };
}
