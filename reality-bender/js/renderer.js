/**
 * Canvas renderer: isometric chamber, the Architect, effects and diegetic overlays.
 * Reads game and animation state; never changes game rules. Per-frame work
 * avoids allocation (pooled projection points, reused sort buffer and hit records).
 */
import { game, getNeighborSet } from './game.js';
import { anim } from './animation.js';
import { viewport, getCamera, project, worldToScreen, resizeViewport } from './camera.js';
import { settings } from './storage.js';

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';

let canvas = null;
let ctx = null;

const glow = (blur) => (settings.quality === 'high' ? blur : 0);

// Pooled projection points for the hot tile-drawing path
const P_t0 = { sx: 0, sy: 0 }, P_t1 = { sx: 0, sy: 0 }, P_t2 = { sx: 0, sy: 0 }, P_t3 = { sx: 0, sy: 0 };
const P_q0 = { sx: 0, sy: 0 }, P_q1 = { sx: 0, sy: 0 }, P_q2 = { sx: 0, sy: 0 }, P_q3 = { sx: 0, sy: 0 };
const P_mid = { sx: 0, sy: 0 };
const TOP_POLY = [P_t0, P_t1, P_t2, P_t3];
const BOTTOM_POLY = [P_q0, P_q1, P_q2, P_q3];

// Hit-test records for the tiles drawn this frame
const hitPool = [];
let hitCount = 0;

const playerScreen = { sx: 0, sy: 0, radius: 34 };

const bgMotes = Array.from({ length: 84 }, () => ({
  x: Math.random(),
  y: Math.random(),
  r: 0.9 + Math.random() * 2.3,
  vy: -0.008 - Math.random() * 0.015,
  phase: Math.random() * Math.PI * 2,
  color: Math.random() > 0.4 ? '#00f59b' : (Math.random() > 0.5 ? '#9b5de5' : '#00e5ff')
}));

const SWITCH_COLORS = {
  cyan: { top: '#00d8f5', left: '#008ca6', right: '#005b6e', glow: '#66f3ff' },
  violet: { top: '#b066ff', left: '#6d2ec4', right: '#481a8a', glow: '#e0b3ff' },
  gold: { top: '#f7b731', left: '#b87714', right: '#7d4e08', glow: '#ffe57f' }
};

function getSwitchColor(switchId) {
  return SWITCH_COLORS[switchId] || SWITCH_COLORS.gold;
}

const tileFlags = { isHovered: false, isDirectNeighbor: false, isHintTarget: false };
const sortBuffer = [];
const byDepth = (a, b) => a.sortDepth - b.sortDepth;

let lastLevel = null;
let prevPlayerX = 0;
let prevPlayerY = 0;

export function initRenderer(canvasElement) {
  canvas = canvasElement;
  ctx = canvas.getContext('2d');
  resizeViewport(canvas, ctx);
}

export function resizeRenderer() {
  if (canvas) resizeViewport(canvas, ctx);
}

export function getPlayerScreenPosition() {
  return playerScreen;
}

// ---------------------------------------------------------------------------
// Hit testing
// ---------------------------------------------------------------------------

function pointInQuad(px, py, pts) {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const xi = pts[i * 2], yi = pts[i * 2 + 1];
    const xj = pts[j * 2], yj = pts[j * 2 + 1];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-7) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Index of the tile under a client point, or null. `slop` (CSS px) lets fingers
 * hit the nearest tile centre when they land just outside a tile.
 */
export function hitTestTile(clientX, clientY, slop = 0) {
  const rect = canvas.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  for (let i = hitCount - 1; i >= 0; i--) {
    if (pointInQuad(px, py, hitPool[i].pts)) return hitPool[i].blockIdx;
  }
  if (slop > 0) {
    let best = null;
    let bestDist = slop;
    for (let i = hitCount - 1; i >= 0; i--) {
      const d = Math.hypot(px - hitPool[i].cx, py - hitPool[i].cy);
      if (d < bestDist) {
        bestDist = d;
        best = hitPool[i].blockIdx;
      }
    }
    return best;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Tiles, the Architect and overlays
// ---------------------------------------------------------------------------

function drawIsoBlock(b, cam, angleRad, flags) {
  const tileSize = cam.tileSize;
  if (b.collapsed) return;

  // Inactive bridge wireframe silhouette
  if (b.type === 'bridge' && !b.active) {
    const swCol = getSwitchColor(b.switchId);
    const pts = [
      worldToScreen(b.x - 0.45, b.y - 0.45, b.z, cam, angleRad),
      worldToScreen(b.x + 0.45, b.y - 0.45, b.z, cam, angleRad),
      worldToScreen(b.x + 0.45, b.y + 0.45, b.z, cam, angleRad),
      worldToScreen(b.x - 0.45, b.y + 0.45, b.z, cam, angleRad)
    ];
    ctx.save();
    ctx.strokeStyle = swCol.glow;
    ctx.globalAlpha = 0.34;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].sx, pts[i].sy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Moving sled rail ghost line
  if (b.type === 'moving' && b.moveDelta) {
    const pA = worldToScreen(b.baseX, b.baseY, b.baseZ - 0.1, cam, angleRad);
    const pB = worldToScreen(
      b.baseX + b.moveDelta[0],
      b.baseY + b.moveDelta[1],
      b.baseZ + b.moveDelta[2] - 0.1,
      cam, angleRad
    );
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.36)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pA.sx, pA.sy);
    ctx.lineTo(pB.sx, pB.sy);
    ctx.stroke();
    ctx.restore();
  }

  const half = 0.496;
  const depth = 0.56;
  const topZ = b.z;
  const botZ = b.z - depth;

  const t0 = project(P_t0, b.x - half, b.y - half, topZ, cam, angleRad);
  const t1 = project(P_t1, b.x + half, b.y - half, topZ, cam, angleRad);
  const t2 = project(P_t2, b.x + half, b.y + half, topZ, cam, angleRad);
  const t3 = project(P_t3, b.x - half, b.y + half, topZ, cam, angleRad);

  const q0 = project(P_q0, b.x - half, b.y - half, botZ, cam, angleRad);
  const q1 = project(P_q1, b.x + half, b.y - half, botZ, cam, angleRad);
  const q2 = project(P_q2, b.x + half, b.y + half, botZ, cam, angleRad);
  const q3 = project(P_q3, b.x - half, b.y + half, botZ, cam, angleRad);

  // Obsidian palette
  let topFill = '#1f2b54';
  let leftFill = '#121936';
  let rightFill = '#0a0f24';
  let edgeColor = 'rgba(92, 165, 255, 0.34)';

  if (b.type === 'exit') {
    topFill = '#f9c74f';
    leftFill = '#b87f14';
    rightFill = '#784e05';
    edgeColor = '#fff3b0';
  } else if (b.type === 'switch') {
    const c = getSwitchColor(b.switchId);
    topFill = c.top; leftFill = c.left; rightFill = c.right; edgeColor = c.glow;
  } else if (b.type === 'bridge') {
    const c = getSwitchColor(b.switchId);
    topFill = c.top; leftFill = c.left; rightFill = c.right; edgeColor = c.glow;
  } else if (b.type === 'portal') {
    const isA = b.portalId === 'A';
    topFill = isA ? '#116d8c' : '#85186c';
    leftFill = isA ? '#094359' : '#540c45';
    rightFill = isA ? '#052736' : '#33052a';
    edgeColor = isA ? '#00e5ff' : '#ff2e93';
  } else if (b.type === 'fragile') {
    topFill = '#4b457d';
    leftFill = '#2d2852';
    rightFill = '#1c1838';
    edgeColor = 'rgba(208, 180, 255, 0.65)';
  } else if (b.type === 'moving') {
    topFill = '#1d6ec2';
    leftFill = '#11447d';
    rightFill = '#0a294d';
    edgeColor = '#00e5ff';
  } else if (b.gravitySide === 'up') {
    topFill = '#4e2282';
    leftFill = '#2e1054';
    rightFill = '#1b0836';
    edgeColor = 'rgba(208, 148, 255, 0.6)';
  } else if (b.gravitySide === 'both' && game.level.allowGravity) {
    topFill = '#263868';
    leftFill = '#162142';
    rightFill = '#0d142b';
    edgeColor = 'rgba(0, 245, 155, 0.55)';
  }

  const topPoly = TOP_POLY;
  const botPoly = BOTTOM_POLY;
  const centerX = (t0.sx + t2.sx) * 0.5;

  // Visible front-facing sides via 2D cross product
  for (let i = 0; i < 4; i++) {
    const nxt = (i + 1) % 4;
    const p1 = topPoly[i], p2 = topPoly[nxt], r2 = botPoly[nxt], r1 = botPoly[i];
    const cross = (p2.sx - p1.sx) * (r1.sy - p1.sy) - (p2.sy - p1.sy) * (r1.sx - p1.sx);
    if (cross < 0) {
      const avgX = (p1.sx + p2.sx) * 0.5;
      ctx.beginPath();
      ctx.moveTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(r2.sx, r2.sy);
      ctx.lineTo(r1.sx, r1.sy);
      ctx.closePath();
      ctx.fillStyle = avgX < centerX ? leftFill : rightFill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(4, 7, 18, 0.72)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Top surface with subtle specular bevel gradient
  let topPaint = topFill;
  if (b.type === 'normal' && settings.quality === 'high') {
    const grad = ctx.createLinearGradient(t0.sx, t0.sy, t2.sx, t2.sy);
    grad.addColorStop(0, topFill);
    grad.addColorStop(1, leftFill);
    topPaint = grad;
  }

  ctx.beginPath();
  ctx.moveTo(t0.sx, t0.sy);
  ctx.lineTo(t1.sx, t1.sy);
  ctx.lineTo(t2.sx, t2.sy);
  ctx.lineTo(t3.sx, t3.sy);
  ctx.closePath();
  ctx.fillStyle = topPaint;
  ctx.fill();
  ctx.strokeStyle = edgeColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const mid = project(P_mid, b.x, b.y, topZ, cam, angleRad);

  // Surface Inlays & Mechanics Details
  if (game.level.allowGravity && b.gravitySide === 'both') {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 245, 155, 0.65)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(mid.sx, mid.sy - tileSize * 0.16);
    ctx.lineTo(mid.sx + tileSize * 0.24, mid.sy);
    ctx.lineTo(mid.sx, mid.sy + tileSize * 0.16);
    ctx.lineTo(mid.sx - tileSize * 0.24, mid.sy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  } else if (b.gravitySide === 'up') {
    ctx.save();
    ctx.strokeStyle = '#e5b8ff';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(mid.sx - 6, mid.sy + 3);
    ctx.lineTo(mid.sx, mid.sy - 4);
    ctx.lineTo(mid.sx + 6, mid.sy + 3);
    ctx.stroke();
    ctx.restore();
  }

  if (b.type === 'exit') {
    const pulse = 0.5 + 0.5 * Math.sin(anim.time * 4.5);
    ctx.save();
    const beam = ctx.createLinearGradient(mid.sx, mid.sy, mid.sx, mid.sy - tileSize * 1.65);
    beam.addColorStop(0, 'rgba(255, 216, 77, 0.45)');
    beam.addColorStop(0.55, 'rgba(0, 245, 155, 0.16)');
    beam.addColorStop(1, 'rgba(255, 216, 77, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(mid.sx - tileSize * 0.2, mid.sy - tileSize * 1.65, tileSize * 0.4, tileSize * 1.65);

    ctx.strokeStyle = `rgba(255, 232, 128, ${0.55 + pulse * 0.45})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(mid.sx, mid.sy, tileSize * 0.26, tileSize * 0.14, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Floating golden Sanctum Diamond Crown
    const cy = mid.sy - tileSize * 0.72 + Math.sin(anim.time * 3.2) * 4;
    ctx.fillStyle = '#ffe57f';
    ctx.shadowColor = '#ffd84d';
    ctx.shadowBlur = glow(12);
    ctx.beginPath();
    ctx.moveTo(mid.sx, cy - 9);
    ctx.lineTo(mid.sx + 7, cy);
    ctx.lineTo(mid.sx, cy + 9);
    ctx.lineTo(mid.sx - 7, cy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (b.type === 'switch') {
    const c = getSwitchColor(b.switchId);
    const pulse = 0.5 + 0.5 * Math.sin(anim.time * 5);
    ctx.save();
    ctx.fillStyle = c.glow;
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = glow(8 + pulse * 6);
    ctx.beginPath();
    ctx.ellipse(mid.sx, mid.sy - 2, tileSize * 0.2, tileSize * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (b.type === 'portal') {
    const isA = b.portalId === 'A';
    const c1 = isA ? '#00e5ff' : '#ff2e93';
    const c2 = isA ? '#00f59b' : '#d094ff';
    const spin = anim.time * 3.8 * (isA ? 1 : -1);
    ctx.save();
    ctx.strokeStyle = c1;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(mid.sx, mid.sy, tileSize * 0.27, tileSize * 0.15, 0, spin, spin + Math.PI * 1.45);
    ctx.stroke();
    ctx.strokeStyle = c2;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(mid.sx, mid.sy, tileSize * 0.16, tileSize * 0.09, 0, -spin * 1.3, -spin * 1.3 + Math.PI * 1.4);
    ctx.stroke();
    ctx.restore();
  } else if (b.type === 'fragile') {
    ctx.save();
    ctx.strokeStyle = 'rgba(235, 220, 255, 0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(mid.sx - 9, mid.sy - 4);
    ctx.lineTo(mid.sx - 1, mid.sy + 1);
    ctx.lineTo(mid.sx + 9, mid.sy - 4);
    ctx.moveTo(mid.sx - 1, mid.sy + 1);
    ctx.lineTo(mid.sx - 4, mid.sy + 7);
    ctx.moveTo(mid.sx + 2, mid.sy);
    ctx.lineTo(mid.sx + 6, mid.sy + 6);
    ctx.stroke();
    ctx.restore();
  } else if (b.type === 'hazard') {
    const c = getSwitchColor(b.switchId);
    if (b.active) {
      const pulse = 0.5 + 0.5 * Math.sin(anim.time * 9);
      ctx.save();
      ctx.fillStyle = `rgba(255, 42, 95, ${0.38 + pulse * 0.25})`;
      ctx.strokeStyle = '#ff2a5f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mid.sx, mid.sy - 4, tileSize * 0.25, tileSize * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Vertical laser barrier beams
      ctx.strokeStyle = c.glow;
      ctx.shadowColor = '#ff2a5f';
      ctx.shadowBlur = glow(10);
      ctx.beginPath();
      ctx.moveTo(mid.sx - tileSize * 0.14, mid.sy - 4);
      ctx.lineTo(mid.sx - tileSize * 0.14, mid.sy - tileSize * 0.65);
      ctx.moveTo(mid.sx + tileSize * 0.14, mid.sy - 4);
      ctx.lineTo(mid.sx + tileSize * 0.14, mid.sy - tileSize * 0.65);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(0, 245, 155, 0.28)';
      ctx.beginPath();
      ctx.ellipse(mid.sx, mid.sy, tileSize * 0.14, tileSize * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Hover / Reachable Highlighting (Direct Mouse Affordance)
  if (flags.isHovered) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 245, 155, 0.34)';
    ctx.beginPath();
    ctx.moveTo(t0.sx, t0.sy);
    ctx.lineTo(t1.sx, t1.sy);
    ctx.lineTo(t2.sx, t2.sy);
    ctx.lineTo(t3.sx, t3.sy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#00f59b';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  } else if (flags.isDirectNeighbor) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 245, 155, 0.13)';
    ctx.beginPath();
    ctx.moveTo(t0.sx, t0.sy);
    ctx.lineTo(t1.sx, t1.sy);
    ctx.lineTo(t2.sx, t2.sy);
    ctx.lineTo(t3.sx, t3.sy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 245, 155, 0.72)';
    ctx.beginPath();
    ctx.arc(mid.sx, mid.sy, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Arcane Hint Golden Target
  if (flags.isHintTarget) {
    const p = 0.5 + 0.5 * Math.sin(anim.time * 7.5);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 216, 77, ${0.65 + p * 0.35})`;
    ctx.lineWidth = 3.2;
    ctx.shadowColor = '#ffd84d';
    ctx.shadowBlur = glow(12);
    ctx.beginPath();
    ctx.moveTo(t0.sx, t0.sy);
    ctx.lineTo(t1.sx, t1.sy);
    ctx.lineTo(t2.sx, t2.sy);
    ctx.lineTo(t3.sx, t3.sy);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  const rec = hitPool[hitCount] || (hitPool[hitCount] = { blockIdx: 0, pts: new Float64Array(8), cx: 0, cy: 0 });
  rec.blockIdx = b.idx;
  rec.pts[0] = t0.sx; rec.pts[1] = t0.sy;
  rec.pts[2] = t1.sx; rec.pts[3] = t1.sy;
  rec.pts[4] = t2.sx; rec.pts[5] = t2.sy;
  rec.pts[6] = t3.sx; rec.pts[7] = t3.sy;
  rec.cx = mid.sx;
  rec.cy = mid.sy;
  hitCount++;
}
/**
 * Renders the Architect, the game's masked sorcerer
 * with rotating rune circle, velocity-physics cloak, gunmetal armor,
 * sculpted steel mask, glowing emerald eyes, orbiting mystic rings, and state animations.
 */
function drawArchitect(cam, angleRad) {
  const tileSize = cam.tileSize;
  const pos = worldToScreen(anim.playerX, anim.playerY, anim.playerZ, cam, angleRad);
  const isInv = anim.gravityAnim > 0.5;
  const flipScaleY = isInv ? -1 : 1;
  const hover = Math.sin(anim.time * 4) * 2.2 + anim.victoryFlourish * 14;
  const stride = anim.walkTo ? Math.sin(anim.stridePhase * Math.PI * 2) : 0;
  const castLift = anim.castTimer > 0 ? Math.sin(anim.castTimer * Math.PI) : 0;

  // Cape billow physics driven by movement velocity & room spin
  const billow = Math.max(-14, Math.min(14, -anim.velX * 0.065 + anim.angularVel * 4.5 + Math.sin(anim.time * 5.2) * 2.4));

  playerScreen.sx = pos.sx;
  playerScreen.sy = pos.sy - tileSize * 0.42;
  playerScreen.radius = tileSize * 0.55;

  ctx.save();
  ctx.translate(pos.sx, pos.sy);

  // 1. Soft Volumetric Ground Shadow + Rotating Rune Circle
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 1, tileSize * 0.28, tileSize * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();

  const runeColor = isInv ? '#d094ff' : '#00f59b';
  const runeAlpha = 0.42 + 0.25 * Math.sin(anim.time * 3.5) + castLift * 0.35;
  ctx.save();
  ctx.strokeStyle = runeColor;
  ctx.globalAlpha = Math.min(1, runeAlpha);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, tileSize * 0.34, tileSize * 0.18, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating arcane ticks on outer circle
  const tickCount = 8;
  for (let i = 0; i < tickCount; i++) {
    const a = anim.time * 1.4 + (Math.PI * 2 * i) / tickCount;
    const rx1 = Math.cos(a) * tileSize * 0.3;
    const ry1 = Math.sin(a) * tileSize * 0.155;
    const rx2 = Math.cos(a) * tileSize * 0.37;
    const ry2 = Math.sin(a) * tileSize * 0.19;
    ctx.beginPath();
    ctx.moveTo(rx1, ry1);
    ctx.lineTo(rx2, ry2);
    ctx.stroke();
  }
  ctx.restore();

  // Gravity Inversion Levitation Aura Bubble
  if (anim.gravityAnim > 0.08) {
    ctx.save();
    const gGrad = ctx.createRadialGradient(0, -tileSize * 0.45, 4, 0, -tileSize * 0.45, tileSize * 0.58);
    gGrad.addColorStop(0, `rgba(208, 148, 255, ${0.14 * anim.gravityAnim})`);
    gGrad.addColorStop(0.75, `rgba(155, 93, 229, ${0.28 * anim.gravityAnim})`);
    gGrad.addColorStop(1, 'rgba(0, 245, 155, 0)');
    ctx.fillStyle = gGrad;
    ctx.beginPath();
    ctx.arc(0, -tileSize * 0.45, tileSize * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const H = tileSize * 0.92;
  const W = tileSize * 0.31;
  const baseY = isInv ? -H * 0.92 + hover : -hover;

  ctx.translate(0, baseY);
  ctx.scale(anim.facingX >= 0 ? 1 : -1, flipScaleY);

  // Portal Dematerialization Glow
  if (anim.portalFlash > 0) {
    ctx.shadowColor = '#00f59b';
    ctx.shadowBlur = glow(24 * anim.portalFlash);
  }

  // 2. Dynamic Multi-Segment Dark-Emerald Hooded Cloak & Tattered Cape
  const capeGrad = ctx.createLinearGradient(0, -H * 0.88, billow, 2);
  capeGrad.addColorStop(0, '#1a1a5e');
  capeGrad.addColorStop(0.5, '#3a2f9c');
  capeGrad.addColorStop(1, '#0e0e3a');

  ctx.fillStyle = capeGrad;
  ctx.beginPath();
  ctx.moveTo(-W * 0.48, -H * 0.72);
  ctx.quadraticCurveTo(-W * 1.38 + billow * 0.5, -H * 0.36, -W * 1.25 + billow, H * 0.03);
  // Subtle tattered gothic hem
  ctx.lineTo(-W * 0.65 + billow * 0.85, -H * 0.04);
  ctx.lineTo(-W * 0.1 + billow * 0.75, H * 0.04);
  ctx.lineTo(W * 0.55 + billow * 0.8, -H * 0.03);
  ctx.lineTo(W * 1.2 + billow * 0.9, H * 0.02);
  ctx.quadraticCurveTo(W * 1.28 + billow * 0.4, -H * 0.36, W * 0.48, -H * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#08082a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Inner dark cloak shadow fold
  ctx.fillStyle = 'rgba(4, 4, 24, 0.55)';
  ctx.beginPath();
  ctx.moveTo(-W * 0.42, -H * 0.62);
  ctx.lineTo(-W * 0.65 + billow * 0.4, -H * 0.06);
  ctx.lineTo(W * 0.65 + billow * 0.4, -H * 0.06);
  ctx.lineTo(W * 0.42, -H * 0.62);
  ctx.closePath();
  ctx.fill();

  // 3. Armored Titanium Boots & Articulated Greaves (Animated Stride)
  const leftLegY = Math.max(0, stride) * -4.5;
  const rightLegY = Math.max(0, -stride) * -4.5;

  const drawBoot = (bx, by) => {
    const g = ctx.createLinearGradient(bx - W * 0.2, by - H * 0.28, bx + W * 0.2, by);
    g.addColorStop(0, '#a8b7c9');
    g.addColorStop(0.55, '#596678');
    g.addColorStop(1, '#2b3340');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(bx - W * 0.2, by - H * 0.24, W * 0.38, H * 0.24, 3);
    ctx.fill();
    // Knee guard highlight
    ctx.fillStyle = '#dce6f2';
    ctx.fillRect(bx - W * 0.14, by - H * 0.22, W * 0.26, H * 0.045);
  };
  drawBoot(-W * 0.26, leftLegY);
  drawBoot(W * 0.24, rightLegY);

  // 4. Sculpted Titanium Chest Cuirass & Indigo Tunic
  const chestGrad = ctx.createLinearGradient(-W * 0.55, -H * 0.68, W * 0.55, -H * 0.26);
  chestGrad.addColorStop(0, '#dce5f0');
  chestGrad.addColorStop(0.45, '#7f8fa3');
  chestGrad.addColorStop(1, '#394454');

  ctx.fillStyle = chestGrad;
  ctx.beginPath();
  ctx.moveTo(-W * 0.56, -H * 0.66);
  ctx.lineTo(W * 0.56, -H * 0.66);
  ctx.lineTo(W * 0.44, -H * 0.28);
  ctx.lineTo(-W * 0.44, -H * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1e2530';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Emerald Tunic Tabard + Gold Trim
  ctx.fillStyle = '#3b2a8f';
  ctx.beginPath();
  ctx.moveTo(-W * 0.45, -H * 0.34);
  ctx.lineTo(W * 0.45, -H * 0.34);
  ctx.lineTo(W * 0.54, -H * 0.11);
  ctx.lineTo(0, -H * 0.06);
  ctx.lineTo(-W * 0.54, -H * 0.11);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 216, 77, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Leather Belt & Ornate Gold Buckle
  ctx.fillStyle = '#4a311c';
  ctx.fillRect(-W * 0.48, -H * 0.36, W * 0.96, H * 0.065);
  ctx.fillStyle = '#ffd84d';
  ctx.fillRect(-W * 0.16, -H * 0.37, W * 0.32, H * 0.085);
  ctx.fillStyle = '#784e05';
  ctx.fillRect(-W * 0.08, -H * 0.35, W * 0.16, H * 0.045);

  // 5. Broad Armored Pauldrons & Twin Glowing Gold Cloak Clasps
  ctx.fillStyle = chestGrad;
  ctx.beginPath();
  ctx.ellipse(-W * 0.58, -H * 0.62, W * 0.28, H * 0.09, -0.35, 0, Math.PI * 2);
  ctx.ellipse(W * 0.58, -H * 0.62, W * 0.28, H * 0.09, 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Cloak gold chain + circular clasps
  ctx.strokeStyle = '#ffd84d';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-W * 0.42, -H * 0.6);
  ctx.quadraticCurveTo(0, -H * 0.53, W * 0.42, -H * 0.6);
  ctx.stroke();

  ctx.fillStyle = '#ffd84d';
  ctx.shadowColor = 'rgba(255, 216, 77, 0.7)';
  ctx.shadowBlur = glow(7);
  ctx.beginPath();
  ctx.arc(-W * 0.44, -H * 0.61, W * 0.145, 0, Math.PI * 2);
  ctx.arc(W * 0.44, -H * 0.61, W * 0.145, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = glow(0);

  // 6. Arcane-Tech Gauntlets (Raise during reality rotation!)
  const handLiftY = castLift * H * 0.24 + anim.victoryFlourish * H * 0.18;
  const lHandX = -W * 0.72, lHandY = -H * 0.42 - handLiftY;
  const rHandX = W * 0.74, rHandY = -H * 0.44 - handLiftY;

  ctx.fillStyle = '#9aa8ba';
  ctx.beginPath();
  ctx.arc(lHandX, lHandY, W * 0.18, 0, Math.PI * 2);
  ctx.arc(rHandX, rHandY, W * 0.18, 0, Math.PI * 2);
  ctx.fill();

  // Left gauntlet: Orbiting Mystic Emerald-Violet Rune Ring
  ctx.save();
  ctx.translate(lHandX, lHandY);
  ctx.rotate(anim.time * 3.2);
  ctx.strokeStyle = '#d094ff';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0, W * 0.38, W * 0.16, 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#00f59b';
  ctx.beginPath();
  ctx.ellipse(0, 0, W * 0.32, W * 0.14, -0.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Right gauntlet: Crackling Arcane Plasma Orb
  ctx.save();
  const orbPulse = 1 + 0.25 * Math.sin(anim.time * 9) + castLift * 0.6;
  ctx.fillStyle = '#00f59b';
  ctx.shadowColor = '#00f59b';
  ctx.shadowBlur = glow(12);
  ctx.beginPath();
  ctx.arc(rHandX, rHandY - W * 0.16, W * 0.12 * orbPulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 7. Deep Shadowed Emerald Hood
  ctx.fillStyle = '#2f2785';
  ctx.beginPath();
  ctx.moveTo(0, -H * 1.03);
  ctx.quadraticCurveTo(W * 0.66, -H * 0.94, W * 0.56, -H * 0.64);
  ctx.lineTo(-W * 0.56, -H * 0.64);
  ctx.quadraticCurveTo(-W * 0.66, -H * 0.94, 0, -H * 1.03);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0a0a30';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Dark hood recess behind faceplate
  ctx.fillStyle = '#05050f';
  ctx.beginPath();
  ctx.ellipse(0, -H * 0.79, W * 0.4, H * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();

  // 8. Iconic Sculpted Brushed-Steel Mask
  const maskGrad = ctx.createLinearGradient(-W * 0.32, -H * 0.91, W * 0.32, -H * 0.67);
  maskGrad.addColorStop(0, '#f0f5fa');
  maskGrad.addColorStop(0.5, '#99a8ba');
  maskGrad.addColorStop(1, '#505e70');

  ctx.fillStyle = maskGrad;
  ctx.beginPath();
  ctx.moveTo(-W * 0.33, -H * 0.89);
  ctx.lineTo(W * 0.33, -H * 0.89);
  ctx.lineTo(W * 0.29, -H * 0.71);
  ctx.lineTo(0, -H * 0.65);
  ctx.lineTo(-W * 0.29, -H * 0.71);
  ctx.closePath();
  ctx.fill();

  // Angular furrowed brow + mouth grille rivets
  ctx.strokeStyle = '#252d38';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-W * 0.28, -H * 0.84);
  ctx.lineTo(0, -H * 0.8);
  ctx.lineTo(W * 0.28, -H * 0.84);
  ctx.stroke();

  // Vertical mouth grille slits
  ctx.fillStyle = '#1f2630';
  for (let g = -2; g <= 2; g++) {
    ctx.fillRect(g * W * 0.08 - 0.8, -H * 0.735, 1.6, H * 0.055);
  }

  // Piercing Glowing Emerald-Cyan Eyes with Light Bloom
  ctx.save();
  ctx.fillStyle = '#00ffd5';
  ctx.shadowColor = '#00f59b';
  ctx.shadowBlur = glow(11);
  ctx.beginPath();
  ctx.moveTo(-W * 0.24, -H * 0.82);
  ctx.lineTo(-W * 0.07, -H * 0.805);
  ctx.lineTo(-W * 0.09, -H * 0.785);
  ctx.lineTo(-W * 0.23, -H * 0.795);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(W * 0.24, -H * 0.82);
  ctx.lineTo(W * 0.07, -H * 0.805);
  ctx.lineTo(W * 0.09, -H * 0.785);
  ctx.lineTo(W * 0.23, -H * 0.795);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
/**
 * Draws glowing dotted emerald arcane path preview when hovering a reachable tile,
 * plus live drag compass arc and diegetic BFS hint gesture overlays.
 */
function drawDiegeticOverlays(cam, angleRad) {
  const tileSize = cam.tileSize;
  const { width, height } = viewport;
  const { state } = game;
  // 1. Hover Dotted Arcane Path Preview
  if (anim.hoverPath && anim.hoverPath.length > 0 && game.phase === 'playing' && !anim.walkTo) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 245, 155, 0.88)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = -anim.time * 32;
    ctx.shadowColor = '#00f59b';
    ctx.shadowBlur = glow(10);

    ctx.beginPath();
    const p0 = worldToScreen(anim.playerX, anim.playerY, anim.playerZ + 0.04, cam, angleRad);
    ctx.moveTo(p0.sx, p0.sy);
    for (let i = 0; i < anim.hoverPath.length; i++) {
      const b = state.blocks[anim.hoverPath[i]];
      if (!b) continue;
      const p = worldToScreen(b.x, b.y, b.z + 0.04, cam, angleRad);
      ctx.lineTo(p.sx, p.sy);
    }
    ctx.stroke();

    // End-of-path pulsing target diamond
    const lastB = state.blocks[anim.hoverPath[anim.hoverPath.length - 1]];
    if (lastB) {
      const pl = worldToScreen(lastB.x, lastB.y, lastB.z + 0.04, cam, angleRad);
      ctx.setLineDash([]);
      ctx.fillStyle = '#00f59b';
      ctx.beginPath();
      ctx.arc(pl.sx, pl.sy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Live Drag Feedback (Horizontal Rotate Compass / Vertical Gravity Chevron)
  if (anim.drag.active && !anim.drag.consumed) {
    const dx = anim.drag.currX - anim.drag.startX;
    const dy = anim.drag.currY - anim.drag.startY;
    if (anim.drag.mode === 'horiz' && Math.abs(dx) > 12) {
      const ratio = Math.min(1, Math.abs(dx) / 55);
      const dir = dx > 0 ? 1 : -1;
      ctx.save();
      ctx.translate(width * 0.5, viewport.topInset + 46);
      ctx.strokeStyle = `rgba(0, 245, 155, ${0.3 + ratio * 0.65})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 28, -Math.PI * 0.5, -Math.PI * 0.5 + dir * ratio * Math.PI * 0.5, dir < 0);
      ctx.stroke();
      ctx.fillStyle = '#e8fff6';
      ctx.font = `700 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(dir > 0 ? '+90° ⟳' : '⟲ -90°', 0, 5);
      ctx.restore();
    } else if (anim.drag.mode === 'vert' && Math.abs(dy) > 14 && game.level.allowGravity) {
      const ratio = Math.min(1, Math.abs(dy) / 65);
      ctx.save();
      ctx.translate(width * 0.5, viewport.topInset + 46);
      ctx.fillStyle = `rgba(208, 148, 255, ${0.35 + ratio * 0.65})`;
      ctx.font = `800 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('⇅ INVERT GRAVITY', 0, 4);
      ctx.restore();
    }
  }

  // 3. Diegetic BFS Hint Gesture Indicator (for Rotate / Gravity hints)
  if (anim.hintAction && anim.hintTimer > 0 && game.phase === 'playing') {
    const pulse = 0.5 + 0.5 * Math.sin(anim.time * 6);
    if (anim.hintAction.type === 'rotate') {
      const cw = anim.hintAction.dir > 0;
      ctx.save();
      ctx.translate(width * 0.5, viewport.topInset + 48);
      ctx.strokeStyle = `rgba(255, 216, 77, ${0.55 + pulse * 0.45})`;
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffd84d';
      ctx.shadowBlur = glow(12);
      ctx.beginPath();
      ctx.arc(0, 0, 32, cw ? -Math.PI * 0.75 : -Math.PI * 0.25, cw ? -Math.PI * 0.25 : -Math.PI * 0.75, !cw);
      ctx.stroke();
      ctx.fillStyle = '#ffe57f';
      ctx.font = `800 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(cw ? 'DRAG RIGHT / SCROLL ⟳ (+90°)' : 'DRAG LEFT / SCROLL ⟲ (-90°)', 0, 14);
      ctx.restore();
    } else if (anim.hintAction.type === 'gravity') {
      ctx.save();
      ctx.translate(playerScreen.sx, playerScreen.sy - 46 - pulse * 6);
      ctx.fillStyle = '#e5b8ff';
      ctx.shadowColor = '#9b5de5';
      ctx.shadowBlur = glow(12);
      ctx.font = `800 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('⇅ DRAG VERTICALLY / RIGHT-CLICK', 0, 0);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Frame
// ---------------------------------------------------------------------------

function drawBackground(dt) {
  const { width, height } = viewport;
  const count = settings.quality === 'low' ? 30 : bgMotes.length;
  const still = settings.reducedMotion;
  for (let i = 0; i < count; i++) {
    const m = bgMotes[i];
    if (!still) {
      m.y += m.vy * dt;
      if (m.y < -0.02) m.y = 1.02;
    }
    ctx.globalAlpha = still ? 0.45 : 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(anim.time * 1.8 + m.phase));
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(m.x * width, m.y * height, m.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawEffects(dt) {
  for (let i = anim.shockwaves.length - 1; i >= 0; i--) {
    const sw = anim.shockwaves[i];
    sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 8);
    sw.life -= dt * 2.3;
    if (sw.life <= 0) {
      anim.shockwaves.splice(i, 1);
      continue;
    }
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = Math.max(0, sw.life);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sw.x, sw.y, sw.r, sw.r * 0.54, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = anim.particles.length - 1; i >= 0; i--) {
    const p = anim.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 190 * dt;
    p.life -= p.decay * dt;
    if (p.life <= 0) {
      anim.particles.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function renderFrame(dt) {
  const { width, height } = viewport;
  ctx.clearRect(0, 0, width, height);
  drawBackground(dt);

  const { state, level } = game;
  if (!state) return;

  const cam = getCamera(level, state.blocks);
  const angle = anim.visualAngle;

  // Screen-space velocity drives cape physics and facing direction
  if (lastLevel !== level) {
    lastLevel = level;
    prevPlayerX = anim.playerX;
    prevPlayerY = anim.playerY;
  }
  const pPrev = project(P_mid, prevPlayerX, prevPlayerY, anim.playerZ, cam, angle);
  const prevSx = pPrev.sx;
  const pCurr = project(P_mid, anim.playerX, anim.playerY, anim.playerZ, cam, angle);
  const svx = (pCurr.sx - prevSx) / Math.max(0.001, dt);
  anim.velX += (svx - anim.velX) * Math.min(1, dt * 12);
  if (Math.abs(svx) > 18) anim.facingX = svx > 0 ? 1 : -1;
  prevPlayerX = anim.playerX;
  prevPlayerY = anim.playerY;

  // Painter's algorithm: exact orthographic depth rx + ry + z
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  sortBuffer.length = 0;
  for (let i = 0; i < state.blocks.length; i++) {
    const b = state.blocks[i];
    const dx = b.x - cam.center.x;
    const dy = b.y - cam.center.y;
    b.sortDepth = dx * cos - dy * sin + dx * sin + dy * cos + b.z;
    sortBuffer.push(b);
  }
  sortBuffer.sort(byDepth);

  const neighbors = game.phase === 'playing' && !anim.walkTo && anim.walkQueue.length === 0
    ? getNeighborSet()
    : null;
  const hintIdx = anim.hintAction && anim.hintAction.type === 'move' && anim.hintTimer > 0
    ? anim.hintAction.blockIdx
    : null;
  const hovering = Boolean(anim.hoverPath && anim.hoverPath.length > 0);

  const pdx = anim.playerX - cam.center.x;
  const pdy = anim.playerY - cam.center.y;
  const playerDepth = pdx * cos - pdy * sin + pdx * sin + pdy * cos + anim.playerZ + 0.12;
  let playerDrawn = false;
  hitCount = 0;

  for (let i = 0; i < sortBuffer.length; i++) {
    const b = sortBuffer[i];
    if (!playerDrawn && playerDepth < b.sortDepth) {
      drawArchitect(cam, angle);
      playerDrawn = true;
    }
    tileFlags.isHovered = hovering && anim.hoverBlockIdx === b.idx;
    tileFlags.isDirectNeighbor = neighbors !== null && neighbors.has(b.idx);
    tileFlags.isHintTarget = hintIdx === b.idx;
    drawIsoBlock(b, cam, angle, tileFlags);
  }
  if (!playerDrawn) drawArchitect(cam, angle);

  drawDiegeticOverlays(cam, angle);
  drawEffects(dt);
}
