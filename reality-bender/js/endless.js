/**
 * Endless Sanctum: seeded procedural chambers, each verified solvable (and
 * non-trivial) by the BFS solver before it is handed to the player.
 */
import { optPoint } from './geometry.js';
import { createLevelState } from './puzzle.js';
import { analyzePuzzleBFS } from './solver.js';
import { CAMPAIGN_LEVELS } from './levels.js';

export const ENDLESS_NAMES = [
  'Fractured Continuum',
  'Chronos Bastion',
  'Lone Singularity',
  'Astral Crucible',
  'Paradox Spire',
  'Abyssal Tesseract',
  'Quantum Citadel',
  'Vortex of the Architect',
  'Oblivion Causeway',
  'Boundless Rift',
  'Sovereign Nexus',
  'Monolith of Eternity'
];

export function getEndlessRank(floor) {
  if (floor >= 20) return 'ARCHITECT';
  if (floor >= 13) return 'GRANDMASTER';
  if (floor >= 8)  return 'WARLORD';
  if (floor >= 4)  return 'SORCERER';
  return 'ACOLYTE';
}

function createRng(seed) {
  let s = (seed >>> 0) || 424242;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function generateEndlessLevel(floor, salt = 0) {
  const allowGravity = floor >= 3;
  const usePortals = floor >= 2;
  const useSwitches = true;
  const useFragile = floor >= 4;
  const useMoving = floor >= 5;

  const targetSegments = Math.min(9, 4 + Math.floor(floor / 2));
  const minReqMoves = Math.min(18, 6 + Math.floor(floor * 0.85));
  const minReqRotations = floor >= 6 ? 3 : (floor >= 2 ? 2 : 1);

  const switchPalette = ['gold', 'cyan', 'violet'];
  const portalPalette = ['A', 'B'];

  for (let attempt = 0; attempt < 48; attempt++) {
    const seed = floor * 9973 + salt * 104729 + attempt * 733 + 17;
    const rng = createRng(seed);
    const pick = (arr) => arr[Math.floor(rng() * arr.length)];

    const blocks = [];
    const occ = new Set();
    const pKey = (x, y, z) => `${x},${y},${z}`;
    const addB = (b) => {
      const k = pKey(b.x, b.y, b.z);
      if (occ.has(k)) return false;
      occ.add(k);
      blocks.push(b);
      return true;
    };

    let cx = 0, cy = 0, cz = 0;
    let curRot = 0;
    let curGrav = 'down';
    let swCount = 0;
    let ptCount = 0;

    addB({ x: 0, y: 0, z: 0, type: 'normal', gravitySide: allowGravity ? 'both' : 'down' });

    let ok = true;
    const ortho = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];

    for (let seg = 0; seg < targetSegments; seg++) {
      const roll = rng();

      // A. Multi-depth optical perspective shift
      if (seg === 0 || roll < 0.44) {
        const otherRots = [0, 1, 2, 3].filter(r => r !== curRot);
        curRot = pick(otherRots);
        const uvSteps = [{ du: 1, dv: 0 }, { du: -1, dv: 0 }, { du: 0, dv: 1 }, { du: 0, dv: -1 }];
        const stp = pick(uvSteps);
        const dz = cz <= 0 ? 2 : (cz >= 4 ? -2 : (rng() < 0.6 ? 2 : -2));
        const pt = optPoint({ x: cx, y: cy, z: cz }, curRot, stp.du, stp.dv, dz);

        const t = (useFragile && seg > 1 && rng() < 0.35) ? 'fragile' : 'normal';
        if (!addB({ x: pt.x, y: pt.y, z: pt.z, type: t, gravitySide: allowGravity ? curGrav : 'both' })) {
          ok = false; break;
        }
        cx = pt.x; cy = pt.y; cz = pt.z;
      }
      // B. Switch + Bridge or Laser Gate interlock
      else if (useSwitches && swCount < (floor >= 7 ? 3 : 2) && roll < 0.68) {
        const sid = switchPalette[swCount++];
        const free = ortho.filter(d => !occ.has(pKey(cx + d.dx, cy + d.dy, cz)));
        if (free.length < 2) { ok = false; break; }

        // Ensure hub is not fragile so player can return after hitting switch!
        const hub = blocks.find(b => b.x === cx && b.y === cy && b.z === cz);
        if (hub && hub.type === 'fragile') hub.type = 'normal';

        const bDir = free[0];
        const fDir = free[1];

        // Place switch on an optical spur off branch for extra challenge!
        const swBase = { x: cx + bDir.dx, y: cy + bDir.dy, z: cz };
        if (rng() < 0.55) {
          const spurRot = pick([0, 1, 2, 3].filter(r => r !== curRot));
          const swPt = optPoint({ x: cx, y: cy, z: cz }, spurRot, bDir.dx, bDir.dy, 2);
          if (!addB({ x: swPt.x, y: swPt.y, z: swPt.z, type: 'switch', switchId: sid, gravitySide: allowGravity ? curGrav : 'both' })) {
            addB({ x: swBase.x, y: swBase.y, z: swBase.z, type: 'switch', switchId: sid, gravitySide: allowGravity ? curGrav : 'both' });
          }
        } else {
          addB({ x: swBase.x, y: swBase.y, z: swBase.z, type: 'switch', switchId: sid, gravitySide: allowGravity ? curGrav : 'both' });
        }

        const nx = cx + fDir.dx, ny = cy + fDir.dy;
        const isHazard = rng() < 0.45;
        addB({
          x: nx, y: ny, z: cz,
          type: isHazard ? 'hazard' : 'bridge',
          switchId: sid,
          initialActive: isHazard,
          gravitySide: allowGravity ? curGrav : 'both'
        });
        cx = nx; cy = ny;
      }
      // C. Paired Dimensional Portal to isolated monolith
      else if (usePortals && ptCount < portalPalette.length && roll < 0.84) {
        const pid = portalPalette[ptCount++];
        const free = ortho.filter(d => !occ.has(pKey(cx + d.dx, cy + d.dy, cz)));
        if (free.length === 0) { ok = false; break; }
        const d = pick(free);
        addB({ x: cx + d.dx, y: cy + d.dy, z: cz, type: 'portal', portalId: pid, gravitySide: allowGravity ? curGrav : 'both' });

        const jx = cx + (rng() < 0.5 ? 4 : -4);
        const jy = cy + (rng() < 0.5 ? 4 : -4);
        const jz = Math.max(0, Math.min(4, cz + (rng() < 0.5 ? 1 : -1)));
        if (!addB({ x: jx, y: jy, z: jz, type: 'portal', portalId: pid, gravitySide: 'both' })) {
          ok = false; break;
        }
        cx = jx; cy = jy; cz = jz;
      }
      // D. Gravity Inversion Flip
      else if (allowGravity && roll < 0.94) {
        const hub = blocks.find(b => b.x === cx && b.y === cy && b.z === cz);
        if (hub) hub.gravitySide = 'both';
        curGrav = curGrav === 'down' ? 'up' : 'down';
        const free = ortho.filter(d => !occ.has(pKey(cx + d.dx, cy + d.dy, cz)));
        if (free.length === 0) { ok = false; break; }
        const d = pick(free);
        cx += d.dx; cy += d.dy;
        addB({ x: cx, y: cy, z: cz, type: 'normal', gravitySide: curGrav });
      }
      // E. Horizontal / Fragile extension
      else {
        const free = ortho.filter(d => !occ.has(pKey(cx + d.dx, cy + d.dy, cz)));
        if (free.length === 0) { ok = false; break; }
        const d = pick(free);
        cx += d.dx; cy += d.dy;
        addB({
          x: cx, y: cy, z: cz,
          type: (useFragile && rng() < 0.5) ? 'fragile' : 'normal',
          gravitySide: allowGravity ? curGrav : 'both'
        });
      }
    }

    if (!ok) continue;

    // Final Exit Sanctum tile
    const exitFree = ortho.filter(d => !occ.has(pKey(cx + d.dx, cy + d.dy, cz)));
    if (exitFree.length === 0) continue;
    const ed = pick(exitFree);
    addB({ x: cx + ed.dx, y: cy + ed.dy, z: cz, type: 'exit', gravitySide: 'both' });

    // Optional Moving Sled on Floor 5+
    if (useMoving && blocks.length >= 7 && rng() < 0.5) {
      const mid = blocks[Math.floor(blocks.length * 0.55)];
      if (mid && mid.type === 'normal') {
        const mFree = ortho.filter(d => !occ.has(pKey(mid.x + d.dx, mid.y + d.dy, mid.z)));
        if (mFree.length > 0) {
          const md = pick(mFree);
          mid.type = 'moving';
          mid.moveDelta = [md.dx, md.dy, 0];
        }
      }
    }

    const titleBase = ENDLESS_NAMES[(floor + salt) % ENDLESS_NAMES.length];
    const lvl = {
      id: 1000 + floor,
      isEndless: true,
      endlessFloor: floor,
      title: `${titleBase} #${floor}`,
      par: 12,
      allowGravity,
      hint: `Endless Floor ${floor} (${getEndlessRank(floor)}) — Manipulate space and conquer the anomaly.`,
      start: { x: 0, y: 0, z: 0 },
      blocks
    };

    const analysis = analyzePuzzleBFS(createLevelState(lvl), allowGravity, 10000);
    if (analysis && analysis.solvable && analysis.minMoves >= minReqMoves && analysis.rotationsUsed >= minReqRotations) {
      lvl.par = analysis.minMoves + 1;
      return lvl;
    }
  }

  // Deterministic verified fallback if RNG hit attempt cap
  const fbIdx = Math.min(CAMPAIGN_LEVELS.length - 1, 14 + ((floor + salt) % 16));
  const fb = JSON.parse(JSON.stringify(CAMPAIGN_LEVELS[fbIdx]));
  fb.id = 1000 + floor;
  fb.isEndless = true;
  fb.endlessFloor = floor;
  fb.title = `${ENDLESS_NAMES[(floor + salt) % ENDLESS_NAMES.length]} #${floor}`;
  return fb;
}
