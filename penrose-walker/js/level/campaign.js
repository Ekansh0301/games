// The eight hand-built campaign levels.

import { LevelBuilder } from './builder.js';
import { validateLevel } from './solver.js';

function finish(builder) {
  const level = builder.build();
  const check = validateLevel(level);
  if (!check.ok) console.warn(`Campaign level "${level.title}" failed validation: ${check.reason}`);
  level.par = check.par || 0;
  return level;
}

export function createCampaignLevels() {
  const levels = [];

  // I. Shattered Tower: one 45° seam, one staircase
  {
    const b = new LevelBuilder({
      id: 'camp_1', badge: 'I', title: 'Shattered Tower',
      subtitle: 'Turn the view to 45° so the floating staircase joins the path',
      startAngle: 14, quote: 'What looks broken from one side is whole from another.'
    });
    const t0 = b.addTile(0, 0, -2, 'deck', { isStart: true });
    const t1 = b.stepFrom(t0, 'pz', 'deck');
    const t2 = b.stepFrom(t1, 'pz', 'deck');
    b.addPillarBelow(t0.x, t0.y, t0.z, 3);
    b.addPillarBelow(t2.x, t2.y, t2.z, 2);

    const j0 = b.opticalJumpFrom(t2, 'pz', 45, 3, 'deck');
    const j1 = b.stepFrom(j0, 'nx', 'stair', { dir: 'nx' });
    const j2 = b.stepFrom(j1, 'nx', 'stair', { dir: 'nx' });
    const j3 = b.stepFrom(j2, 'nx', 'deck');
    const g = b.stepFrom(j3, 'nx', 'goal');
    b.addPillarBelow(j0.x, j0.y, j0.z, 2);
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // II. Sanctum Fracture: two seams in a row (45° then 135°)
  {
    const b = new LevelBuilder({
      id: 'camp_2', badge: 'II', title: 'Sanctum Fracture',
      subtitle: 'Chain two perspectives: 45° first, then 135°',
      startAngle: 12, quote: 'The sanctum folds; only precise sight crosses the rift.'
    });
    const a0 = b.addTile(2, 0, 0, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'nx', 'deck');
    const a2 = b.stepFrom(a1, 'nx', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 3);

    const b0 = b.opticalJumpFrom(a2, 'nx', 45, 3, 'stair', { dir: 'nx' });
    const b1 = b.stepFrom(b0, 'nx', 'stair', { dir: 'nx' });
    const b2 = b.stepFrom(b1, 'nx', 'deck');
    b.addPillarBelow(b2.x, b2.y, b2.z, 3);

    const c0 = b.opticalJumpFrom(b2, 'pz', 135, 3, 'deck');
    const c1 = b.stepFrom(c0, 'px', 'stair', { dir: 'px' });
    const c2 = b.stepFrom(c1, 'px', 'stair', { dir: 'px' });
    const c3 = b.stepFrom(c2, 'px', 'deck');
    const g = b.stepFrom(c3, 'px', 'goal');
    b.addPillarBelow(c0.x, c0.y, c0.z, 2);
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // III. Quantum Switch: a pad raises a sunken staircase before the 45° seam
  {
    const b = new LevelBuilder({
      id: 'camp_3', badge: 'III', title: 'Quantum Switch',
      subtitle: 'Step on the pad to raise the sunken stairs, then lock 45°',
      startAngle: 16, quote: 'Power finds the shortest way up.'
    });
    const a0 = b.addTile(2, 0, 0, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'nx', 'deck');
    const sw = b.stepFrom(a1, 'pz', 'deck');
    const a2 = b.stepFrom(a1, 'nx', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 3);
    b.addPillarBelow(sw.x, sw.y, sw.z, 2);

    const c0 = b.stepFrom(a2, 'nz', 'stair', { dir: 'nz', group: 'quantumLift' });
    const c1 = b.stepFrom(c0, 'nz', 'stair', { dir: 'nz', group: 'quantumLift' });
    const c2 = b.stepFrom(c1, 'nz', 'deck', { group: 'quantumLift' });
    b.addPillarBelow(c2.x, c2.y, c2.z, 5, 'quantumLift');
    b.registerSwitch('sw_q3', sw, 'quantumLift', [0, -3, 0], [0, 0, 0]);

    const d0 = b.opticalJumpFrom(c2, 'nz', 45, 3, 'deck');
    const d1 = b.stepFrom(d0, 'nz', 'deck');
    const g = b.stepFrom(d1, 'nx', 'goal');
    b.addPillarBelow(d0.x, d0.y, d0.z, 2);
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // IV. Drifting Decks: multi-level decks across 135° and 315°
  {
    const b = new LevelBuilder({
      id: 'camp_4', badge: 'IV', title: 'Drifting Decks',
      subtitle: 'Bridge the drifting decks across the 135° and 315° horizons',
      startAngle: 96, quote: 'Even a derelict carrier answers to the right coordinates.'
    });
    const a0 = b.addTile(0, 0, 2, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'nz', 'stair', { dir: 'nz' });
    const a2 = b.stepFrom(a1, 'nz', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 3);

    const b0 = b.opticalJumpFrom(a2, 'nx', 135, 3, 'deck');
    const b1 = b.stepFrom(b0, 'nx', 'deck');
    const b2 = b.stepFrom(b1, 'nz', 'stair', { dir: 'nz' });
    const b3 = b.stepFrom(b2, 'nz', 'deck');
    b.addPillarBelow(b1.x, b1.y, b1.z, 3);

    const c0 = b.opticalJumpFrom(b3, 'px', 315, 3, 'deck');
    const c1 = b.stepFrom(c0, 'px', 'stair', { dir: 'px' });
    const c2 = b.stepFrom(c1, 'px', 'deck');
    const g = b.stepFrom(c2, 'nz', 'goal');
    b.addPillarBelow(c0.x, c0.y, c0.z, 2);
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // V. Crystal Vault: a switch-raised bridge plus seams at 45° and 225°
  {
    const b = new LevelBuilder({
      id: 'camp_5', badge: 'V', title: 'Crystal Vault',
      subtitle: 'Wake the vault pad, then align 45° and 225°',
      startAngle: 18, quote: 'The vault hums as its bridges slide into phase.'
    });
    const a0 = b.addTile(2, 0, 2, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'nx', 'deck');
    const sw1 = b.stepFrom(a1, 'nz', 'deck');
    const a2 = b.stepFrom(a1, 'nx', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 3);

    const b0 = b.opticalJumpFrom(a2, 'nx', 45, 3, 'deck', { group: 'vibBridge' });
    const b1 = b.stepFrom(b0, 'nz', 'stair', { dir: 'nz', group: 'vibBridge' });
    const b2 = b.stepFrom(b1, 'nz', 'deck', { group: 'vibBridge' });
    const b3 = b.stepFrom(b2, 'nx', 'deck', { group: 'vibBridge' });
    b.addPillarBelow(b2.x, b2.y, b2.z, 3, 'vibBridge');
    b.registerSwitch('sw_wak', sw1, 'vibBridge', [0, -3, 0], [0, 0, 0]);

    const c0 = b.opticalJumpFrom(b3, 'nz', 225, 3, 'deck');
    const c1 = b.stepFrom(c0, 'px', 'stair', { dir: 'px' });
    const c2 = b.stepFrom(c1, 'px', 'stair', { dir: 'px' });
    const g = b.stepFrom(c2, 'px', 'goal');
    b.addPillarBelow(c0.x, c0.y, c0.z, 2);
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // VI. Emerald Spire: a spiral through 45°, 135° and 225°
  {
    const b = new LevelBuilder({
      id: 'camp_6', badge: 'VI', title: 'Emerald Spire',
      subtitle: 'Spiral upward through 45°, 135° and 225°',
      startAngle: 10, quote: 'Every spiral stair in the spire leads to the summit.'
    });
    const a0 = b.addTile(1, 0, 2, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'nz', 'stair', { dir: 'nz' });
    const a2 = b.stepFrom(a1, 'nz', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 3);

    const b0 = b.opticalJumpFrom(a2, 'nx', 45, 3, 'deck');
    const b1 = b.stepFrom(b0, 'nx', 'stair', { dir: 'nx' });
    const b2 = b.stepFrom(b1, 'nx', 'deck');
    b.addPillarBelow(b2.x, b2.y, b2.z, 3);

    const c0 = b.opticalJumpFrom(b2, 'pz', 135, 3, 'deck');
    const c1 = b.stepFrom(c0, 'pz', 'stair', { dir: 'pz' });
    const c2 = b.stepFrom(c1, 'pz', 'deck');
    b.addPillarBelow(c2.x, c2.y, c2.z, 3);

    const d0 = b.opticalJumpFrom(c2, 'nx', 225, 3, 'deck');
    const d1 = b.stepFrom(d0, 'nz', 'stair', { dir: 'nz' });
    const d2 = b.stepFrom(d1, 'nz', 'stair', { dir: 'nz' });
    const g = b.stepFrom(d2, 'nz', 'goal');
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // VII. Nexus Crossing: two pads, three seams (45°, 225°, 315°)
  {
    const b = new LevelBuilder({
      id: 'camp_7', badge: 'VII', title: 'Nexus Crossing',
      subtitle: 'Two quantum pads and three horizons: 45°, 225°, 315°',
      startAngle: 14, quote: 'Two cores in sync, and the nexus shows its seam.'
    });
    const a0 = b.addTile(0, 0, 0, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'px', 'deck');
    const sw1 = b.stepFrom(a1, 'nz', 'deck');
    const a2 = b.stepFrom(a1, 'px', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 3);

    const b0 = b.opticalJumpFrom(a2, 'pz', 45, 3, 'deck', { group: 'nexA' });
    const b1 = b.stepFrom(b0, 'pz', 'stair', { dir: 'pz', group: 'nexA' });
    const b2 = b.stepFrom(b1, 'pz', 'deck', { group: 'nexA' });
    const sw2 = b.stepFrom(b2, 'nx', 'deck', { group: 'nexA' });
    b.addPillarBelow(b2.x, b2.y, b2.z, 3, 'nexA');
    b.registerSwitch('sw_n1', sw1, 'nexA', [0, -3, 0], [0, 0, 0]);

    const c0 = b.opticalJumpFrom(b2, 'nx', 225, 3, 'deck', { group: 'nexB' });
    const c1 = b.stepFrom(c0, 'nx', 'stair', { dir: 'nx', group: 'nexB' });
    const c2 = b.stepFrom(c1, 'nx', 'deck', { group: 'nexB' });
    b.addPillarBelow(c2.x, c2.y, c2.z, 3, 'nexB');
    b.registerSwitch('sw_n2', sw2, 'nexB', [0, 3, 0], [0, 0, 0]);

    const d0 = b.opticalJumpFrom(c2, 'nz', 315, 3, 'deck');
    const d1 = b.stepFrom(d0, 'px', 'stair', { dir: 'px' });
    const d2 = b.stepFrom(d1, 'px', 'deck');
    const g = b.stepFrom(d2, 'px', 'goal');
    b.addPillarBelow(d0.x, d0.y, d0.z, 2);
    b.addPillarBelow(g.x, g.y, g.z, 4);
    levels.push(finish(b));
  }

  // VIII. Throne of Four Horizons: every angle, two pads
  {
    const b = new LevelBuilder({
      id: 'camp_8', badge: 'VIII', title: 'Throne of Four Horizons',
      subtitle: 'Master two pads and all four horizons: 45°, 135°, 225°, 315°',
      startAngle: 12, quote: 'All four horizons converge, and the throne is yours.'
    });
    const a0 = b.addTile(2, 0, 2, 'deck', { isStart: true });
    const a1 = b.stepFrom(a0, 'nx', 'deck');
    const a2 = b.stepFrom(a1, 'nx', 'deck');
    b.addPillarBelow(a0.x, a0.y, a0.z, 4);

    const b0 = b.opticalJumpFrom(a2, 'nx', 45, 3, 'stair', { dir: 'nx' });
    const b1 = b.stepFrom(b0, 'nx', 'deck');
    const sw1 = b.stepFrom(b1, 'nz', 'deck');
    b.addPillarBelow(b1.x, b1.y, b1.z, 3);

    const c0 = b.opticalJumpFrom(b1, 'pz', 135, 3, 'deck', { group: 'throneA' });
    const c1 = b.stepFrom(c0, 'pz', 'stair', { dir: 'pz', group: 'throneA' });
    const c2 = b.stepFrom(c1, 'pz', 'deck', { group: 'throneA' });
    b.addPillarBelow(c2.x, c2.y, c2.z, 3, 'throneA');
    b.registerSwitch('sw_t1', sw1, 'throneA', [0, -3, 0], [0, 0, 0]);

    const d0 = b.opticalJumpFrom(c2, 'nx', 225, 3, 'deck');
    const d1 = b.stepFrom(d0, 'nz', 'deck');
    const sw2 = b.stepFrom(d1, 'nx', 'deck');
    b.addPillarBelow(d1.x, d1.y, d1.z, 3);

    const e0 = b.opticalJumpFrom(d1, 'px', 315, 3, 'deck', { group: 'throneB' });
    const e1 = b.stepFrom(e0, 'px', 'stair', { dir: 'px', group: 'throneB' });
    const e2 = b.stepFrom(e1, 'px', 'stair', { dir: 'px', group: 'throneB' });
    const g = b.stepFrom(e2, 'px', 'goal', { group: 'throneB' });
    b.addPillarBelow(g.x, g.y, g.z, 5, 'throneB');
    b.registerSwitch('sw_t2', sw2, 'throneB', [0, -3, 0], [0, 0, 0]);
    levels.push(finish(b));
  }

  return levels;
}
