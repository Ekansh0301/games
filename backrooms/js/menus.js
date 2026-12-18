// Wires every menu button and owns the settings/controls overlays that open on top of the
// title or pause screen.
import { game, STATE } from './state.js';
import { settings, saveSettings } from './storage.js';
import { sound } from './audio.js';
import { startRun, retryLevel, resumeGame, returnToTitle, closeNote } from './game.js';
import { showScreen, hideScreen, isScreenOpen, refreshTitle } from './ui.js';
import { toggleFullscreen, fullscreenSupported } from './platform.js';
import { bindSettingsUI, syncSettingsUI } from './settings-ui.js';
import { renderJournal } from './journal.js';

const $ = (id) => document.getElementById(id);
let overlayOrigin = 'title'; // screen to restore when settings/controls close

function openOverlay(name) {
  overlayOrigin = game.state === STATE.PAUSED ? 'pause' : 'title';
  hideScreen(overlayOrigin);
  if (name === 'settings') syncSettingsUI();
  if (name === 'journal') renderJournal();
  showScreen(name);
}

/** Closes settings/controls if open. Returns true when something was closed. */
export function closeTopOverlay() {
  for (const name of ['settings', 'controls', 'journal']) {
    if (isScreenOpen(name)) {
      hideScreen(name);
      showScreen(overlayOrigin);
      return true;
    }
  }
  return false;
}

function click(id, fn) {
  $(id).addEventListener('click', () => { sound.init(); sound.playUiClick(); fn(); });
}

export function bindMenus() {
  // Title: level + mode selection (persisted)
  document.querySelectorAll('[data-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.startLevel = parseInt(btn.dataset.level, 10);
      saveSettings();
      refreshTitle();
    });
  });
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.mode = btn.dataset.mode;
      saveSettings();
      refreshTitle();
    });
  });

  click('btn-start', () => startRun(settings.startLevel));
  click('btn-title-settings', () => openOverlay('settings'));
  click('btn-title-controls', () => openOverlay('controls'));
  click('btn-title-journal', () => openOverlay('journal'));
  click('btn-title-fs', toggleFullscreen);

  click('btn-resume', resumeGame);
  click('btn-restart', retryLevel);
  click('btn-pause-settings', () => openOverlay('settings'));
  click('btn-pause-controls', () => openOverlay('controls'));
  click('btn-pause-journal', () => openOverlay('journal'));
  click('btn-title', returnToTitle);
  click('btn-pause-fs', toggleFullscreen);

  click('btn-settings-back', closeTopOverlay);
  click('btn-controls-back', closeTopOverlay);
  click('btn-journal-back', closeTopOverlay);
  click('btn-close-note', closeNote);

  click('btn-retry', retryLevel);
  click('btn-go-title', returnToTitle);
  click('btn-play-again', () => startRun(0));
  click('btn-vic-title', returnToTitle);

  if (!fullscreenSupported) {
    $('btn-title-fs').hidden = true;
    $('btn-pause-fs').hidden = true;
  }
  bindSettingsUI();
}
