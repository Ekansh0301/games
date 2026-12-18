// Real-time VHS film grain, tracking tears and stress-driven glitch overlay.

import { QUALITY, STATE } from './config.js';
import { settings, game, player } from './state.js';
import { dom } from './dom.js';

let ctx = null;
let grain = null;
let frameToggle = 0;
let lastFilter = '';

// (Re)allocate the low-res grain buffer for the current quality tier.
export function initVhs() {
  ctx = dom.vhsCanvas.getContext('2d', { alpha: true });
  applyVhsQuality();
}

export function applyVhsQuality() {
  const [w, h] = QUALITY[settings.quality].vhsRes;
  dom.vhsCanvas.width = w;
  dom.vhsCanvas.height = h;
  grain = ctx.createImageData(w, h);
}

function setFilter(value) {
  if (value !== lastFilter) {
    dom.canvas.style.filter = value;
    lastFilter = value;
  }
}

export function renderVhsOverlay(entityDist) {
  const intensity = settings.vhsIntensity;
  if (intensity <= 0.01) {
    dom.vhsCanvas.style.opacity = '0';
    dom.glitchOverlay.style.opacity = '0';
    setFilter('none');
    return;
  }

  // Stress rises with entity proximity, the jumpscare, and low sanity
  let stress = 0;
  if (game.state === STATE.JUMPSCARE) {
    stress = 1.0;
  } else if (game.state === STATE.PLAYING) {
    if (settings.mode === 'survival' && entityDist < 17) {
      stress = Math.max(stress, Math.pow(1 - entityDist / 17, 1.5));
    }
    if (player.sanity < 50) {
      stress = Math.max(stress, ((50 - player.sanity) / 50) * 0.65);
    }
  }

  dom.vhsCanvas.style.opacity = String(Math.min(0.95, (0.28 + stress * 0.58) * intensity));

  // Refresh the grain every other frame
  frameToggle = (frameToggle + 1) % 2;
  if (frameToggle === 0 || stress > 0.35) {
    const w = dom.vhsCanvas.width;
    const h = dom.vhsCanvas.height;
    const data = grain.data;
    const grainAlpha = Math.floor((24 + stress * 95) * intensity);
    const density = 0.35 + stress * 0.45;

    for (let i = 0; i < data.length; i += 4) {
      const v = Math.random() * 255;
      data[i] = v;
      data[i + 1] = v * 0.98;
      data[i + 2] = v * 0.88;
      data[i + 3] = Math.random() < density ? grainAlpha : 0;
    }
    ctx.putImageData(grain, 0, 0);

    // Horizontal tracking distortion bars
    const numBars = stress > 0.25 ? Math.floor(2 + stress * 8) : (Math.random() < 0.14 ? 1 : 0);
    for (let b = 0; b < numBars; b++) {
      const by = Math.random() * h;
      const bh = 1 + Math.random() * (2 + stress * 8);
      ctx.fillStyle = stress > 0.5 && Math.random() < 0.45
        ? `rgba(255, 65, 55, ${0.25 + stress * 0.35})`
        : `rgba(245, 240, 200, ${0.14 + stress * 0.38})`;
      ctx.fillRect(0, by, w, bh);
    }
  }

  // Red vignette + contrast/hue shift when the entity is terrifyingly close
  if (stress > 0.22) {
    dom.glitchOverlay.style.opacity = String(Math.min(0.88, stress * 0.85));
    if (settings.quality === 'low') {
      setFilter('none');
    } else {
      const q = Math.round(stress * 10) / 10;
      setFilter(`contrast(${(1 + q * 0.28).toFixed(2)}) saturate(${(1 - q * 0.25).toFixed(2)})`);
    }
  } else {
    dom.glitchOverlay.style.opacity = '0';
    setFilter('none');
  }
}
