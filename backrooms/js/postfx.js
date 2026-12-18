// Found-footage post effect: a low-resolution noise canvas blended over the 3D view plus a red
// danger vignette. Cheap on purpose; it respects the VHS toggle, intensity and quality tier.
import { QUALITY } from './config.js';
import { settings } from './storage.js';

const vhsCanvas = document.getElementById('vhs-canvas');
const dangerOverlay = document.getElementById('danger-overlay');
const crtOverlay = document.getElementById('crt-overlay');

let ctx = null;
let imageData = null;
let width = 240;
let height = 135;
let tick = 0;

export function initVhs() {
  ctx = vhsCanvas.getContext('2d', { alpha: true });
  resizeVhs();
}

/** Called on init and whenever the quality tier changes. */
export function resizeVhs() {
  if (!ctx) return;
  width = QUALITY[settings.quality].vhsWidth;
  height = Math.round(width * 9 / 16);
  vhsCanvas.width = width;
  vhsCanvas.height = height;
  imageData = ctx.createImageData(width, height);
}

/** @param {number} stress 0..1 how scary things currently are (entity near, low sanity, jumpscare) */
export function renderVhs(stress) {
  const on = settings.vhsEnabled && settings.vhsIntensity > 0.01;
  crtOverlay.style.display = on ? 'block' : 'none';
  if (!on) {
    vhsCanvas.style.opacity = '0';
    // the danger vignette is gameplay feedback, so it stays even without the grain
    dangerOverlay.style.opacity = stress > 0.2 ? String(Math.min(0.7, stress * 0.6)) : '0';
    return;
  }
  const inten = settings.vhsIntensity;
  vhsCanvas.style.opacity = String(Math.min(0.95, (0.28 + stress * 0.6) * inten));

  tick = (tick + 1) % QUALITY[settings.quality].vhsEvery;
  if (tick === 0 || stress > 0.35) {
    const d = imageData.data;
    const alpha = Math.floor((22 + stress * 100) * inten);
    const density = 0.34 + stress * 0.46;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random() * 255;
      d[i] = v; d[i + 1] = v * 0.98; d[i + 2] = v * 0.9;
      d[i + 3] = Math.random() < density ? alpha : 0;
    }
    ctx.putImageData(imageData, 0, 0);

    const bars = stress > 0.2 ? Math.floor(2 + stress * 8) : (Math.random() < 0.14 ? 1 : 0);
    for (let b = 0; b < bars; b++) {
      ctx.fillStyle = stress > 0.5 && Math.random() < 0.45
        ? `rgba(255,65,55,${0.28 + stress * 0.36})`
        : `rgba(246,242,208,${0.15 + stress * 0.36})`;
      ctx.fillRect(0, Math.random() * height, width, 1 + Math.random() * (2 + stress * 7));
    }
  }
  dangerOverlay.style.opacity = stress > 0.2 ? String(Math.min(0.88, stress * 0.85)) : '0';
}
