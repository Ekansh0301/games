/**
 * Entry point: load saved data, wire modules together and run the frame loop.
 */
import { CAMPAIGN_LEVELS } from './levels.js';
import { loadProgress, loadSettings } from './storage.js';
import { sound } from './audio.js';
import { game, initShowcase, updateGame, pauseGame } from './game.js';
import { initRenderer, renderFrame, resizeRenderer } from './renderer.js';
import { initUI, tickHud, openScreen, syncInsets } from './ui.js';
import { initInput } from './input.js';
import { validateCampaignInBackground } from './validation.js';

const MAX_FRAME_SECONDS = 0.05;

loadSettings();
loadProgress(CAMPAIGN_LEVELS.length);

const canvas = document.getElementById('game-canvas');
initRenderer(canvas);
initShowcase();
initUI();
initInput(canvas);

let rafId = 0;
let lastTime = performance.now();

function frame(now) {
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  updateGame(dt);
  renderFrame(dt);
  tickHud();
}

function startLoop() {
  if (rafId) return;
  lastTime = performance.now();
  rafId = requestAnimationFrame(frame);
}

function stopLoop() {
  cancelAnimationFrame(rafId);
  rafId = 0;
}

// Stop rendering, and silence audio, while the tab is hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (game.phase === 'playing') {
      pauseGame();
      openScreen('screen-pause');
    }
    sound.suspend();
    stopLoop();
  } else {
    sound.resume();
    startLoop();
  }
});

// Browsers only allow audio after a gesture; keep trying until the context runs.
['pointerdown', 'keydown', 'touchend'].forEach((type) => {
  window.addEventListener(type, () => sound.unlock(), { capture: true });
});

let resizeQueued = false;
window.addEventListener('resize', () => {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    resizeRenderer();
    syncInsets();
  });
});

startLoop();
validateCampaignInBackground();
