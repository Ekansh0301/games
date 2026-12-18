// Grid helpers, BFS distance/pathfinding and procedural maze generation.
import { MAX_GRID_SIZE, CELL_SIZE, CELL, LEVELS } from './config.js';
import { game } from './state.js';

const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Half the side length of the current level in metres. */
export function halfSpan() {
  return (game.gridSize * CELL_SIZE) / 2;
}

export function cellToWorld(gx, gz) {
  const half = halfSpan();
  return { x: gx * CELL_SIZE - half + CELL_SIZE * 0.5, z: gz * CELL_SIZE - half + CELL_SIZE * 0.5 };
}

export function worldToCell(wx, wz) {
  const half = halfSpan();
  const max = game.gridSize - 1;
  return {
    gx: Math.max(0, Math.min(max, Math.floor((wx + half) / CELL_SIZE))),
    gz: Math.max(0, Math.min(max, Math.floor((wz + half) / CELL_SIZE)))
  };
}

export function isWalkable(gx, gz) {
  const n = game.gridSize;
  return gx >= 0 && gz >= 0 && gx < n && gz < n && game.grid[gz][gx] === CELL.FLOOR;
}

export function isPitCell(gx, gz) {
  return game.pitCells.has(`${gx},${gz}`);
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
  const n = game.gridSize;
  const dist = Array.from({ length: n }, () => new Int16Array(n).fill(-1));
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
const CELLS = MAX_GRID_SIZE * MAX_GRID_SIZE;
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
  const n = game.gridSize;
  const startK = start.gz * n + start.gx;
  const goalK = goal.gz * n + goal.gx;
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
        out.push(cellToWorld(p % n, Math.floor(p / n)));
      }
      return out.reverse();
    }
    const cx = cur % n, cz = (cur / n) | 0;
    for (let i = 0; i < 4; i++) {
      const nx = cx + DIRS4[i][0], nz = cz + DIRS4[i][1];
      if (!isWalkable(nx, nz)) continue;
      const nk = nz * n + nx;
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
 * Builds game.grid (and game.pitCells) for a level: recursive-backtracker maze (guaranteed
 * connected), then architectural halls and extra loops. Returns the obstacle cells placed
 * inside the halls.
 */
export function generateLevelGrid(levelIdx) {
  const cfg = LEVELS[levelIdx];
  const n = cfg.gridSize;
  const sx = cfg.spawn.gx, sz = cfg.spawn.gz;
  game.gridSize = n;
  game.spawnGx = sx;
  game.spawnGz = sz;
  game.pitCells = new Set();

  const grid = Array.from({ length: n }, () => new Uint8Array(n).fill(CELL.WALL));
  game.grid = grid;

  grid[sz][sx] = CELL.FLOOR;
  const stack = [[sx, sz]];
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length > 0) {
    const [cx, cz] = stack[stack.length - 1];
    const order = shuffle(dirs.slice());
    let carved = false;
    for (let i = 0; i < 4; i++) {
      const nx = cx + order[i][0], nz = cz + order[i][1];
      if (nx > 0 && nz > 0 && nx < n - 1 && nz < n - 1 && grid[nz][nx] === CELL.WALL) {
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
  const halls = [{ x: sx - 1, z: sz - 1, w: 3, h: 3, kind: 'spawn' }];
  if (levelIdx === 0) {
    halls.push(
      { x: 3, z: 3, w: 4, h: 4, kind: 'pillars' }, { x: 24, z: 3, w: 4, h: 4, kind: 'pillars' },
      { x: 3, z: 24, w: 4, h: 4, kind: 'pillars' }, { x: 24, z: 24, w: 4, h: 4, kind: 'pillars' },
      { x: 13, z: 4, w: 5, h: 4, kind: 'sunken' }, { x: 13, z: 23, w: 5, h: 4, kind: 'sunken' },
      { x: 4, z: 13, w: 4, h: 5, kind: 'dividers' }, { x: 23, z: 13, w: 4, h: 5, kind: 'dividers' });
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
        if (x > 0 && z > 0 && x < n - 1 && z < n - 1) {
          grid[z][x] = CELL.FLOOR;
          if (h.kind === 'sunken' && x > h.x && x < h.x + h.w - 1 && z > h.z && z < h.z + h.h - 1) {
            game.pitCells.add(`${x},${z}`);
          }
        }
      }
    }
    if (h.kind === 'pillars') {
      pillarCells.push({ gx: h.x + 1, gz: h.z + 1 }, { gx: h.x + h.w - 2, gz: h.z + h.h - 2 });
    } else if (h.kind === 'dividers') {
      halfWallCells.push({ gx: h.x + 1, gz: h.z + 1, rot: 0 }, { gx: h.x + 2, gz: h.z + 3, rot: Math.PI / 2 });
    }
  }

  // Extra loops so the player can always outmanoeuvre the entity
  for (let z = 2; z < n - 2; z++) {
    for (let x = 2; x < n - 2; x++) {
      if (grid[z][x] !== CELL.WALL) continue;
      const hOpen = grid[z][x - 1] === CELL.FLOOR && grid[z][x + 1] === CELL.FLOOR;
      const vOpen = grid[z - 1][x] === CELL.FLOOR && grid[z + 1][x] === CELL.FLOOR;
      if ((hOpen || vOpen) && Math.random() < cfg.loopChance) grid[z][x] = CELL.FLOOR;
    }
  }

  return { pillarCells, halfWallCells };
}
