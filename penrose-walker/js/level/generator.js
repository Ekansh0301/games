// Procedural levels for Endless and Rift modes. Every generated level is run
// through the validator, so it is always solvable and always needs a seam.

import { CANONICAL_ANGLES, RIFT_INTERVAL_MS } from '../config.js';
import { DIRS, DIR_LIST } from '../geometry.js';
import { createRng, pick, shuffled } from '../rng.js';
import { LevelBuilder } from './builder.js';
import { createCampaignLevels } from './campaign.js';
import { validateLevel } from './solver.js';

const REALM_NAMES = [
  'Echo Rift', 'Chrono Citadel', 'Aurora Fracture', 'Quantum Spire',
  'Obsidian Nexus', 'Verdant Horizon', 'Astral Bastion', 'Prism Vault',
  'Cipher Bridge', 'Singularity', 'Meridian Prism', 'Zenith Core',
  'Monolith Reach', 'Ascent', 'Archway', 'Seam Scar'
];

const START_ANGLES = [14, 102, 194, 286];
const MAX_ATTEMPTS = 60;

function attemptLevel({ seed, attempt, badge, title, subtitle, numJumps, numSwitches, quote }) {
  const rng = createRng((seed * 2654435761 + attempt * 1013904223) >>> 0);
  const b = new LevelBuilder({
    id: `proc_${seed}_${attempt}`,
    badge, title, subtitle,
    startAngle: pick(START_ANGLES, rng),
    quote
  });

  let cur = b.addTile(0, 0, 0, 'deck', { isStart: true });
  b.addPillarBelow(cur.x, cur.y, cur.z, 3);
  cur = b.stepFrom(cur, pick(DIR_LIST, rng), 'deck');

  let prevAngle = null;
  let switchesPlaced = 0;

  for (let seg = 0; seg < numJumps; seg++) {
    const lockAngle = pick(CANONICAL_ANGLES.filter((a) => a !== prevAngle), rng);
    prevAngle = lockAngle;

    const jumpDir = shuffled(DIR_LIST, rng).find((name) => {
      const d = DIRS[name];
      return !b.hasTileAt(cur.x + d.dx, cur.y, cur.z + d.dz);
    });
    if (!jumpDir) return null;

    const groupName = `seg_${seg}`;
    const wantSwitch = switchesPlaced < numSwitches && (seg >= 1 || numJumps <= 2) && rng() < 0.72;
    let switchTile = null;
    if (wantSwitch) {
      for (const name of shuffled(DIR_LIST.filter((n) => n !== jumpDir), rng)) {
        const d = DIRS[name];
        if (!b.hasTileAt(cur.x + d.dx, cur.y, cur.z + d.dz)) {
          switchTile = b.addTile(cur.x + d.dx, cur.y, cur.z + d.dz, 'deck', { group: cur.group });
          break;
        }
      }
    }

    const kMag = rng() < 0.75 ? 3 : 4;
    const landType = rng() < 0.35 ? 'stair' : 'deck';
    const landTile = b.opticalJumpFrom(cur, jumpDir, lockAngle, kMag, landType, {
      group: groupName,
      dir: landType === 'stair' ? jumpDir : null
    });

    if (switchTile) {
      const restY = rng() < 0.55 ? -3 : 3;
      b.registerSwitch(`proc_sw_${switchesPlaced++}`, switchTile, groupName, [0, restY, 0], [0, 0, 0]);
    }

    cur = landTile;
    b.addPillarBelow(cur.x, cur.y, cur.z, 2 + Math.floor(rng() * 3), groupName);

    const walkLen = 2 + Math.floor(rng() * 2);
    let walkDir = cur.type === 'stair' ? cur.dir : pick(DIR_LIST, rng);

    for (let stepIdx = 0; stepIdx < walkLen; stepIdx++) {
      const isFinal = seg === numJumps - 1 && stepIdx === walkLen - 1;
      const nextType = isFinal
        ? 'goal'
        : stepIdx === 0 && cur.type !== 'stair' && rng() < 0.65 ? 'stair' : 'deck';

      if (cur.type !== 'stair' && stepIdx > 0 && rng() < 0.45) {
        walkDir = pick(DIR_LIST.filter((n) => n !== DIRS[walkDir].opp), rng);
      }

      const blocked = (dirName) => {
        const d = DIRS[dirName];
        return b.hasTileAt(cur.x + d.dx, b.exitHeight(cur, dirName), cur.z + d.dz);
      };
      if (blocked(walkDir)) {
        const alt = DIR_LIST.find((n) => !(cur.type === 'stair' && n !== cur.dir) && !blocked(n));
        if (!alt) return null;
        walkDir = alt;
      }

      cur = b.stepFrom(cur, walkDir, nextType, {
        group: groupName,
        dir: nextType === 'stair' ? walkDir : null
      });
    }
    b.addPillarBelow(cur.x, cur.y, cur.z, 3 + Math.floor(rng() * 2), groupName);
  }

  if (!b.goalId) return null;
  const level = b.build();
  const check = validateLevel(level);
  if (!check.ok || check.par < 5) return null;
  level.par = check.par;
  return level;
}

function generateProceduralLevel(params) {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const level = attemptLevel({ ...params, attempt });
    if (level) return level;
  }
  // Guaranteed-valid fallback: a hand-built level wearing the requested labels.
  const fallback = createCampaignLevels()[(params.seed >>> 0) % 3];
  return { ...fallback, id: `fallback_${params.seed}`, badge: params.badge, title: params.title, subtitle: params.subtitle };
}

export function generateEndlessLevel(depth, salt) {
  const numJumps = Math.min(5, 2 + Math.floor((depth - 1) / 2));
  const numSwitches = depth <= 1 ? 0 : depth <= 4 ? 1 : 2;
  const rng = createRng(depth * 7919 + salt * 104729);
  const realm = pick(REALM_NAMES, rng);
  const cores = numSwitches ? ` · ${numSwitches} quantum pad${numSwitches > 1 ? 's' : ''}` : '';
  return generateProceduralLevel({
    seed: depth * 31337 + salt * 9973,
    badge: `D${depth}`,
    title: `Depth ${depth}: ${realm}`,
    subtitle: `Endless · ${numJumps} optical seams${cores}`,
    numJumps,
    numSwitches,
    quote: `Depth ${depth} stabilised. Deeper fractures lie ahead.`
  });
}

export function getCurrentRiftSlot(now = Date.now()) {
  return Math.floor(now / RIFT_INTERVAL_MS);
}

export function riftWorldNumber(slot) {
  return 100 + (slot % 899);
}

export function generateRiftLevel(slot) {
  const rng = createRng((slot * 48271) >>> 0);
  const realm = pick(REALM_NAMES, rng);
  const world = riftWorldNumber(slot);
  const numJumps = 3 + (slot % 2);
  const numSwitches = 1 + (slot % 2);
  return generateProceduralLevel({
    seed: (slot * 1664525 + 1013904223) >>> 0,
    badge: `R${world}`,
    title: `${realm} (World ${world})`,
    subtitle: `Rift · ${numJumps} optical seams · ${numSwitches} quantum pad${numSwitches > 1 ? 's' : ''}`,
    numJumps,
    numSwitches,
    quote: `World ${world} sealed before the next shift.`
  });
}
