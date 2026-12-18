// Level graph, state-space solver and validator.
//
// A "state" is (tile, set of triggered switches). The solver is a plain BFS
// over that space; it proves solvability, yields the minimum step count used
// as the par for star ratings, and powers hints.

import { DIRS, project } from '../geometry.js';

const graphCache = new WeakMap();

/**
 * Adjacency lists for walking. Each edge is directed:
 * { to, dir, oppDir, optical: null | {id, lockAngle}, reqs: switchId[], reqMask }
 */
export function buildLevelGraph(level) {
  const cached = graphCache.get(level);
  if (cached) return cached;

  const switchIndex = new Map(level.switches.map((sw, i) => [sw.id, i]));
  const adj = new Map(level.tiles.map((t) => [t.id, []]));
  const maskOf = (reqs) => reqs.reduce((m, id) => m | (1 << (switchIndex.get(id) ?? 0)), 0);

  for (const pe of level.physicalEdges) {
    const reqMask = maskOf(pe.requiresSwitches);
    adj.get(pe.a).push({ to: pe.b, dir: pe.dirAB, oppDir: pe.dirBA, optical: null, reqs: pe.requiresSwitches, reqMask });
    adj.get(pe.b).push({ to: pe.a, dir: pe.dirBA, oppDir: pe.dirAB, optical: null, reqs: pe.requiresSwitches, reqMask });
  }
  for (const oe of level.opticalEdges) {
    const reqMask = maskOf(oe.requiresSwitches);
    const optical = { id: oe.id, lockAngle: oe.lockAngle };
    adj.get(oe.from).push({ to: oe.to, dir: oe.stepDir, oppDir: oe.oppDir, optical, reqs: oe.requiresSwitches, reqMask });
    adj.get(oe.to).push({ to: oe.from, dir: oe.oppDir, oppDir: oe.stepDir, optical, reqs: oe.requiresSwitches, reqMask });
  }

  const graph = { adj, switchIndex };
  graphCache.set(level, graph);
  return graph;
}

/**
 * Shortest sequence of moves from `startId` to the goal.
 * @param {Iterable<string>} triggeredSwitches switches already active
 * @param {{allowOptical?: boolean}} options allowOptical=false ignores seams entirely
 * @returns {{solvable: boolean, steps: Array}} steps: {fromId, toId, angle, triggeredSwitch}
 */
export function solveLevel(level, startId, triggeredSwitches = [], { allowOptical = true } = {}) {
  const { adj, switchIndex } = buildLevelGraph(level);
  const tileById = new Map(level.tiles.map((t) => [t.id, t]));
  const tileIndex = new Map(level.tiles.map((t, i) => [t.id, i]));
  const maskCount = 1 << level.switches.length;

  let initMask = 0;
  for (const id of triggeredSwitches) {
    if (switchIndex.has(id)) initMask |= 1 << switchIndex.get(id);
  }
  const stateKey = (id, mask) => tileIndex.get(id) * maskCount + mask;

  const startKey = stateKey(startId, initMask);
  const parent = new Map([[startKey, null]]);
  const queue = [{ id: startId, mask: initMask }];
  let goalKey = null;

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const curKey = stateKey(cur.id, cur.mask);
    if (cur.id === level.goalId) { goalKey = curKey; break; }

    for (const edge of adj.get(cur.id)) {
      if ((cur.mask & edge.reqMask) !== edge.reqMask) continue;
      if (edge.optical && !allowOptical) continue;

      const next = tileById.get(edge.to);
      let nextMask = cur.mask;
      if (next.switchId && switchIndex.has(next.switchId)) nextMask |= 1 << switchIndex.get(next.switchId);

      const key = stateKey(edge.to, nextMask);
      if (parent.has(key)) continue;
      parent.set(key, {
        prevKey: curKey,
        fromId: cur.id,
        toId: edge.to,
        angle: edge.optical ? edge.optical.lockAngle : null,
        triggeredSwitch: nextMask !== cur.mask ? next.switchId : null
      });
      queue.push({ id: edge.to, mask: nextMask });
    }
  }

  if (goalKey === null) return { solvable: false, steps: [] };
  const steps = [];
  for (let k = goalKey; k !== startKey;) {
    const p = parent.get(k);
    steps.push(p);
    k = p.prevKey;
  }
  steps.reverse();
  return { solvable: true, steps };
}

/**
 * Checks a level is well formed and actually a puzzle:
 *  1. no two tiles share a grid cell
 *  2. every optical seam projects to the same screen position (error < 1e-4)
 *  3. the goal is reachable from the start
 *  4. the goal is NOT reachable without crossing at least one optical seam
 * @returns {{ok: boolean, reason?: string, par?: number}}
 */
export function validateLevel(level) {
  const seen = new Set();
  for (const t of level.tiles) {
    const k = `${t.x},${t.y},${t.z}`;
    if (seen.has(k)) return { ok: false, reason: 'overlapping tiles' };
    seen.add(k);
  }

  const byId = new Map(level.tiles.map((t) => [t.id, t]));
  const p = { u: 0, v: 0 };
  const q = { u: 0, v: 0 };
  for (const oe of level.opticalEdges) {
    const a = byId.get(oe.from);
    const b = byId.get(oe.to);
    if (!a || !b) return { ok: false, reason: 'dangling optical edge' };
    const rad = (oe.lockAngle * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const d = DIRS[oe.stepDir];
    const hA = a.type === 'stair' && oe.stepDir === a.dir ? a.y + 1 : a.y;
    const hB = b.type === 'stair' && oe.oppDir === b.dir ? b.y + 1 : b.y;
    project(a.x + d.dx * 0.5, hA, a.z + d.dz * 0.5, c, s, p);
    project(b.x - d.dx * 0.5, hB, b.z - d.dz * 0.5, c, s, q);
    if (Math.hypot(p.u - q.u, p.v - q.v) > 1e-4) return { ok: false, reason: 'seam does not align' };
  }

  const solved = solveLevel(level, level.startId);
  if (!solved.solvable) return { ok: false, reason: 'unsolvable' };
  if (solveLevel(level, level.startId, [], { allowOptical: false }).solvable) {
    return { ok: false, reason: 'solvable without any optical seam' };
  }
  return { ok: true, par: solved.steps.length };
}
