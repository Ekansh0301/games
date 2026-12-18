/**
 * Puzzle rules: level state, walkability, optical adjacency, and the
 * state transitions (step / rotate / gravity flip). Pure logic, no DOM.
 */
import { viewRx, viewRy } from './geometry.js';

export function createLevelState(levelDef) {
  const blocks = levelDef.blocks.map((b, idx) => ({
    idx,
    baseX: b.x,
    baseY: b.y,
    baseZ: b.z,
    x: b.x,
    y: b.y,
    z: b.z,
    type: b.type,
    switchId: b.switchId || null,
    active: b.type === 'bridge'
      ? Boolean(b.initialActive)
      : (b.type === 'hazard' ? (b.initialActive !== false) : true),
    portalId: b.portalId || null,
    moveDelta: b.moveDelta || null,
    movePhase: 0,
    gravitySide: b.gravitySide || 'both',
    collapsed: false,
    sortDepth: 0
  }));

  const startBlock = blocks.find(
    b => b.x === levelDef.start.x && b.y === levelDef.start.y && b.z === levelDef.start.z
  ) || blocks[0];

  return {
    levelId: levelDef.id,
    rotIndex: 0,
    gravity: 'down',
    playerBlockIdx: startBlock.idx,
    moves: 0,
    blocks
  };
}

export function cloneState(s) {
  return {
    levelId: s.levelId,
    rotIndex: s.rotIndex,
    gravity: s.gravity,
    playerBlockIdx: s.playerBlockIdx,
    moves: s.moves,
    blocks: s.blocks.map(b => ({ ...b }))
  };
}

function isSolidVisible(b) {
  if (!b || b.collapsed) return false;
  if (b.type === 'bridge' && !b.active) return false;
  return true;
}

export function isBlockWalkable(b, gravity) {
  if (!b || b.collapsed) return false;
  if (b.type === 'bridge' && !b.active) return false;
  if (b.type === 'hazard' && b.active) return false;
  if (b.gravitySide === 'down' && gravity !== 'down') return false;
  if (b.gravitySide === 'up' && gravity !== 'up') return false;
  return true;
}

/** True when a closer solid block covers the same screen cell as `target`. */
function isOccluded(s, target) {
  const r = s.rotIndex;
  const rxT = viewRx(target.x, target.y, r);
  const ryT = viewRy(target.x, target.y, r);
  const uT = rxT - target.z;
  const vT = ryT - target.z;
  const depthT = rxT + ryT + target.z;
  const blocks = s.blocks;
  for (let i = 0; i < blocks.length; i++) {
    const other = blocks[i];
    if (other.idx === target.idx || !isSolidVisible(other)) continue;
    const rxO = viewRx(other.x, other.y, r);
    const ryO = viewRy(other.x, other.y, r);
    if (rxO - other.z === uT && ryO - other.z === vT && rxO + ryO + other.z > depthT) {
      return true;
    }
  }
  return false;
}

export function canStepBetween(s, fromBlock, toBlock) {
  if (fromBlock.idx === toBlock.idx) return false;
  if (!isBlockWalkable(fromBlock, s.gravity) || !isBlockWalkable(toBlock, s.gravity)) {
    return false;
  }

  // 1. Direct orthogonal adjacency on the same elevation
  const dx = Math.abs(fromBlock.x - toBlock.x);
  const dy = Math.abs(fromBlock.y - toBlock.y);
  const dz = Math.abs(fromBlock.z - toBlock.z);
  if (dz === 0 && dx + dy === 1) return true;

  // 2. Optical adjacency at the current room rotation
  const r = s.rotIndex;
  const uA = viewRx(fromBlock.x, fromBlock.y, r) - fromBlock.z;
  const vA = viewRy(fromBlock.x, fromBlock.y, r) - fromBlock.z;
  const uB = viewRx(toBlock.x, toBlock.y, r) - toBlock.z;
  const vB = viewRy(toBlock.x, toBlock.y, r) - toBlock.z;
  if (Math.abs(uA - uB) + Math.abs(vA - vB) === 1) {
    return !isOccluded(s, fromBlock) && !isOccluded(s, toBlock);
  }
  return false;
}

export function getWalkableNeighbors(s, fromIdx, out = []) {
  out.length = 0;
  const fromBlock = s.blocks[fromIdx];
  for (let i = 0; i < s.blocks.length; i++) {
    if (canStepBetween(s, fromBlock, s.blocks[i])) out.push(s.blocks[i]);
  }
  return out;
}

function advanceMovingPlatforms(s) {
  for (let i = 0; i < s.blocks.length; i++) {
    const b = s.blocks[i];
    if (b.type === 'moving' && b.moveDelta) {
      b.movePhase = b.movePhase === 0 ? 1 : 0;
      b.x = b.baseX + b.moveDelta[0] * b.movePhase;
      b.y = b.baseY + b.moveDelta[1] * b.movePhase;
      b.z = b.baseZ + b.moveDelta[2] * b.movePhase;
    }
  }
}

export function applyStep(s, targetIdx) {
  const prevBlock = s.blocks[s.playerBlockIdx];
  const targetBlock = s.blocks[targetIdx];
  if (!targetBlock || !canStepBetween(s, prevBlock, targetBlock)) return { ok: false };

  let shatteredBlock = null;
  if (prevBlock.type === 'fragile') {
    prevBlock.collapsed = true;
    shatteredBlock = prevBlock;
  }

  s.playerBlockIdx = targetIdx;
  s.moves += 1;

  let triggeredSwitch = null;
  let warpedTo = null;

  if (targetBlock.type === 'switch' && targetBlock.switchId) {
    triggeredSwitch = targetBlock.switchId;
    for (let i = 0; i < s.blocks.length; i++) {
      const b = s.blocks[i];
      if (b.switchId === targetBlock.switchId && (b.type === 'bridge' || b.type === 'hazard')) {
        b.active = !b.active;
      }
    }
  }

  if (targetBlock.type === 'portal' && targetBlock.portalId) {
    const twin = s.blocks.find(
      b => b.type === 'portal' && b.portalId === targetBlock.portalId && b.idx !== targetBlock.idx
    );
    if (twin && isBlockWalkable(twin, s.gravity)) {
      warpedTo = twin;
      s.playerBlockIdx = twin.idx;
    }
  }

  advanceMovingPlatforms(s);

  const landed = s.blocks[s.playerBlockIdx];
  return {
    ok: true,
    shatteredBlock,
    triggeredSwitch,
    warpedFrom: warpedTo ? targetBlock : null,
    warpedTo,
    reachedExit: landed.type === 'exit' && isBlockWalkable(landed, s.gravity)
  };
}

export function applyRotate(s, dir) {
  s.rotIndex = (((s.rotIndex + dir) % 4) + 4) % 4;
  s.moves += 1;
  advanceMovingPlatforms(s);
}

export function applyGravity(s) {
  const nextGravity = s.gravity === 'down' ? 'up' : 'down';
  const current = s.blocks[s.playerBlockIdx];
  if (!isBlockWalkable(current, nextGravity)) return false;
  s.gravity = nextGravity;
  s.moves += 1;
  advanceMovingPlatforms(s);
  return true;
}

/**
 * Shortest legal walk to `goalIdx` under the current rotation/gravity, simulating
 * fragile tiles and moving sleds along the way. Returns an array of block
 * indices, [] if already there, or null if unreachable. Used for click-to-move
 * and the hover path preview.
 */
export function findClickPath(rootState, goalIdx) {
  if (rootState.playerBlockIdx === goalIdx) return [];
  const hasMoving = rootState.blocks.some(b => b.type === 'moving');

  const startSnap = cloneState(rootState);
  const queue = [{ st: startSnap, path: [] }];
  let head = 0;
  const visited = new Set([`${startSnap.playerBlockIdx}|0`]);

  while (head < queue.length && head < 500) {
    const { st, path } = queue[head++];
    if (path.length >= 16) continue;
    const neighbors = getWalkableNeighbors(st, st.playerBlockIdx);

    for (let i = 0; i < neighbors.length; i++) {
      const n = neighbors[i];
      const nextPath = [...path, n.idx];
      if (n.idx === goalIdx) return nextPath;
      // Never auto-walk *through* a portal or switch unless it is the destination
      if (n.type === 'portal' || n.type === 'switch') continue;

      const nextSt = cloneState(st);
      if (!applyStep(nextSt, n.idx).ok) continue;

      const key = `${nextSt.playerBlockIdx}|${hasMoving ? (nextPath.length % 2) : 0}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ st: nextSt, path: nextPath });
      }
    }
  }
  return null;
}
