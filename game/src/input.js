// Input translation: mouse position/clicks and keyboard, converted from
// page pixels into the game's fixed 1280x720 stage coordinates.

import { BOARD_X, BOARD_Y, COLS, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';

export function stagePoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

export function tileAtPoint(point) {
  const x = Math.floor((point.x - BOARD_X) / TILE);
  const y = Math.floor((point.y - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

export function attachInput(canvas, handlers) {
  canvas.addEventListener('mousemove', (event) => handlers.onMove(stagePoint(canvas, event)));
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault();
    handlers.onClick(stagePoint(canvas, event));
  });
  canvas.addEventListener('touchstart', (event) => {
    const touch = event.changedTouches[0];
    if (touch) handlers.onClick(stagePoint(canvas, touch));
  }, { passive: true });
  window.addEventListener('keydown', (event) => {
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', ' '];
    if (keys.includes(event.key)) event.preventDefault();
    handlers.onKey(event.key);
  });
}
