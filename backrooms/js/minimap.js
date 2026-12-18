// Optional minimap of the cells the player has already seen (no entity marker, on purpose).
import { CELL, CELL_SIZE } from './config.js';
import { game, player } from './state.js';
import { settings } from './storage.js';
import { worldToCell } from './grid.js';

const SIZE = 124;       // canvas pixels (CSS may scale it down on phones)
let timer = 0;
let ctx = null;

export function drawMinimap(dt) {
  const canvas = document.getElementById('minimap');
  if (!settings.minimap || !game.explored || !canvas) return;
  timer -= dt;
  if (timer > 0) return;
  timer = 0.12;

  if (!ctx) {
    canvas.width = SIZE;
    canvas.height = SIZE;
    ctx = canvas.getContext('2d');
  }
  const n = game.gridSize;
  const cell = SIZE / n;
  ctx.clearRect(0, 0, SIZE, SIZE);
  for (let gz = 0; gz < n; gz++) {
    for (let gx = 0; gx < n; gx++) {
      if (!game.explored[gz * n + gx]) continue;
      ctx.fillStyle = game.grid[gz][gx] === CELL.WALL ? 'rgba(90,80,40,0.85)' : 'rgba(210,196,120,0.35)';
      ctx.fillRect(gx * cell, gz * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  // Objectives and the exit show once their cell has been seen
  for (const it of game.interactables) {
    if (it.type !== 'objective' && it.type !== 'exit') continue;
    const c = worldToCell(it.worldPos.x, it.worldPos.z);
    if (!game.explored[c.gz * n + c.gx]) continue;
    ctx.fillStyle = it.type === 'exit' ? '#6aff8c' : (it.done ? '#6aff8c' : '#ff5148');
    ctx.fillRect(c.gx * cell - 1, c.gz * cell - 1, Math.ceil(cell) + 2, Math.ceil(cell) + 2);
  }
  // Player arrow
  const half = (n * CELL_SIZE) / 2;
  ctx.save();
  ctx.translate(((player.pos.x + half) / CELL_SIZE) * cell, ((player.pos.z + half) / CELL_SIZE) * cell);
  ctx.rotate(-player.yaw);
  ctx.fillStyle = '#fff3a6';
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(3.5, 4);
  ctx.lineTo(-3.5, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
