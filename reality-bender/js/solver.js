/**
 * Exact breadth-first solver over the full puzzle state space:
 * (player tile, rotation, gravity, switch / fragile / sled state).
 * Used to verify levels, compute par, drive hints and detect dead ends.
 */
import {
  cloneState, applyStep, applyRotate, applyGravity, getWalkableNeighbors, isBlockWalkable
} from './puzzle.js';

/**
 * @returns {{solvable:boolean, truncated:boolean, minMoves?:number, rotationsUsed?:number,
 *   gravityUsed?:number, firstAction?:object|null}}
 *   `truncated` is true when the search hit `maxNodes` before exhausting the space,
 *   so `solvable:false` is then inconclusive.
 */
export function analyzePuzzleBFS(rootState, allowGravity, maxNodes = 16000) {
  const dynamicIdx = [];
  for (let i = 0; i < rootState.blocks.length; i++) {
    const t = rootState.blocks[i].type;
    if (t === 'bridge' || t === 'hazard' || t === 'fragile' || t === 'moving') dynamicIdx.push(i);
  }

  // Dynamic block state is packed into two 30-bit integers (up to 60 blocks).
  const keyOf = (st) => {
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < dynamicIdx.length; i++) {
      const b = st.blocks[dynamicIdx[i]];
      let v = 0;
      if (b.type === 'bridge' || b.type === 'hazard') v = b.active ? 1 : 0;
      else if (b.type === 'fragile') v = b.collapsed ? 1 : 0;
      else v = b.movePhase;
      if (i < 30) lo = lo * 2 + v;
      else hi = hi * 2 + v;
    }
    return `${st.playerBlockIdx}:${st.rotIndex}:${st.gravity === 'up' ? 1 : 0}:${lo}:${hi}`;
  };

  const startState = cloneState(rootState);
  const visited = new Set([keyOf(startState)]);
  const queue = [{ st: startState, depth: 0, rotationsUsed: 0, gravityUsed: 0, firstAction: null }];
  let head = 0;

  const enqueue = (st, parent, rotations, gravityFlips, firstAction) => {
    const k = keyOf(st);
    if (visited.has(k)) return;
    visited.add(k);
    queue.push({
      st,
      depth: parent.depth + 1,
      rotationsUsed: parent.rotationsUsed + rotations,
      gravityUsed: parent.gravityUsed + gravityFlips,
      firstAction: parent.firstAction || firstAction
    });
  };

  while (head < queue.length && head < maxNodes) {
    const node = queue[head++];
    const { st } = node;
    const current = st.blocks[st.playerBlockIdx];

    if (current.type === 'exit' && isBlockWalkable(current, st.gravity)) {
      return {
        solvable: true,
        truncated: false,
        minMoves: node.depth,
        rotationsUsed: node.rotationsUsed,
        gravityUsed: node.gravityUsed,
        firstAction: node.firstAction
      };
    }

    const neighbors = getWalkableNeighbors(st, st.playerBlockIdx);
    for (let i = 0; i < neighbors.length; i++) {
      const next = cloneState(st);
      if (!applyStep(next, neighbors[i].idx).ok) continue;
      enqueue(next, node, 0, 0, { type: 'move', blockIdx: neighbors[i].idx });
    }

    for (const dir of [1, -1]) {
      const next = cloneState(st);
      applyRotate(next, dir);
      enqueue(next, node, 1, 0, { type: 'rotate', dir });
    }

    if (allowGravity) {
      const next = cloneState(st);
      if (applyGravity(next)) enqueue(next, node, 0, 1, { type: 'gravity' });
    }
  }
  return { solvable: false, truncated: head < queue.length };
}
