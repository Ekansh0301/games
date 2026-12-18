/**
 * Shared visual state (camera angle, the Architect's pose, particles). Mutated by the
 * game loop and read by the renderer.
 */
import { settings } from './storage.js';

const MAX_PARTICLES = 360;
const MAX_SHOCKWAVES = 12;

export const anim = {
  time: 0,
  visualAngle: 0,
  targetAngle: 0,
  dragAngleOffset: 0,
  angularVel: 0,
  playerX: 0,
  playerY: 0,
  playerZ: 0,
  velX: 0,
  facingX: 1,
  stridePhase: 0,
  walkQueue: [],
  walkFrom: null,
  walkTo: null,
  walkProgress: 0,
  pendingWarp: null,
  pendingAction: null,
  gravityAnim: 0,
  castTimer: 0,
  portalFlash: 0,
  victoryFlourish: 0,
  hoverBlockIdx: null,
  hoverPath: null,
  hintAction: null,
  hintTimer: 0,
  particles: [],
  shockwaves: [],
  drag: { active: false, startX: 0, startY: 0, currX: 0, currY: 0, mode: null, consumed: false }
};

export function isBusy() {
  return Boolean(anim.walkTo) || anim.walkQueue.length > 0;
}

export function resetAnimation(startBlock) {
  anim.visualAngle = 0;
  anim.targetAngle = 0;
  anim.dragAngleOffset = 0;
  anim.angularVel = 0;
  anim.playerX = startBlock.x;
  anim.playerY = startBlock.y;
  anim.playerZ = startBlock.z;
  anim.velX = 0;
  anim.stridePhase = 0;
  anim.walkQueue.length = 0;
  anim.walkFrom = null;
  anim.walkTo = null;
  anim.walkProgress = 0;
  anim.pendingWarp = null;
  anim.pendingAction = null;
  anim.gravityAnim = 0;
  anim.castTimer = 0;
  anim.portalFlash = 0;
  anim.victoryFlourish = 0;
  anim.hoverBlockIdx = null;
  anim.hoverPath = null;
  anim.hintAction = null;
  anim.hintTimer = 0;
  anim.particles.length = 0;
  anim.shockwaves.length = 0;
  anim.drag.active = false;
  anim.drag.consumed = false;
  anim.drag.mode = null;
}

export function spawnBurst(sx, sy, color, count = 18, speedScale = 1) {
  if (settings.reducedMotion) return;
  const n = settings.quality === 'low' ? Math.ceil(count * 0.5) : count;
  for (let i = 0; i < n && anim.particles.length < MAX_PARTICLES; i++) {
    const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
    const spd = (40 + Math.random() * 110) * speedScale;
    anim.particles.push({
      x: sx,
      y: sy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 24,
      size: 2 + Math.random() * 3.4,
      life: 1,
      decay: 1.2 + Math.random() * 0.9,
      color
    });
  }
}

export function spawnShockwave(sx, sy, color, maxRadius = 110) {
  if (settings.reducedMotion || anim.shockwaves.length >= MAX_SHOCKWAVES) return;
  anim.shockwaves.push({ x: sx, y: sy, r: 8, maxR: maxRadius, life: 1, color });
}
