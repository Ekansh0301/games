// Circle-vs-AABB collision with smooth wall sliding.

import { GRID_SIZE, CELL_SIZE, CELL_WALL } from './config.js';
import { world } from './state.js';
import { worldToCell } from './maze.js';

function resolveCircleAABB(pos, radius, minX, maxX, minZ, maxZ) {
  const closestX = Math.max(minX, Math.min(pos.x, maxX));
  const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= radius * radius) return;

  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    const overlap = radius - dist;
    pos.x += (dx / dist) * overlap;
    pos.z += (dz / dist) * overlap;
  } else {
    // Centre is inside the box: push out along the nearest face.
    const left = Math.abs(pos.x - minX);
    const right = Math.abs(maxX - pos.x);
    const top = Math.abs(pos.z - minZ);
    const bottom = Math.abs(maxZ - pos.z);
    const m = Math.min(left, right, top, bottom);
    if (m === left) pos.x = minX - radius;
    else if (m === right) pos.x = maxX + radius;
    else if (m === top) pos.z = minZ - radius;
    else pos.z = maxZ + radius;
  }
}

// Pushes `pos` out of any solid maze cell in the surrounding 3x3 block.
export function resolveAgainstWalls(pos, radius) {
  const half = (GRID_SIZE * CELL_SIZE) / 2;
  const c = worldToCell(pos.x, pos.z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = c.gx + dx;
      const gz = c.gz + dz;
      const outside = gx < 0 || gz < 0 || gx >= GRID_SIZE || gz >= GRID_SIZE;
      if (outside || world.grid[gz][gx] === CELL_WALL) {
        const minX = gx * CELL_SIZE - half;
        const minZ = gz * CELL_SIZE - half;
        resolveCircleAABB(pos, radius, minX, minX + CELL_SIZE, minZ, minZ + CELL_SIZE);
      }
    }
  }
}

// Walls plus the free-standing pillars and half-wall dividers.
export function resolveAgainstWorld(pos, radius) {
  for (let i = 0; i < world.colliders.length; i++) {
    const b = world.colliders[i];
    resolveCircleAABB(pos, radius, b.minX, b.maxX, b.minZ, b.maxZ);
  }
  resolveAgainstWalls(pos, radius);   // walls last so nothing can push the player into one
}
