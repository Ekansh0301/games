/**
 * DOM layer: HUD, overlay screens (title, level select, how to play, settings,
 * pause, result), toasts, tutorial banner, fullscreen. It reacts to game events
 * and calls game actions; it never contains game rules.
 */
import { CAMPAIGN_LEVELS, CHAPTERS } from './levels.js';
import { getEndlessRank } from './endless.js';
import {
  game, totalMoves, continueIndex, nextAfterVictory, startCampaign, startEndless,
  restartLevel, pauseGame, resumeGame, goToTitle, undo, requestHint, rotateWorld, flipGravity
} from './game.js';
import { progress, settings, saveSettings, resetProgress } from './storage.js';
import { sound } from './audio.js';
import { events } from './events.js';
import { tutorial } from './tutorial.js';
import { setInsets } from './camera.js';
import { resizeRenderer } from './renderer.js';

const $ = (id) => document.getElementById(id);

const el = {
  app: $('app'),
  hud: $('hud'),
  hudBar: $('hud-bar'),
  rank: $('hud-rank'),
  levelSub: $('hud-level-sub'),
  levelName: $('hud-level-name'),
  moves: $('hud-moves'),
  time: $('hud-time'),
  streakBox: $('hud-streak-box'),
  streak: $('hud-streak'),
  rift: $('btn-rift'),
  riftTimer: $('rift-timer'),
  undo: $('btn-undo'),
  toast: $('toast'),
  gestureHint: $('gesture-hint'),
  tutorialBanner: $('tutorial-banner'),
  tutorialStep: $('tutorial-step'),
  tutorialText: $('tutorial-text'),
  touchControls: $('touch-controls'),
  gravityButton: $('btn-flip-gravity'),
  pauseAnomaly: $('btn-pause-anomaly'),
  pauseSub: $('pause-sub')
};

const overlays = Array.from(document.querySelectorAll('.overlay'));
const stack = [];
const focusReturn = [];
let lastTimeText = '';
let lastRiftText = '';
let toastTimer = null;
let gestureFadeTimer = null;
let resetConfirmTimer = null;
let lastBarHeight = -1;

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function formatTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Overlay stack, focus management
// ---------------------------------------------------------------------------

function visibleOverlayId() {
  if (stack.length > 0) return stack[stack.length - 1];
  return game.phase === 'title' ? 'screen-title' : null;
}

function focusOverlay(id) {
  const overlay = $(id);
  if (!overlay) return;
  const target = overlay.querySelector('[data-autofocus]') || overlay.querySelector(FOCUSABLE);
  if (target) target.focus({ preventScroll: true });
}

function renderOverlays() {
  const id = visibleOverlayId();
  for (const o of overlays) o.hidden = o.id !== id;
  el.hud.hidden = game.phase === 'title';
  syncInsets();
}

export function isOverlayOpen() {
  return visibleOverlayId() !== null;
}

export function openScreen(id) {
  if (stack[stack.length - 1] === id) return;
  if (game.phase === 'playing') pauseGame();
  focusReturn.push(document.activeElement);
  stack.push(id);
  if (id === 'screen-levels') renderLevelSelect();
  if (id === 'screen-settings') syncSettingsUI();
  if (id === 'screen-pause') updatePauseScreen();
  renderOverlays();
  focusOverlay(id);
}

export function closeScreen() {
  if (stack.length === 0) return;
  stack.pop();
  const back = focusReturn.pop();
  renderOverlays();
  if (stack.length === 0 && game.phase === 'paused') resumeGame();
  const id = visibleOverlayId();
  if (id) focusOverlay(id);
  else if (back && document.contains(back) && typeof back.focus === 'function') back.focus({ preventScroll: true });
}

function closeAllScreens() {
  stack.length = 0;
  focusReturn.length = 0;
  renderOverlays();
}

/** Escape / P: close the top screen, or open the pause menu while playing. */
export function handleBack() {
  if (stack.length > 0) {
    if (stack[stack.length - 1] === 'screen-result') return;
    closeScreen();
  } else if (game.phase === 'playing') {
    openScreen('screen-pause');
  }
}

function trapFocus(e) {
  if (e.key !== 'Tab') return;
  const id = visibleOverlayId();
  if (!id) return;
  const focusables = Array.from($(id).querySelectorAll(FOCUSABLE)).filter(n => n.offsetParent !== null);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (!$(id).contains(active)) {
    e.preventDefault();
    first.focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

// ---------------------------------------------------------------------------
// Camera insets (keep the chamber clear of the HUD)
// ---------------------------------------------------------------------------

const wideTitleQuery = matchMedia('(min-width: 900px) and (min-height: 560px)');

export function syncInsets() {
  if (game.phase === 'title') {
    const left = wideTitleQuery.matches ? Math.round(Math.max(window.innerWidth * 0.05, 40) + 450) : 0;
    setInsets(0, 0, left);
    return;
  }
  const barBottom = el.hud.hidden ? 0 : el.hudBar.getBoundingClientRect().bottom;
  const controls = !el.touchControls.hidden;
  setInsets(barBottom + 6, controls ? 96 : 56);
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

export function showToast(text, duration = 3200) {
  el.toast.textContent = text;
  el.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('visible'), duration);
}

function updateHud() {
  const { level, state } = game;
  if (!state || game.phase === 'title') return;
  const endless = game.mode === 'endless';

  el.rank.hidden = !endless;
  el.streakBox.hidden = !endless;
  el.rift.hidden = !endless;
  el.pauseAnomaly.hidden = !endless;

  if (endless) {
    el.rank.textContent = getEndlessRank(level.endlessFloor);
    el.levelSub.textContent = `Endless Sanctum • Floor ${level.endlessFloor}`;
    el.streak.textContent = String(progress.endlessStreak);
  } else {
    const chapter = CHAPTERS[(level.chapter || 1) - 1];
    el.levelSub.textContent = `Chapter ${chapter.roman} • ${String(level.id).padStart(2, '0')} / ${CAMPAIGN_LEVELS.length}`;
  }
  el.levelName.textContent = level.title;

  const moves = totalMoves();
  el.moves.innerHTML = '';
  el.moves.append(String(moves));
  const par = document.createElement('span');
  par.className = 'par';
  par.textContent = ` / ${level.par}`;
  el.moves.append(par);
  el.moves.classList.toggle('over-par', moves > level.par && moves <= level.par + 4);
  el.moves.classList.toggle('way-over', moves > level.par + 4);

  el.undo.disabled = game.history.length === 0 || game.phase !== 'playing';
  el.undo.classList.toggle('alert', game.deadEnd);
  el.gravityButton.hidden = !level.allowGravity;
  el.touchControls.hidden = !settings.onScreenControls || game.phase === 'title';
  el.time.textContent = formatTime(game.elapsed);
  lastTimeText = el.time.textContent;
  syncInsets();
}

/** Called every frame: cheap text updates for the clocks. */
export function tickHud() {
  if (game.phase === 'title') return;
  const text = formatTime(game.elapsed);
  if (text !== lastTimeText) {
    lastTimeText = text;
    el.time.textContent = text;
  }
  if (game.mode === 'endless') {
    const rift = `${Math.max(0, Math.ceil(game.anomalyCountdown))}s`;
    if (rift !== lastRiftText) {
      lastRiftText = rift;
      el.riftTimer.textContent = rift;
    }
  }
  const barHeight = el.hudBar.offsetHeight;
  if (barHeight !== lastBarHeight) {
    lastBarHeight = barHeight;
    syncInsets();
  }
}

function updatePauseScreen() {
  const parts = [];
  if (game.level) parts.push(game.mode === 'endless' ? `Floor ${game.level.endlessFloor}` : `Chamber ${game.level.id}`);
  parts.push(formatTime(game.elapsed));
  parts.push(`${totalMoves()} moves`);
  el.pauseSub.textContent = parts.join(' • ');
}

function showTutorial(info) {
  if (!info) {
    el.tutorialBanner.hidden = true;
    return;
  }
  el.tutorialStep.textContent = `${info.index + 1}/${info.total}`;
  el.tutorialText.textContent = info.text;
  el.tutorialBanner.hidden = false;
}

// ---------------------------------------------------------------------------
// Title / level select
// ---------------------------------------------------------------------------

function totalStars() {
  return Object.values(progress.stars).reduce((a, b) => a + b, 0);
}

export function updateTitleRecords() {
  $('menu-stars').textContent = `${totalStars()} / ${CAMPAIGN_LEVELS.length * 3}`;
  $('menu-endless-best').textContent = `Floor ${progress.endlessBest}`;
  $('menu-endless-streak').textContent = String(progress.endlessBestStreak);
  const started = totalStars() > 0 || progress.unlockedLevel > 1;
  $('btn-continue-label').textContent = started ? `Continue: Chamber ${continueIndex() + 1}` : 'Begin Campaign';
}

function renderLevelSelect() {
  const container = $('chapters');
  container.textContent = '';
  const currentId = game.phase !== 'title' && game.mode === 'campaign' ? game.level.id : null;
  let total = 0;

  CHAPTERS.forEach((chapter) => {
    const levels = CAMPAIGN_LEVELS.filter(l => l.chapter === chapter.num);
    const chapterStars = levels.reduce((sum, l) => sum + (progress.stars[l.id] || 0), 0);
    total += chapterStars;

    const section = document.createElement('div');
    section.className = 'chapter-section';
    const header = document.createElement('div');
    header.className = 'chapter-header';
    const title = document.createElement('span');
    title.className = 'chapter-title';
    title.textContent = `Chapter ${chapter.roman}: ${chapter.title}`;
    const sub = document.createElement('span');
    sub.className = 'chapter-sub';
    sub.textContent = `${chapter.desc} • ${chapterStars}/${levels.length * 3} ★`;
    header.append(title, sub);
    const grid = document.createElement('div');
    grid.className = 'level-grid';

    levels.forEach((level) => {
      const earned = progress.stars[level.id] || 0;
      const best = progress.bestMoves[level.id];
      const unlocked = level.id <= progress.unlockedLevel;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'level-tile' + (earned > 0 ? ' completed' : '') + (level.id === currentId ? ' current' : '');
      tile.disabled = !unlocked;
      tile.setAttribute('aria-label', unlocked
        ? `Chamber ${level.id}, ${level.title}. ${earned} of 3 stars${best ? `, best ${best} moves` : ', not completed'}.`
        : `Chamber ${level.id}, locked.`);
      const num = document.createElement('span');
      num.className = 'tile-num';
      num.textContent = unlocked ? String(level.id).padStart(2, '0') : '🔒';
      const name = document.createElement('span');
      name.className = 'tile-name';
      name.textContent = level.title;
      const stars = document.createElement('span');
      stars.className = 'stars-row';
      stars.setAttribute('aria-hidden', 'true');
      for (let n = 1; n <= 3; n++) {
        const s = document.createElement('span');
        s.textContent = '★';
        if (earned >= n) s.className = 'earned';
        stars.append(s);
      }
      const bestEl = document.createElement('span');
      bestEl.className = 'tile-best';
      bestEl.setAttribute('aria-hidden', 'true');
      bestEl.textContent = best ? `Best ${best}` : '';
      tile.append(num, name, stars, bestEl);
      if (unlocked) tile.addEventListener('click', () => startCampaign(level.id - 1));
      grid.append(tile);
    });

    section.append(header, grid);
    container.append(section);
  });

  const max = CAMPAIGN_LEVELS.length * 3;
  $('levels-summary').textContent = `${total} / ${max} stars • ${Math.min(progress.unlockedLevel, CAMPAIGN_LEVELS.length)} of ${CAMPAIGN_LEVELS.length} chambers unlocked`;
  $('levels-progress').style.width = `${Math.round((total / max) * 100)}%`;

  const current = container.querySelector('.level-tile.current');
  if (current) {
    $('btn-levels-back').removeAttribute('data-autofocus');
    current.setAttribute('data-autofocus', '');
  } else {
    container.querySelectorAll('[data-autofocus]').forEach(n => n.removeAttribute('data-autofocus'));
    $('btn-levels-back').setAttribute('data-autofocus', '');
  }
}

// ---------------------------------------------------------------------------
// Result screen
// ---------------------------------------------------------------------------

function showResult(r) {
  const endless = r.mode === 'endless';
  $('result-kicker').textContent = endless
    ? `Endless streak ${r.streak} • ${r.rank}`
    : (r.firstClear ? 'Dimension subjugated' : 'Chamber conquered');
  $('result-title').textContent = endless ? r.level.title : `${r.level.id}. ${r.level.title}`;

  const starsEl = $('result-stars');
  starsEl.setAttribute('aria-label', `${r.stars} of 3 stars`);
  Array.from(starsEl.children).forEach((node, i) => {
    node.classList.toggle('earned', i < r.stars);
    node.style.setProperty('--i', String(i));
  });

  const badge = $('result-badge');
  if (r.isNewBest) {
    badge.textContent = 'New best!';
    badge.hidden = false;
  } else if (r.stars === 3 && r.hintsUsed === 0 && r.undoCount === 0) {
    badge.textContent = 'Flawless';
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }

  $('result-moves').textContent = String(r.moves);
  $('result-par').textContent = String(r.par);
  $('result-time').textContent = formatTime(r.time);
  if (endless) {
    $('result-best-label').textContent = 'Floor';
    $('result-best').textContent = String(r.level.endlessFloor);
  } else {
    $('result-best-label').textContent = 'Best';
    $('result-best').textContent = String(progress.bestMoves[r.level.id] || r.moves);
  }

  const notes = [];
  if (r.stars < 3) {
    const over = r.moves - r.par;
    notes.push(`Par is ${r.par}. ${over} fewer move${over === 1 ? '' : 's'} earns three stars.`);
  }
  if (r.hintsUsed > 0) notes.push(`${r.hintsUsed} hint${r.hintsUsed === 1 ? '' : 's'} used`);
  if (r.undoCount > 0) notes.push(`${r.undoCount} undo${r.undoCount === 1 ? '' : 's'} (+1 move each)`);
  $('result-notes').textContent = notes.join(' • ');
  $('btn-result-next').textContent = `${r.nextLabel} →`;

  stack.length = 0;
  focusReturn.length = 0;
  stack.push('screen-result');
  renderOverlays();
  focusOverlay('screen-result');
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function applySettingsEffects() {
  document.body.classList.toggle('reduce-motion', settings.reducedMotion);
  sound.applyVolumes();
  el.touchControls.hidden = !settings.onScreenControls || game.phase === 'title';
}

function syncSettingsUI() {
  const pct = (v) => Math.round(v * 100);
  $('set-master').value = pct(settings.masterVolume);
  $('set-music').value = pct(settings.musicVolume);
  $('set-sfx').value = pct(settings.sfxVolume);
  $('out-master').textContent = `${pct(settings.masterVolume)}%`;
  $('out-music').textContent = `${pct(settings.musicVolume)}%`;
  $('out-sfx').textContent = `${pct(settings.sfxVolume)}%`;
  $('set-muted').checked = settings.muted;
  $('set-motion').checked = settings.reducedMotion;
  $('set-controls').checked = settings.onScreenControls;
  $('set-tips').checked = settings.showTips;
  $('set-quality').value = settings.quality;
  resetConfirmReset();
}

function resetConfirmReset() {
  clearTimeout(resetConfirmTimer);
  $('btn-reset-progress').textContent = 'Reset progress';
}

export function toggleMute() {
  sound.unlock();
  settings.muted = !settings.muted;
  sound.applyVolumes();
  saveSettings();
  if (!$('screen-settings').hidden) $('set-muted').checked = settings.muted;
  showToast(settings.muted ? 'Audio muted' : 'Audio on', 1400);
}

function bindSettings() {
  const slider = (id, outId, key) => {
    $(id).addEventListener('input', (e) => {
      settings[key] = Number(e.target.value) / 100;
      $(outId).textContent = `${e.target.value}%`;
      sound.unlock();
      sound.applyVolumes();
    });
    $(id).addEventListener('change', saveSettings);
  };
  slider('set-master', 'out-master', 'masterVolume');
  slider('set-music', 'out-music', 'musicVolume');
  slider('set-sfx', 'out-sfx', 'sfxVolume');

  $('set-muted').addEventListener('change', (e) => {
    settings.muted = e.target.checked;
    sound.unlock();
    sound.applyVolumes();
    saveSettings();
  });
  $('set-motion').addEventListener('change', (e) => {
    settings.reducedMotion = e.target.checked;
    applySettingsEffects();
    saveSettings();
  });
  $('set-controls').addEventListener('change', (e) => {
    settings.onScreenControls = e.target.checked;
    applySettingsEffects();
    updateHud();
    saveSettings();
  });
  $('set-tips').addEventListener('change', (e) => {
    settings.showTips = e.target.checked;
    if (!settings.showTips) tutorial.reset();
    saveSettings();
  });
  $('set-quality').addEventListener('change', (e) => {
    settings.quality = e.target.value === 'low' ? 'low' : 'high';
    resizeRenderer();
    saveSettings();
  });

  $('btn-reset-progress').addEventListener('click', () => {
    const button = $('btn-reset-progress');
    if (button.dataset.confirm === '1') {
      button.dataset.confirm = '';
      resetProgress();
      updateTitleRecords();
      button.textContent = 'Progress reset';
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = setTimeout(resetConfirmReset, 2500);
    } else {
      button.dataset.confirm = '1';
      button.textContent = 'Click again to erase all progress';
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = setTimeout(() => {
        button.dataset.confirm = '';
        resetConfirmReset();
      }, 4000);
    }
  });
}

// ---------------------------------------------------------------------------
// Fullscreen
// ---------------------------------------------------------------------------

const fullscreenSupported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);

export function toggleFullscreen() {
  if (!fullscreenSupported) return;
  const doc = document;
  const active = doc.fullscreenElement || doc.webkitFullscreenElement;
  try {
    if (active) {
      (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    } else {
      const root = doc.documentElement;
      const request = root.requestFullscreen || root.webkitRequestFullscreen;
      const result = request.call(root);
      if (result && result.catch) result.catch(() => {});
    }
  } catch (e) {
    /* fullscreen denied */
  }
}

function syncFullscreenButtons() {
  const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  document.querySelectorAll('.js-fullscreen').forEach((b) => {
    b.setAttribute('aria-pressed', String(active));
    b.hidden = !fullscreenSupported;
  });
  resizeRenderer();
  syncInsets();
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function bindButtons() {
  const on = (id, fn) => $(id).addEventListener('click', fn);

  // Title
  on('btn-continue', () => { sound.unlock(); startCampaign(continueIndex()); });
  on('btn-endless', () => { sound.unlock(); startEndless(false); });
  on('btn-levels', () => openScreen('screen-levels'));
  on('btn-howto', () => openScreen('screen-howto'));
  on('btn-settings', () => openScreen('screen-settings'));

  // Level select, how to play, settings
  on('btn-levels-endless', () => startEndless(false));
  on('btn-levels-back', closeScreen);
  on('btn-howto-close', closeScreen);
  on('btn-settings-close', closeScreen);

  // HUD
  on('btn-undo', undo);
  on('btn-hint', requestHint);
  on('btn-restart', restartLevel);
  on('btn-help', () => openScreen('screen-howto'));
  on('btn-pause', () => openScreen('screen-pause'));
  on('btn-rift', () => startEndless(true));
  on('btn-skip-tips', () => tutorial.skip());
  on('btn-rotate-left', () => rotateWorld(-1));
  on('btn-rotate-right', () => rotateWorld(1));
  on('btn-flip-gravity', flipGravity);
  document.querySelectorAll('.js-fullscreen').forEach(b => b.addEventListener('click', toggleFullscreen));

  // Pause
  on('btn-pause-resume', closeScreen);
  on('btn-pause-restart', restartLevel);
  on('btn-pause-anomaly', () => startEndless(true));
  on('btn-pause-levels', () => openScreen('screen-levels'));
  on('btn-pause-howto', () => openScreen('screen-howto'));
  on('btn-pause-settings', () => openScreen('screen-settings'));
  on('btn-pause-title', () => {
    closeAllScreens();
    goToTitle();
  });

  // Result
  on('btn-result-retry', restartLevel);
  on('btn-result-levels', () => openScreen('screen-levels'));
  on('btn-result-next', nextAfterVictory);

  // Click feedback; release focus after pointer clicks on HUD buttons so
  // keyboard play (WASD, Space) keeps working.
  document.addEventListener('click', (e) => {
    const button = e.target.closest && e.target.closest('.btn, .icon-btn, .pad-btn, .level-tile, .rift-pill');
    if (!button) return;
    sound.unlock();
    sound.playClick();
    if (e.detail > 0 && button.closest('#hud')) button.blur();
  });
  document.addEventListener('keydown', trapFocus);
}

export function initUI() {
  bindButtons();
  bindSettings();

  events.on('hud', updateHud);
  events.on('toast', ({ text, duration }) => showToast(text, duration));
  events.on('tutorial', showTutorial);
  events.on('dead-end', () => updateHud());
  events.on('victory', showResult);
  events.on('level-start', () => {
    closeAllScreens();
    el.hud.hidden = false;
    updateHud();
    clearTimeout(gestureFadeTimer);
    el.gestureHint.classList.remove('faded');
    gestureFadeTimer = setTimeout(() => el.gestureHint.classList.add('faded'), 9000);
  });
  events.on('phase', () => {
    renderOverlays();
    if (game.phase === 'title') {
      el.tutorialBanner.hidden = true;
      updateTitleRecords();
      focusOverlay('screen-title');
    } else {
      updateHud();
    }
  });

  el.gestureHint.innerHTML = '<strong>Click</strong> a tile to walk &bull; <strong>Drag ⇄ / Scroll</strong> to rotate 90° &bull; <strong>Drag ⇅ / Right-click</strong> to flip gravity';

  document.addEventListener('fullscreenchange', syncFullscreenButtons);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButtons);
  syncFullscreenButtons();
  wideTitleQuery.addEventListener('change', syncInsets);

  applySettingsEffects();
  updateTitleRecords();
  renderOverlays();
  focusOverlay('screen-title');
}
