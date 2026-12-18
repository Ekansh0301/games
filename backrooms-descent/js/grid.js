// Grid helpers, BFS distance/pathfinding and procedural maze generation.
import { GRID_SIZE, CELL_SIZE, CELL, SPAWN_GX, SPAWN_GZ } from './config.js';
import { game } from './state.js';

const HALF_SPAN = (GRID_SIZE * CELL_SIZE) / 2;
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function cellToWorld(gx, gz) {
  return { x: gx * CELL_SIZE - HALF_SPAN + CELL_SIZE * 0.5, z: gz * CELL_SIZE - HALF_SPAN + CELL_SIZE * 0.5 };
}

export function worldToCell(wx, wz) {
  return {
    gx: Math.max(0, Math.min(GRID_SIZE - 1, Math.floor((wx + HALF_SPAN) / CELL_SIZE))),
    gz: Math.max(0, Math.min(GRID_SIZE - 1, Math.floor((wz + HALF_SPAN) / CELL_SIZE)))
  };
}

export function isWalkable(gx, gz) {
  return gx >= 0 && gz >= 0 && gx < GRID_SIZE && gz < GRID_SIZE && game.grid[gz][gx] === CELL.FLOOR;
}

/** Fisher-Yates (the original `sort(() => random - 0.5)` is biased). */
export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

export function computeBfsDistances(startGx, startGz) {
  const dist = Array.from({ length: GRID_SIZE }, () => new Int16Array(GRID_SIZE).fill(-1));
  const queue = [startGx, startGz];
  dist[startGz][startGx] = 0;
  for (let head = 0; head < queue.length; head += 2) {
    const cx = queue[head], cz = queue[head + 1];
    const d = dist[cz][cx];
    for (let i = 0; i < 4; i++) {
      const nx = cx + DIRS4[i][0], nz = cz + DIRS4[i][1];
      if (isWalkable(nx, nz) && dist[nz][nx] === -1) {
        dist[nz][nx] = d + 1;
        queue.push(nx, nz);
      }
    }
  }
  return dist;
}

// Reusable buffers for path searches (the entity re-plans several times per second).
const CELLS = GRID_SIZE * GRID_SIZE;
const parentBuf = new Int16Array(CELLS);
const stampBuf = new Uint32Array(CELLS);
const queueBuf = new Int16Array(CELLS);
let stamp = 0;

/**
 * Shortest 4-connected path in world coordinates, excluding the start cell.
 * Returns null if the goal is unreachable.
 */
export function findPath(fromX, fromZ, toX, toZ) {
  const start = worldToCell(fromX, fromZ);
  const goal = worldToCell(toX, toZ);
  if (!isWalkable(goal.gx, goal.gz) || !isWalkable(start.gx, start.gz)) return null;
  const startK = start.gz * GRID_SIZE + start.gx;
  const goalK = goal.gz * GRID_SIZE + goal.gx;
  stamp++;
  let head = 0, tail = 0;
  queueBuf[tail++] = startK;
  stampBuf[startK] = stamp;
  parentBuf[startK] = -1;
  while (head < tail) {
    const cur = queueBuf[head++];
    if (cur === goalK) {
      const out = [];
      for (let p = cur; p !== startK; p = parentBuf[p]) {
        out.push(cellToWorld(p % GRID_SIZE, Math.floor(p / GRID_SIZE)));
      }
      return out.reverse();
    }
    const cx = cur % GRID_SIZE, cz = (cur / GRID_SIZE) | 0;
    for (let i = 0; i < 4; i++) {
      const nx = cx + DIRS4[i][0], nz = cz + DIRS4[i][1];
      if (!isWalkable(nx, nz)) continue;
      const nk = nz * GRID_SIZE + nx;
      if (stampBuf[nk] !== stamp) {
        stampBuf[nk] = stamp;
        parentBuf[nk] = cur;
        queueBuf[tail++] = nk;
      }
    }
  }
  return null;
}

/**
 * Builds game.grid for a level: recursive-backtracker maze (guaranteed connected), then
 * architectural halls and extra loops. Returns the obstacle cells placed inside halls.
 */
export function generateLevelGrid(levelIdx) {
  const grid = Array.from({ length: GRID_SIZE }, () => new Uint8Array(GRID_SIZE).fill(CELL.WALL));
  game.grid = grid;

  grid[SPAWN_GZ][SPAWN_GX] = CELL.FLOOR;
  const stack = [[SPAWN_GX, SPAWN_GZ]];
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length > 0) {
    const [cx, cz] = stack[stack.length - 1];
    const order = shuffle(dirs.slice());
    let carved = false;
    for (let i = 0; i < 4; i++) {
      const nx = cx + order[i][0], nz = cz + order[i][1];
      if (nx > 0 && nz > 0 && nx < GRID_SIZE - 1 && nz < GRID_SIZE - 1 && grid[nz][nx] === CELL.WALL) {
        grid[cz + order[i][1] / 2][cx + order[i][0] / 2] = CELL.FLOOR;
        grid[nz][nx] = CELL.FLOOR;
        stack.push([nx, nz]);
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }

  const pillarCells = [];
  const halfWallCells = [];
  const halls = [{ x: 10, z: 10, w: 3, h: 3, kind: 'spawn' }];
  if (levelIdx === 0) {
    halls.push(
      { x: 3, z: 3, w: 4, h: 4, kind: 'pillars' }, { x: 16, z: 3, w: 4, h: 4, kind: 'pillars' },
      { x: 3, z: 16, w: 4, h: 4, kind: 'dividers' }, { x: 16, z: 16, w: 4, h: 4, kind: 'pillars' });
  } else if (levelIdx === 1) {
    halls.push(
      { x: 2, z: 2, w: 5, h: 5, kind: 'pillars' }, { x: 16, z: 2, w: 5, h: 5, kind: 'pillars' },
      { x: 2, z: 16, w: 5, h: 5, kind: 'pillars' }, { x: 16, z: 16, w: 5, h: 5, kind: 'pillars' });
  } else if (levelIdx === 2) {
    halls.push({ x: 4, z: 4, w: 3, h: 3, kind: 'junction' }, { x: 16, z: 16, w: 3, h: 3, kind: 'junction' });
  } else {
    halls.push(
      { x: 3, z: 3, w: 5, h: 4, kind: 'pillars' }, { x: 15, z: 3, w: 5, h: 4, kind: 'pillars' },
      { x: 3, z: 15, w: 5, h: 5, kind: 'pillars' }, { x: 15, z: 15, w: 5, h: 5, kind: 'pillars' });
  }

  for (const h of halls) {
    for (let z = h.z; z < h.z + h.h; z++) {
      for (let x = h.x; x < h.x + h.w; x++) {
        if (x > 0 && z > 0 && x < GRID_SIZE - 1 && z < GRID_SIZE - 1) grid[z][x] = CELL.FLOOR;
      }
    }
    if (h.kind === 'pillars') {
      pillarCells.push({ gx: h.x + 1, gz: h.z + 1 }, { gx: h.x + h.w - 2, gz: h.z + h.h - 2 });
    } else if (h.kind === 'dividers') {
      halfWallCells.push({ gx: h.x + 1, gz: h.z + 1, rot: 0 }, { gx: h.x + 2, gz: h.z + 2, rot: Math.PI / 2 });
    }
  }

  // Extra loops so the player can always outmanoeuvre the entity
  const loopChance = levelIdx === 2 ? 0.14 : (levelIdx === 1 ? 0.24 : 0.19);
  for (let z = 2; z < GRID_SIZE - 2; z++) {
    for (let x = 2; x < GRID_SIZE - 2; x++) {
      if (grid[z][x] !== CELL.WALL) continue;
      const hOpen = grid[z][x - 1] === CELL.FLOOR && grid[z][x + 1] === CELL.FLOOR;
      const vOpen = grid[z - 1][x] === CELL.FLOOR && grid[z + 1][x] === CELL.FLOOR;
      if ((hOpen || vOpen) && Math.random() < loopChance) grid[z][x] = CELL.FLOOR;
    }
  }

  return { pillarCells, halfWallCells };
}
