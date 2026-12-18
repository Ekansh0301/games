// Grid helpers and procedural maze generation.

import { GRID_SIZE, SPAWN_GX, SPAWN_GZ, CELL_SIZE, CELL_WALL, CELL_FLOOR } from './config.js';
import { world } from './state.js';

// Unbiased Fisher-Yates shuffle (in place).
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function cellToWorld(gx, gz) {
  const half = (GRID_SIZE * CELL_SIZE) / 2;
  return {
    x: gx * CELL_SIZE - half + CELL_SIZE * 0.5,
    z: gz * CELL_SIZE - half + CELL_SIZE * 0.5
  };
}

export function worldToCell(wx, wz) {
  const half = (GRID_SIZE * CELL_SIZE) / 2;
  const gx = Math.floor((wx + half) / CELL_SIZE);
  const gz = Math.floor((wz + half) / CELL_SIZE);
  return {
    gx: Math.max(0, Math.min(GRID_SIZE - 1, gx)),
    gz: Math.max(0, Math.min(GRID_SIZE - 1, gz))
  };
}

export function isCellWalkable(gx, gz) {
  if (gx < 0 || gz < 0 || gx >= GRID_SIZE || gz >= GRID_SIZE) return false;
  return world.grid[gz][gx] === CELL_FLOOR;
}

// BFS distances from a starting cell for fair item/breaker/exit distribution
export function computeBfsDistances(startGx, startGz) {
  const dist = Array.from({ length: GRID_SIZE }, () => new Int16Array(GRID_SIZE).fill(-1));
  const q = [[startGx, startGz]];
  dist[startGz][startGx] = 0;
  let head = 0;
  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  while (head < q.length) {
    const [cx, cz] = q[head++];
    const d = dist[cz][cx];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx, nz = cz + dz;
      if (isCellWalkable(nx, nz) && dist[nz][nx] === -1) {
        dist[nz][nx] = d + 1;
        q.push([nx, nz]);
      }
    }
  }
  return dist;
}

export function generateMazeGrid() {
  world.grid = Array.from({ length: GRID_SIZE }, () => new Uint8Array(GRID_SIZE).fill(CELL_WALL));

  // 1. Randomized DFS maze carving on odd coordinates (guarantees full connectivity)
  world.grid[SPAWN_GZ][SPAWN_GX] = CELL_FLOOR;
  const stack = [[SPAWN_GX, SPAWN_GZ]];
  const dirs = [[2,0],[-2,0],[0,2],[0,-2]];

  while (stack.length > 0) {
    const [cx, cz] = stack[stack.length - 1];
    const shuffled = shuffle(dirs.slice());
    let carved = false;
    for (const [dx, dz] of shuffled) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx > 0 && nz > 0 && nx < GRID_SIZE - 1 && nz < GRID_SIZE - 1 && world.grid[nz][nx] === CELL_WALL) {
        world.grid[cz + dz / 2][cx + dx / 2] = CELL_FLOOR;
        world.grid[nz][nx] = CELL_FLOOR;
        stack.push([nx, nz]);
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }

  // 2. Carve iconic Backrooms Open Pillar Rooms & Architectural Zones
  const openHalls = [
    { x: 14, z: 14, w: 3, h: 3, type: 'spawn' },   // Central spawn hall
    { x: 3,  z: 3,  w: 4, h: 4, type: 'pillars' },
    { x: 24, z: 3,  w: 4, h: 4, type: 'pillars' },
    { x: 3,  z: 24, w: 4, h: 4, type: 'pillars' },
    { x: 24, z: 24, w: 4, h: 4, type: 'pillars' },
    { x: 13, z: 4,  w: 5, h: 4, type: 'sunken' },  // Eerie sunken carpet pit room
    { x: 13, z: 23, w: 5, h: 4, type: 'sunken' },  // Second sunken pit room
    { x: 4,  z: 13, w: 4, h: 5, type: 'dividers' }, // Half-wall divider gallery
    { x: 23, z: 13, w: 4, h: 5, type: 'dividers' }
  ];
  const pillarCells = [];
  const halfWallCells = [];
  world.pitCells.clear();

  for (const hall of openHalls) {
    for (let z = hall.z; z < hall.z + hall.h; z++) {
      for (let x = hall.x; x < hall.x + hall.w; x++) {
        if (x > 0 && z > 0 && x < GRID_SIZE - 1 && z < GRID_SIZE - 1) {
          world.grid[z][x] = CELL_FLOOR;
          if (hall.type === 'sunken' && x > hall.x && x < hall.x + hall.w - 1 && z > hall.z && z < hall.z + hall.h - 1) {
            world.pitCells.add(`${x},${z}`);
          }
        }
      }
    }
    if (hall.type === 'pillars') {
      pillarCells.push({ gx: hall.x + 1, gz: hall.z + 1 });
      pillarCells.push({ gx: hall.x + hall.w - 2, gz: hall.z + hall.h - 2 });
    } else if (hall.type === 'dividers') {
      halfWallCells.push({ gx: hall.x + 1, gz: hall.z + 1, rot: 0 });
      halfWallCells.push({ gx: hall.x + 2, gz: hall.z + 3, rot: Math.PI / 2 });
    }
  }

  // 3. Carve looping bypasses (~17% of interior walls) so player can juke & evade
  for (let z = 2; z < GRID_SIZE - 2; z++) {
    for (let x = 2; x < GRID_SIZE - 2; x++) {
      if (world.grid[z][x] === CELL_WALL) {
        const horizOpen = world.grid[z][x - 1] === CELL_FLOOR && world.grid[z][x + 1] === CELL_FLOOR;
        const vertOpen = world.grid[z - 1][x] === CELL_FLOOR && world.grid[z + 1][x] === CELL_FLOOR;
        if ((horizOpen || vertOpen) && Math.random() < 0.17) {
          world.grid[z][x] = CELL_FLOOR;
        }
      }
    }
  }

  return { pillarCells, halfWallCells };
}
