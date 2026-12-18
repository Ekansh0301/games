/**
 * Handcrafted campaign: six chapters of five chambers each.
 * Levels are assembled with a small fluent builder (craftLevel) that places
 * blocks on a 3D grid. "Optical" bridges use optPoint() to land a block on the
 * exact screen position of another block at a chosen rotation, which is the
 * core trick of the game.
 */
import { optPoint } from './geometry.js';

export const CHAPTERS = [
  { num: 1, roman: 'I',   title: 'Twisted Perspectives', desc: 'Multi-depth optical illusions' },
  { num: 2, roman: 'II',  title: 'Arcane Interlocks',      desc: 'Color-coded toggle switches & lasers' },
  { num: 3, roman: 'III', title: 'Dimensional Rifts',      desc: 'Paired cyan & magenta portals' },
  { num: 4, roman: 'IV',  title: 'Inverted Citadel',       desc: 'Gravity inversion planes' },
  { num: 5, roman: 'V',   title: 'Shattered Continuum',    desc: 'Fragile crystals & moving sleds' },
  { num: 6, roman: 'VI',  title: "The Architect's Trial",    desc: 'Grandmaster multi-mechanic gauntlets' }
];

/**
 * Fluent builder to craft intricate, clean, guaranteed-valid 3D chambers
 * with zero accidental coordinate overlaps.
 */
function craftLevel(meta, buildFn) {
  const blocks = [];
  const map = new Map();
  const keyOf = (x, y, z) => `${x},${y},${z}`;

  const put = (x, y, z, type = 'normal', extra = {}) => {
    const k = keyOf(x, y, z);
    const obj = { x, y, z, type, ...extra };
    if (map.has(k)) {
      const idx = map.get(k);
      blocks[idx] = { ...blocks[idx], ...obj };
      return blocks[idx];
    }
    map.set(k, blocks.length);
    blocks.push(obj);
    return obj;
  };

  const line = (from, dx, dy, steps, type = 'normal', extra = {}) => {
    let cur = { ...from };
    for (let i = 0; i < steps; i++) {
      cur = { x: cur.x + dx, y: cur.y + dy, z: cur.z };
      put(cur.x, cur.y, cur.z, type, extra);
    }
    return cur;
  };

  const bridgeOpt = (from, rot, du, dv, dz, type = 'normal', extra = {}) => {
    const p = optPoint(from, rot, du, dv, dz);
    put(p.x, p.y, p.z, type, extra);
    return p;
  };

  const start = put(0, 0, 0, 'normal', meta.startExtra || {});
  buildFn({ start, put, line, bridgeOpt, optPoint });

  return {
    ...meta,
    start: { x: 0, y: 0, z: 0 },
    blocks
  };
}

function buildCampaignLevels() {
  const L = [];

  // =====================================================================
  // CHAPTER I (1-5): TWISTED PERSPECTIVES
  // =====================================================================
  L.push(craftLevel({
    id: 1, chapter: 1, title: 'Threshold of Illusion', allowGravity: false, par: 6,
    hint: 'Drag horizontally or scroll to rotate 90° and unite the severed obsidian span.'
  }, ({ start, line, bridgeOpt, put }) => {
    const p1 = line(start, 1, 0, 2);
    const p2 = bridgeOpt(p1, 1, 1, 0, 2);
    const p3 = line(p2, 0, 1, 2);
    put(p3.x, p3.y, p3.z, 'exit');
  }));

  L.push(craftLevel({
    id: 2, chapter: 1, title: 'Twin Aqueducts', allowGravity: false, par: 9,
    hint: 'Two distinct 90° perspectives fold three elevations into a single ascent.'
  }, ({ start, line, bridgeOpt, put }) => {
    const p1 = line(start, 1, 0, 1);
    const p2 = bridgeOpt(p1, 1, 1, 0, 2);
    const p3 = line(p2, 0, 1, 2);
    const p4 = bridgeOpt(p3, 3, 0, 1, 2);
    const p5 = line(p4, -1, 0, 1);
    put(p5.x, p5.y, p5.z, 'exit');
  }));

  L.push(craftLevel({
    id: 3, chapter: 1, title: 'Spiral of Echoes', allowGravity: false, par: 11,
    hint: 'Ascend through 90°, 180°, and 270° viewpoints around the floating citadel.'
  }, ({ start, line, bridgeOpt, put }) => {
    const p1 = line(start, 0, 1, 1);
    const p2 = bridgeOpt(p1, 1, 0, 1, 2);
    const p3 = line(p2, 1, 0, 1);
    const p4 = bridgeOpt(p3, 2, 1, 0, 2);
    const p5 = line(p4, 0, -1, 1);
    const p6 = bridgeOpt(p5, 3, 0, -1, -2);
    const p7 = line(p6, -1, 0, 1);
    put(p7.x, p7.y, p7.z, 'exit');
  }));

  L.push(craftLevel({
    id: 4, chapter: 1, title: 'Mirage Fork', allowGravity: false, par: 12,
    hint: 'One elevated balcony is a dead end. Inspect all four 90° perspectives before committing.'
  }, ({ start, line, bridgeOpt, put }) => {
    const p1 = line(start, 1, 0, 1);
    // Decoy upper spur
    const decoy = bridgeOpt(p1, 0, 1, 0, 2);
    line(decoy, 1, 0, 2);
    // True route via 270°
    const p2 = bridgeOpt(p1, 3, 0, -1, 2);
    const p3 = line(p2, 0, 1, 2);
    const p4 = bridgeOpt(p3, 1, -1, 0, 2);
    const p5 = line(p4, 1, 0, 1);
    const p6 = bridgeOpt(p5, 2, 0, 1, -2);
    put(p6.x, p6.y, p6.z, 'exit');
  }));

  L.push(craftLevel({
    id: 5, chapter: 1, title: 'Escher Crown', allowGravity: false, par: 14,
    hint: 'Four elevation shifts across all four angles guard the Crown of the Labyrinth.'
  }, ({ start, line, bridgeOpt, put }) => {
    const a = line(start, 1, 0, 1);
    const b = bridgeOpt(a, 1, 1, 0, 2);
    const c = line(b, 0, -1, 1);
    const d = bridgeOpt(c, 2, 0, -1, 2);
    const e = line(d, -1, 0, 1);
    const f = bridgeOpt(e, 3, -1, 0, 2);
    const g = line(f, 0, 1, 1);
    const h = bridgeOpt(g, 0, 0, 1, -3);
    const fin = line(h, 1, 0, 1);
    put(fin.x, fin.y, fin.z, 'exit');
  }));

  // =====================================================================
  // CHAPTER II (6-10): ARCANE INTERLOCKS (SWITCHES, BRIDGES, LASERS)
  // =====================================================================
  L.push(craftLevel({
    id: 6, chapter: 2, title: 'Arcane Conduit', allowGravity: false, par: 10,
    hint: 'Activate the gold rune switch, then rotate 90° to cross the materialized energy span.'
  }, ({ start, line, bridgeOpt, put }) => {
    const hub = line(start, 1, 0, 1);
    const sw = line(hub, 0, 1, 1);
    put(sw.x, sw.y, sw.z, 'switch', { switchId: 'gold' });
    const br = put(hub.x + 1, hub.y, hub.z, 'bridge', { switchId: 'gold', initialActive: false });
    const upper = bridgeOpt(br, 1, 1, 0, 2);
    const fin = line(upper, 1, 0, 1);
    put(fin.x, fin.y, fin.z, 'exit');
  }));

  L.push(craftLevel({
    id: 7, chapter: 2, title: 'Crimson Ward', allowGravity: false, par: 13,
    hint: 'A crimson laser seals the exit. Bend space upward to disable it from the high balcony.'
  }, ({ start, line, bridgeOpt, put }) => {
    const a = line(start, 1, 0, 1);
    put(a.x + 1, a.y, a.z, 'hazard', { switchId: 'gold', initialActive: true });
    put(a.x + 2, a.y, a.z, 'exit');
    const hi = bridgeOpt(a, 1, 0, -1, 2);
    const hi2 = line(hi, 0, -1, 1);
    const hi3 = bridgeOpt(hi2, 2, -1, 0, 2);
    put(hi3.x, hi3.y, hi3.z, 'switch', { switchId: 'gold' });
  }));

  L.push(craftLevel({
    id: 8, chapter: 2, title: 'Twin Seals', allowGravity: false, par: 16,
    hint: 'Gold and Cyan switches unlock sequential optical bridges. Collect both from opposite wings.'
  }, ({ start, line, bridgeOpt, put }) => {
    const hub = line(start, 1, 0, 1);
    // Gold wing at rot 1
    const w1 = bridgeOpt(hub, 1, 0, 1, 2);
    put(w1.x, w1.y, w1.z, 'switch', { switchId: 'gold' });
    // Cyan wing locked behind gold bridge
    const gBr = put(hub.x, hub.y - 1, hub.z, 'bridge', { switchId: 'gold', initialActive: false });
    const w2 = bridgeOpt(gBr, 3, -1, 0, 2);
    put(w2.x, w2.y, w2.z, 'switch', { switchId: 'cyan' });
    // Exit behind cyan laser + optical jump
    const cHaz = put(hub.x + 1, hub.y, hub.z, 'hazard', { switchId: 'cyan', initialActive: true });
    const ex = bridgeOpt(cHaz, 2, 1, 0, 2);
    put(ex.x, ex.y, ex.z, 'exit');
  }));

  L.push(craftLevel({
    id: 9, chapter: 2, title: 'Counter-Toggle', allowGravity: false, par: 16,
    hint: 'Warning: the Gold switch ALSO retracts the lower bridge when toggled! Plan your sequence.'
  }, ({ start, line, bridgeOpt, put }) => {
    const a = line(start, 1, 0, 1);
    // Initially active gold bridge leading to Cyan switch
    const b1 = put(a.x, a.y + 1, a.z, 'bridge', { switchId: 'gold', initialActive: true });
    const cSw = bridgeOpt(b1, 1, 0, 1, 2);
    put(cSw.x, cSw.y, cSw.z, 'switch', { switchId: 'cyan' });
    // Gold switch on right wing
    const gSw = put(a.x + 1, a.y, a.z, 'normal');
    const gSw2 = bridgeOpt(gSw, 3, 1, 0, 2);
    put(gSw2.x, gSw2.y, gSw2.z, 'switch', { switchId: 'gold' });
    // Exit path requires BOTH gold (disarming gold hazard) and cyan (creating cyan bridge)
    const cBr = put(a.x, a.y - 1, a.z, 'bridge', { switchId: 'cyan', initialActive: false });
    const gHz = put(cBr.x, cBr.y - 1, cBr.z, 'hazard', { switchId: 'gold', initialActive: true });
    const ex = bridgeOpt(gHz, 2, 0, -1, 2);
    put(ex.x, ex.y, ex.z, 'exit');
  }));

  L.push(craftLevel({
    id: 10, chapter: 2, title: 'Vault of Three Keys', allowGravity: false, par: 20,
    hint: 'Master the Gold, Cyan, and Violet interlocks across three elevation tiers.'
  }, ({ start, line, bridgeOpt, put }) => {
    const c0 = line(start, 1, 0, 1);
    // Gold switch directly reachable via rot 1
    const g1 = bridgeOpt(c0, 1, 1, 0, 2);
    put(g1.x, g1.y, g1.z, 'switch', { switchId: 'gold' });
    // Cyan switch past gold bridge
    const brG = put(c0.x, c0.y + 1, c0.z, 'bridge', { switchId: 'gold', initialActive: false });
    const cy = bridgeOpt(brG, 2, 0, 1, 2);
    put(cy.x, cy.y, cy.z, 'switch', { switchId: 'cyan' });
    // Violet switch past cyan laser
    const hzC = put(c0.x, c0.y - 1, c0.z, 'hazard', { switchId: 'cyan', initialActive: true });
    const vi = bridgeOpt(hzC, 3, 0, -1, 2);
    put(vi.x, vi.y, vi.z, 'switch', { switchId: 'violet' });
    // Final exit past violet bridge & optical climb
    const brV = put(c0.x + 1, c0.y, c0.z, 'bridge', { switchId: 'violet', initialActive: false });
    const ex1 = bridgeOpt(brV, 1, 0, -1, 3);
    put(ex1.x, ex1.y, ex1.z, 'exit');
  }));

  // =====================================================================
  // CHAPTER III (11-15): DIMENSIONAL RIFTS (PAIRED PORTALS)
  // =====================================================================
  L.push(craftLevel({
    id: 11, chapter: 3, title: 'Time-Platform Rift', allowGravity: false, par: 9,
    hint: 'Step into the Cyan rift to warp across space, then rotate 90° to align the far spire.'
  }, ({ start, line, bridgeOpt, put }) => {
    const p1 = line(start, 1, 0, 1);
    put(p1.x + 1, p1.y, p1.z, 'portal', { portalId: 'A' });
    const dest = put(5, 4, 2, 'portal', { portalId: 'A' });
    const d2 = line(dest, 1, 0, 1);
    const d3 = bridgeOpt(d2, 1, 1, 0, 2);
    put(d3.x, d3.y, d3.z, 'exit');
  }));

  L.push(craftLevel({
    id: 12, chapter: 3, title: 'Rift Relay', allowGravity: false, par: 13,
    hint: 'Warp to the isolated monolith to hit the Gold switch, then step back through the rift!'
  }, ({ start, line, bridgeOpt, put }) => {
    const hub = line(start, 1, 0, 1);
    put(hub.x + 1, hub.y, hub.z, 'portal', { portalId: 'A' });
    const br = put(hub.x, hub.y + 1, hub.z, 'bridge', { switchId: 'gold', initialActive: false });
    const ex = bridgeOpt(br, 3, 0, 1, 2);
    put(ex.x, ex.y, ex.z, 'exit');
    // Remote island
    const iso = put(-4, 4, 2, 'portal', { portalId: 'A' });
    const iso2 = line(iso, -1, 0, 1);
    const iso3 = bridgeOpt(iso2, 1, -1, 0, 2);
    put(iso3.x, iso3.y, iso3.z, 'switch', { switchId: 'gold' });
  }));

  L.push(craftLevel({
    id: 13, chapter: 3, title: 'Chromatic Wormhole', allowGravity: false, par: 14,
    hint: 'Thread both Cyan and Magenta portals while shifting perspective between monoliths.'
  }, ({ start, line, bridgeOpt, put }) => {
    const p1 = line(start, 1, 0, 1);
    put(p1.x, p1.y + 1, p1.z, 'portal', { portalId: 'A' });
    const a2 = put(4, -3, 1, 'portal', { portalId: 'A' });
    const a3 = line(a2, 1, 0, 1);
    const b1 = bridgeOpt(a3, 2, 1, 0, 2);
    put(b1.x, b1.y, b1.z, 'portal', { portalId: 'B' });
    const b2 = put(-4, -3, 3, 'portal', { portalId: 'B' });
    const b3 = line(b2, 0, -1, 1);
    const ex = bridgeOpt(b3, 1, 0, -1, -2);
    put(ex.x, ex.y, ex.z, 'exit');
  }));

  L.push(craftLevel({
    id: 14, chapter: 3, title: 'Paradox Loop', allowGravity: false, par: 17,
    hint: 'Use the Magenta rift to reach the laser control, then chain back through the Cyan rift.'
  }, ({ start, line, bridgeOpt, put }) => {
    const h = line(start, 1, 0, 1);
    put(h.x + 1, h.y, h.z, 'portal', { portalId: 'A' });
    put(h.x, h.y - 1, h.z, 'hazard', { switchId: 'gold', initialActive: true });
    const exPre = put(h.x, h.y - 2, h.z, 'normal');
    const ex = bridgeOpt(exPre, 1, 0, -1, 2);
    put(ex.x, ex.y, ex.z, 'exit');
    // Island 1 (Portal A -> Portal B)
    const a2 = put(5, 3, 2, 'portal', { portalId: 'A' });
    const a3 = bridgeOpt(a2, 2, 1, 0, 2);
    put(a3.x, a3.y, a3.z, 'portal', { portalId: 'B' });
    // Island 2 (Portal B -> Switch)
    const b2 = put(-4, 4, 1, 'portal', { portalId: 'B' });
    const b3 = line(b2, -1, 0, 1);
    put(b3.x, b3.y, b3.z, 'switch', { switchId: 'gold' });
  }));

  L.push(craftLevel({
    id: 15, chapter: 3, title: 'Astral Prism', allowGravity: false, par: 19,
    hint: 'Two switches, two portal pairs, and optical jumps form a four-tier prism.'
  }, ({ start, line, bridgeOpt, put }) => {
    const h = line(start, 1, 0, 1);
    put(h.x, h.y + 1, h.z, 'portal', { portalId: 'A' });
    const bG = put(h.x + 1, h.y, h.z, 'bridge', { switchId: 'gold', initialActive: false });
    put(bG.x + 1, bG.y, bG.z, 'portal', { portalId: 'B' });
    // Island A -> Gold Switch
    const a2 = put(-4, 2, 2, 'portal', { portalId: 'A' });
    const a3 = bridgeOpt(a2, 1, 0, 1, 2);
    put(a3.x, a3.y, a3.z, 'switch', { switchId: 'gold' });
    // Island B -> Cyan Switch + Cyan Hazard -> Exit
    const b2 = put(4, -4, 1, 'portal', { portalId: 'B' });
    const b3 = line(b2, 1, 0, 1);
    const swC = bridgeOpt(b3, 3, 1, 0, 2);
    put(swC.x, swC.y, swC.z, 'switch', { switchId: 'cyan' });
    const hzC = put(b3.x, b3.y - 1, b3.z, 'hazard', { switchId: 'cyan', initialActive: true });
    const ex = bridgeOpt(hzC, 2, 0, -1, 2);
    put(ex.x, ex.y, ex.z, 'exit');
  }));

  // =====================================================================
  // CHAPTER IV (16-20): INVERTED CITADEL (GRAVITY INVERSION)
  // =====================================================================
  L.push(craftLevel({
    id: 16, chapter: 4, title: 'Graviton Gauntlet', allowGravity: true, par: 9,
    startExtra: { gravitySide: 'down' },
    hint: 'Stand on the dual-rune tile, then Drag Vertically (⇅) or Right-Click to invert gravity!'
  }, ({ start, line, bridgeOpt, put }) => {
    const a = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    const up1 = put(2, 0, 0, 'normal', { gravitySide: 'up' });
    const up2 = bridgeOpt(up1, 1, 1, 0, 2, 'normal', { gravitySide: 'up' });
    const up3 = line(up2, 0, 1, 1, 'normal', { gravitySide: 'up' });
    put(up3.x, up3.y, up3.z, 'exit', { gravitySide: 'both' });
  }));

  L.push(craftLevel({
    id: 17, chapter: 4, title: 'Zero-G Causeway', allowGravity: true, par: 13,
    startExtra: { gravitySide: 'down' },
    hint: 'Invert gravity to cross the amethyst ceiling span, then restore normal gravity to land.'
  }, ({ start, bridgeOpt, put }) => {
    const a = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    const u1 = put(1, 1, 0, 'normal', { gravitySide: 'up' });
    const u2 = bridgeOpt(u1, 1, 0, 1, 2, 'normal', { gravitySide: 'up' });
    const u3 = put(u2.x + 1, u2.y, u2.z, 'normal', { gravitySide: 'both' });
    const d1 = put(u3.x + 1, u3.y, u3.z, 'normal', { gravitySide: 'down' });
    const d2 = bridgeOpt(d1, 3, 1, 0, -2, 'normal', { gravitySide: 'down' });
    put(d2.x, d2.y, d2.z, 'exit', { gravitySide: 'down' });
  }));

  L.push(craftLevel({
    id: 18, chapter: 4, title: 'Zenith & Nadir', allowGravity: true, par: 15,
    startExtra: { gravitySide: 'down' },
    hint: 'Flip onto the inverted plane to reach the Gold switch, then return upright to cross the bridge.'
  }, ({ start, bridgeOpt, put }) => {
    const hub = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    // Inverted wing with Gold Switch
    const u1 = put(1, 1, 0, 'normal', { gravitySide: 'up' });
    const u2 = bridgeOpt(u1, 2, 0, 1, 2, 'normal', { gravitySide: 'up' });
    put(u2.x, u2.y, u2.z, 'switch', { switchId: 'gold', gravitySide: 'up' });
    // Normal wing with Gold Bridge -> Optical Climb -> Exit
    const bG = put(2, 0, 0, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'down' });
    const n2 = bridgeOpt(bG, 1, 1, 0, 2, 'normal', { gravitySide: 'down' });
    put(n2.x, n2.y, n2.z, 'exit', { gravitySide: 'both' });
  }));

  L.push(craftLevel({
    id: 19, chapter: 4, title: 'Magnetic Singularity', allowGravity: true, par: 18,
    startExtra: { gravitySide: 'down' },
    hint: 'Warp inverted through the Cyan rift, disarm the lower laser, and double-flip to the exit.'
  }, ({ start, bridgeOpt, put }) => {
    const hub = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    const u1 = put(1, -1, 0, 'portal', { portalId: 'A', gravitySide: 'up' });
    // Inverted destination island
    const u2 = put(5, 3, 2, 'portal', { portalId: 'A', gravitySide: 'up' });
    const u3 = bridgeOpt(u2, 1, 1, 0, 2, 'normal', { gravitySide: 'up' });
    put(u3.x, u3.y, u3.z, 'switch', { switchId: 'gold', gravitySide: 'up' });
    // Lower wing unlocked by switch
    const hG = put(2, 0, 0, 'hazard', { switchId: 'gold', initialActive: true, gravitySide: 'down' });
    const d2 = put(3, 0, 0, 'normal', { gravitySide: 'both' });
    const u4 = bridgeOpt(d2, 3, 1, 0, 2, 'normal', { gravitySide: 'up' });
    put(u4.x, u4.y, u4.z, 'exit', { gravitySide: 'up' });
  }));

  L.push(craftLevel({
    id: 20, chapter: 4, title: 'Antipode Spire', allowGravity: true, par: 20,
    startExtra: { gravitySide: 'down' },
    hint: 'Alternate upright and inverted optical perspectives across four vertical tiers.'
  }, ({ start, bridgeOpt, put }) => {
    const a = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    const u1 = bridgeOpt(a, 1, 1, 0, 2, 'normal', { gravitySide: 'up' });
    const u2 = put(u1.x + 1, u1.y, u1.z, 'normal', { gravitySide: 'both' });
    // Gold switch on down plane
    const sw = put(u2.x + 1, u2.y, u2.z, 'switch', { switchId: 'gold', gravitySide: 'down' });
    // Optical down bridge
    const d1 = bridgeOpt(u2, 2, 0, 1, 2, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'down' });
    const d2 = put(d1.x, d1.y, d1.z, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'both' });
    const u3 = bridgeOpt(d2, 3, -1, 0, 2, 'normal', { gravitySide: 'up' });
    put(u3.x, u3.y, u3.z, 'exit', { gravitySide: 'both' });
  }));

  // =====================================================================
  // CHAPTER V (21-25): SHATTERED CONTINUUM (FRAGILE + MOVING PLATFORMS)
  // =====================================================================
  L.push(craftLevel({
    id: 21, chapter: 5, title: 'Shattered Causeway', allowGravity: false, par: 11,
    hint: 'Crystal tiles shatter permanently when you leave them. Never sever your own retreat!'
  }, ({ start, line, bridgeOpt, put }) => {
    const a = put(1, 0, 0, 'fragile');
    const b = put(2, 0, 0, 'normal');
    const c = bridgeOpt(b, 1, 1, 0, 2, 'fragile');
    const d = put(c.x, c.y + 1, c.z, 'fragile');
    const e = put(d.x, d.y + 1, d.z, 'normal');
    const f = bridgeOpt(e, 3, 0, 1, 2, 'fragile');
    put(f.x + 1, f.y, f.z, 'exit');
  }));

  L.push(craftLevel({
    id: 22, chapter: 5, title: 'Kinetic Sled', allowGravity: false, par: 12,
    hint: 'The blue rune sled shifts every single move OR rotation. Time your boarding precisely!'
  }, ({ start, bridgeOpt, put }) => {
    const a = put(1, 0, 0, 'normal');
    // Oscillates between (2,0,0) and (3,0,0)
    put(2, 0, 0, 'moving', { moveDelta: [1, 0, 0] });
    const far = put(4, 0, 0, 'normal');
    const up = bridgeOpt(far, 1, 1, 0, 2, 'normal');
    put(up.x + 1, up.y, up.z, 'moving', { moveDelta: [1, 0, 0] });
    put(up.x + 3, up.y, up.z, 'exit');
  }));

  L.push(craftLevel({
    id: 23, chapter: 5, title: 'No Return', allowGravity: false, par: 15,
    hint: 'Trigger the Gold switch via the solid spur BEFORE crossing the fragile crystal span!'
  }, ({ start, bridgeOpt, put }) => {
    const h = put(1, 0, 0, 'normal');
    // Solid optical route to Gold switch
    const s1 = bridgeOpt(h, 3, 0, -1, 2, 'normal');
    put(s1.x, s1.y, s1.z, 'switch', { switchId: 'gold' });
    // Fragile one-way corridor to bridge & exit
    const f1 = put(2, 0, 0, 'fragile');
    const f2 = put(3, 0, 0, 'fragile');
    const br = put(4, 0, 0, 'bridge', { switchId: 'gold', initialActive: false });
    const f3 = bridgeOpt(br, 1, 1, 0, 2, 'fragile');
    put(f3.x, f3.y, f3.z, 'exit');
  }));

  L.push(craftLevel({
    id: 24, chapter: 5, title: 'Pendulum Rift', allowGravity: false, par: 17,
    hint: 'Sync the moving sled with a 90° optical alignment to leap straight into the Cyan portal.'
  }, ({ start, bridgeOpt, put }) => {
    const a = put(1, 0, 0, 'normal');
    // Sled oscillates (2,0,0) <-> (3,0,0)
    put(2, 0, 0, 'moving', { moveDelta: [1, 0, 0] });
    const dock = put(4, 0, 0, 'fragile');
    const pA = bridgeOpt(dock, 1, 1, 0, 2, 'portal', { portalId: 'A' });
    // Remote island with sled to exit
    const dA = put(-4, 4, 1, 'portal', { portalId: 'A' });
    put(dA.x - 1, dA.y, dA.z, 'moving', { moveDelta: [-1, 0, 0] });
    const far = put(dA.x - 3, dA.y, dA.z, 'normal');
    const ex = bridgeOpt(far, 2, -1, 0, 2, 'exit');
  }));

  L.push(craftLevel({
    id: 25, chapter: 5, title: 'Glass Clockwork', allowGravity: false, par: 20,
    hint: 'Crumbling crystal paths, a moving sled, and a laser ward demand surgical precision.'
  }, ({ start, bridgeOpt, put }) => {
    const hub = put(1, 0, 0, 'normal');
    // Moving sled to switch wing
    put(1, 1, 0, 'moving', { moveDelta: [0, 1, 0] });
    const swPre = put(1, 3, 0, 'normal');
    const sw = bridgeOpt(swPre, 2, 0, 1, 2, 'switch', { switchId: 'gold' });
    // Fragile bridge past disarmed laser
    const hz = put(2, 0, 0, 'hazard', { switchId: 'gold', initialActive: true });
    const f1 = put(3, 0, 0, 'fragile');
    const f2 = bridgeOpt(f1, 1, 1, 0, 2, 'fragile');
    put(f2.x + 1, f2.y, f2.z, 'moving', { moveDelta: [1, 0, 0] });
    put(f2.x + 3, f2.y, f2.z, 'exit');
  }));

  // =====================================================================
  // CHAPTER VI (26-30): THE ARCHITECT'S TRIAL (GRANDMASTER)
  // =====================================================================
  L.push(craftLevel({
    id: 26, chapter: 6, title: 'Shattered Gravity', allowGravity: true, par: 18,
    startExtra: { gravitySide: 'down' },
    hint: 'Cross fragile floor crystals to a dual-rune anchor, invert gravity, and walk the crystal ceiling.'
  }, ({ start, bridgeOpt, put }) => {
    const f1 = put(1, 0, 0, 'fragile', { gravitySide: 'down' });
    const anc = put(2, 0, 0, 'normal', { gravitySide: 'both' });
    const u1 = put(2, 1, 0, 'fragile', { gravitySide: 'up' });
    const u2 = bridgeOpt(u1, 1, 0, 1, 2, 'normal', { gravitySide: 'up' });
    const sw = put(u2.x + 1, u2.y, u2.z, 'switch', { switchId: 'gold', gravitySide: 'both' });
    const br = put(sw.x, sw.y - 1, sw.z, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'down' });
    const f2 = bridgeOpt(br, 3, 0, -1, 2, 'fragile', { gravitySide: 'down' });
    put(f2.x, f2.y, f2.z, 'exit', { gravitySide: 'both' });
  }));

  L.push(craftLevel({
    id: 27, chapter: 6, title: 'Dual Rift Paradox', allowGravity: true, par: 20,
    startExtra: { gravitySide: 'down' },
    hint: 'Combine inverted portals, a moving sled, and dual optical rotations.'
  }, ({ start, bridgeOpt, put }) => {
    const anc = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    const uA = put(1, 1, 0, 'portal', { portalId: 'A', gravitySide: 'up' });
    // Inverted island with Gold switch
    const iA = put(5, 3, 2, 'portal', { portalId: 'A', gravitySide: 'up' });
    const iA2 = bridgeOpt(iA, 1, 1, 0, 2, 'fragile', { gravitySide: 'up' });
    const iSw = put(iA2.x + 1, iA2.y, iA2.z, 'switch', { switchId: 'gold', gravitySide: 'both' });
    // Portal B back to lower vault
    put(iSw.x + 1, iSw.y, iSw.z, 'portal', { portalId: 'B', gravitySide: 'down' });
    const b2 = put(-4, -3, 0, 'portal', { portalId: 'B', gravitySide: 'down' });
    const br = put(b2.x - 1, b2.y, b2.z, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'down' });
    put(br.x - 1, br.y, br.z, 'moving', { moveDelta: [-1, 0, 0], gravitySide: 'down' });
    put(br.x - 3, br.y, br.z, 'exit', { gravitySide: 'both' });
  }));

  L.push(craftLevel({
    id: 28, chapter: 6, title: 'Tesseract Vault', allowGravity: true, par: 22,
    startExtra: { gravitySide: 'down' },
    hint: 'Two switches on opposing gravity planes unlock the twin wards before the Sanctum.'
  }, ({ start, bridgeOpt, put }) => {
    const hub = put(1, 0, 0, 'normal', { gravitySide: 'both' });
    // Upper inverted wing -> Gold switch
    const u1 = bridgeOpt(hub, 1, 0, 1, 2, 'normal', { gravitySide: 'up' });
    put(u1.x, u1.y + 1, u1.z, 'switch', { switchId: 'gold', gravitySide: 'up' });
    // Lower wing -> Gold bridge -> Cyan switch
    const bG = put(1, -1, 0, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'down' });
    const d2 = bridgeOpt(bG, 3, 0, -1, 2, 'normal', { gravitySide: 'down' });
    put(d2.x, d2.y, d2.z, 'switch', { switchId: 'cyan', gravitySide: 'down' });
    // Exit wing -> Cyan laser -> Fragile -> Moving sled -> Exit
    const hz = put(2, 0, 0, 'hazard', { switchId: 'cyan', initialActive: true, gravitySide: 'down' });
    const f1 = put(3, 0, 0, 'fragile', { gravitySide: 'down' });
    put(4, 0, 0, 'moving', { moveDelta: [1, 0, 0], gravitySide: 'down' });
    const dock = put(6, 0, 0, 'normal', { gravitySide: 'both' });
    const ex = bridgeOpt(dock, 1, 1, 0, 2, 'exit', { gravitySide: 'up' });
  }));

  L.push(craftLevel({
    id: 29, chapter: 6, title: 'Crucible of Rifts', allowGravity: true, par: 24,
    startExtra: { gravitySide: 'down' },
    hint: 'A relentless sequence: fragile leap, portal relay, inverted switch, and kinetic timing.'
  }, ({ start, bridgeOpt, put }) => {
    const f0 = put(1, 0, 0, 'fragile', { gravitySide: 'down' });
    const hub = put(2, 0, 0, 'normal', { gravitySide: 'both' });
    // Portal A on down side
    put(2, 1, 0, 'portal', { portalId: 'A', gravitySide: 'down' });
    const pA = put(-4, 4, 2, 'portal', { portalId: 'A', gravitySide: 'both' });
    const u1 = bridgeOpt(pA, 1, -1, 0, 2, 'normal', { gravitySide: 'up' });
    put(u1.x, u1.y, u1.z, 'switch', { switchId: 'gold', gravitySide: 'up' });
    // Back at hub: Gold bridge on inverted side leads to Cyan switch
    const bG = put(2, -1, 0, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'up' });
    const swC = put(2, -2, 0, 'switch', { switchId: 'cyan', gravitySide: 'both' });
    // From swC down side: Cyan hazard -> Moving sled -> Optical exit
    const hz = put(3, -2, 0, 'hazard', { switchId: 'cyan', initialActive: true, gravitySide: 'down' });
    put(4, -2, 0, 'moving', { moveDelta: [1, 0, 0], gravitySide: 'down' });
    const dEnd = put(6, -2, 0, 'fragile', { gravitySide: 'down' });
    const ex = bridgeOpt(dEnd, 3, 1, 0, 2, 'exit', { gravitySide: 'both' });
  }));

  L.push(craftLevel({
    id: 30, chapter: 6, title: 'Throne of the Architect', allowGravity: true, par: 26,
    startExtra: { gravitySide: 'down' },
    hint: 'All laws of space bow to the Architect. Conquer every mechanic to claim the Throne!'
  }, ({ start, bridgeOpt, put }) => {
    const f1 = put(1, 0, 0, 'fragile', { gravitySide: 'down' });
    const hub = put(2, 0, 0, 'normal', { gravitySide: 'both' });
    // Stage 1: Optical climb upright to Gold switch
    const s1 = bridgeOpt(hub, 1, 1, 0, 2, 'normal', { gravitySide: 'down' });
    put(s1.x + 1, s1.y, s1.z, 'switch', { switchId: 'gold', gravitySide: 'down' });
    // Stage 2: Invert on hub -> cross Gold bridge on ceiling -> Portal A
    const brG = put(2, -1, 0, 'bridge', { switchId: 'gold', initialActive: false, gravitySide: 'up' });
    put(2, -2, 0, 'portal', { portalId: 'A', gravitySide: 'up' });
    // Stage 3: Isolated Spire -> Fragile ceiling -> Cyan switch -> Dual anchor -> Portal B
    const iA = put(6, 4, 2, 'portal', { portalId: 'A', gravitySide: 'up' });
    const iF = put(7, 4, 2, 'fragile', { gravitySide: 'up' });
    const iSw = put(8, 4, 2, 'switch', { switchId: 'cyan', gravitySide: 'both' });
    const iOpt = bridgeOpt(iSw, 2, 1, 0, 2, 'portal', { portalId: 'B', gravitySide: 'down' });
    // Stage 4: Final Sanctum Approach -> Cyan Laser -> Kinetic Sled -> Optical Throne
    const b2 = put(-5, -3, 1, 'portal', { portalId: 'B', gravitySide: 'down' });
    const hz = put(b2.x - 1, b2.y, b2.z, 'hazard', { switchId: 'cyan', initialActive: true, gravitySide: 'down' });
    put(hz.x - 1, hz.y, hz.z, 'moving', { moveDelta: [-1, 0, 0], gravitySide: 'down' });
    const pre = put(hz.x - 3, hz.y, hz.z, 'fragile', { gravitySide: 'down' });
    const ex = bridgeOpt(pre, 3, -1, 0, 2, 'exit', { gravitySide: 'both' });
  }));

  return L;
}

export const CAMPAIGN_LEVELS = buildCampaignLevels();
