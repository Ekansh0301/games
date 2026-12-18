/**
 * Viewport sizing, camera fitting and world -> screen projection.
 */
import { rotateXY } from './geometry.js';
import { settings } from './storage.js';

export const viewport = { width: 800, height: 600, dpr: 1, topInset: 0, bottomInset: 0, leftInset: 0 };

const COS30 = 0.8660254;
const SIN30 = 0.5;

let cameraCache = { level: null, width: 0, height: 0, top: -1, bottom: -1, left: -1, result: null };

export function maxDevicePixelRatio() {
  return settings.quality === 'low' ? 1 : 2;
}

/** Size the canvas backing store to its CSS box (capped DPR). Returns true if it changed. */
export function resizeViewport(canvas, ctx) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, maxDevicePixelRatio());
  const pxW = Math.floor(width * dpr);
  const pxH = Math.floor(height * dpr);
  const changed = canvas.width !== pxW || canvas.height !== pxH;
  viewport.width = width;
  viewport.height = height;
  viewport.dpr = dpr;
  if (changed) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return changed;
}

/** Reserve screen space for the HUD so the chamber is centred in what is left. */
export function setInsets(top, bottom, left = 0) {
  viewport.topInset = Math.max(0, top);
  viewport.bottomInset = Math.max(0, bottom);
  viewport.leftInset = Math.max(0, left);
}

/**
 * Camera centre and tile size that fit the chamber at every one of its four
 * rotations. Depends only on the level's base geometry, so it is cached.
 */
export function getCamera(level, blocks) {
  const c = cameraCache;
  const { width, height, topInset, bottomInset, leftInset } = viewport;
  if (c.level === level && c.width === width && c.height === height &&
      c.top === topInset && c.bottom === bottomInset && c.left === leftInset && c.result) {
    return c.result;
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const dx = b.moveDelta ? b.moveDelta[0] : 0;
    const dy = b.moveDelta ? b.moveDelta[1] : 0;
    minX = Math.min(minX, b.baseX, b.baseX + dx);
    maxX = Math.max(maxX, b.baseX, b.baseX + dx);
    minY = Math.min(minY, b.baseY, b.baseY + dy);
    maxY = Math.max(maxY, b.baseY, b.baseY + dy);
    minZ = Math.min(minZ, b.baseZ);
    maxZ = Math.max(maxZ, b.baseZ);
  }
  const center = { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 };

  let maxSpanX = 2.5;
  let maxSpanY = 2.5;
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const { rx, ry } = rotateXY(b.baseX - center.x, b.baseY - center.y, r);
      const sxUnits = Math.abs(rx - ry) * COS30 + 1.1;
      const syUnits = Math.abs((rx + ry) * 0.5 - (b.baseZ - center.z)) + 1.4;
      if (sxUnits > maxSpanX) maxSpanX = sxUnits;
      if (syUnits > maxSpanY) maxSpanY = syUnits;
    }
  }

  const usableH = Math.max(120, height - topInset - bottomInset);
  const usableW = Math.max(160, width - leftInset);
  const fitX = (usableW * 0.9) / (maxSpanX * 2);
  const fitY = (usableH * 0.9) / (maxSpanY * 2);
  const tileSize = Math.max(14, Math.min(54, fitX, fitY));
  const originY = topInset + usableH * 0.5;

  c.level = level;
  c.width = width;
  c.height = height;
  c.top = topInset;
  c.bottom = bottomInset;
  c.left = leftInset;
  c.result = { center, tileSize, originX: leftInset + usableW * 0.5, originY };
  return c.result;
}

/** Project a world point; writes into `out` ({sx, sy}) and returns it. */
export function project(out, wx, wy, wz, cam, angleRad) {
  const dx = wx - cam.center.x;
  const dy = wy - cam.center.y;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  out.sx = cam.originX + (rx - ry) * COS30 * cam.tileSize;
  out.sy = cam.originY + (rx + ry) * SIN30 * cam.tileSize - (wz - cam.center.z) * cam.tileSize;
  return out;
}

export function worldToScreen(wx, wy, wz, cam, angleRad) {
  return project({ sx: 0, sy: 0 }, wx, wy, wz, cam, angleRad);
}
