// DOM layer: HUD, menus, overlays, settings, toasts, tutorial hints and the
// result screen. Talks to the game through its public methods and events.

import { MODE_LABELS, RIFT_INTERVAL_MS } from './config.js';
import { clearProgress } from './storage.js';
import { getCurrentRiftSlot, riftWorldNumber } from './level/generator.js';

const $ = (id) => document.getElementById(id);

const TUTORIAL_TEXT = [
  'Drag anywhere on the scene (or press A / D) to rotate the view.',
  'Keep turning until the dial diamond locks at 45°. The gap in the path closes.',
  'Seam locked! Tap the platform across the gap to walk over.',
  'Climb the stairs and reach the glowing core.'
];

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function starString(n) {
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

export class UI {
  constructor(game, audio) {
    this.game = game;
    this.audio = audio;
    this.el = {
      hud: $('hud'),
      badge: $('hud-badge'),
      title: $('hud-title'),
      subtitle: $('hud-subtitle'),
      mode: $('hud-mode'),
      steps: $('hud-steps'),
      time: $('hud-time'),
      best: $('hud-best'),
      seamPill: $('seam-pill'),
      compassDock: $('compass-dock'),
      toast: $('toast'),
      status: $('sr-status'),
      tutorial: $('tutorial'),
      tutorialText: $('tutorial-text'),
      riftAlert: $('rift-alert'),
      riftAlertText: $('rift-alert-text'),
      soundOn: $('icon-sound-on'),
      soundOff: $('icon-sound-off'),
      soundBtn: $('btn-sound'),
      fullscreenBtn: $('btn-fullscreen')
    };

    this.stack = [];            // open screens, top is last
    this.focusMemory = new Map();
    this.toastTimer = 0;
    this.starTimers = [];
    this.cache = {};
    this.latestRiftSlot = getCurrentRiftSlot();
    this.confirmResetTimer = 0;

    document.querySelectorAll('.screen').forEach((el) => el.setAttribute('inert', ''));
    this.bindActions();
    this.bindSettings();
    this.bindHud();
    this.bindGameEvents();
    this.applyDisplaySettings();
    this.refreshTitle();
    this.setBase('screen-title');
  }

  /* ------------------------------ screens ------------------------------- */

  screenEl(id) {
    return $(id);
  }

  showScreen(id) {
    const el = this.screenEl(id);
    el.classList.add('visible');
    el.removeAttribute('inert');
    const target = el.querySelector('[data-autofocus]') || el.querySelector(FOCUSABLE);
    if (target) setTimeout(() => target.focus({ preventScroll: true }), 30);
  }

  hideScreen(id) {
    const el = this.screenEl(id);
    el.classList.remove('visible');
    el.setAttribute('inert', '');
  }

  /** Replace the whole stack with one base screen (or none). */
  setBase(id) {
    for (const open of this.stack) this.hideScreen(open);
    this.stack = [];
    if (id) {
      this.stack.push(id);
      this.showScreen(id);
    }
    this.syncHud();
  }

  open(id) {
    const below = this.stack[this.stack.length - 1];
    if (below) {
      this.focusMemory.set(below, document.activeElement);
      this.hideScreen(below);
    }
    if (id === 'screen-levels') this.buildLevelGrid();
    if (id === 'screen-settings') this.syncSettingsForm();
    if (id === 'screen-pause') this.fillPause();
    this.stack.push(id);
    this.showScreen(id);
    this.audio.playUiTick();
  }

  /** Close the top overlay and reveal the one below. */
  close() {
    if (this.stack.length === 0) return;
    const top = this.stack.pop();
    this.hideScreen(top);
    const below = this.stack[this.stack.length - 1];
    if (below) {
      if (below === 'screen-levels') this.buildLevelGrid();
      this.screenEl(below).classList.add('visible');
      this.screenEl(below).removeAttribute('inert');
      const remembered = this.focusMemory.get(below);
      const el = remembered && document.contains(remembered) ? remembered : this.screenEl(below).querySelector(FOCUSABLE);
      if (el) setTimeout(() => el.focus({ preventScroll: true }), 30);
    }
    this.audio.playUiTick(0.8);
  }

  get topScreen() {
    return this.stack[this.stack.length - 1] || null;
  }

  syncHud() {
    const inGame = this.game.phase !== 'menu';
    this.el.hud.hidden = !inGame;
    document.body.classList.toggle('in-game', inGame);
  }

  /** Esc / P / Backspace behaviour. Returns true if the key was used. */
  handleBack() {
    const top = this.topScreen;
    if (top === 'screen-pause') { this.game.resume(); return true; }
    if (top === 'screen-complete' || top === 'screen-title') return false;
    if (top) { this.close(); return true; }
    if (this.game.phase === 'playing') { this.game.pause(); return true; }
    return false;
  }

  showHelp() {
    if (this.topScreen === 'screen-help' || this.topScreen === 'screen-complete') return;
    if (this.game.phase === 'playing') this.game.pause();
    this.open('screen-help');
  }

  trapFocus(e) {
    const top = this.topScreen;
    if (!top || e.key !== 'Tab') return;
    const nodes = Array.from(this.screenEl(top).querySelectorAll(FOCUSABLE)).filter((n) => n.offsetParent !== null);
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!this.screenEl(top).contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  }

  /* ------------------------------ actions ------------------------------- */

  bindActions() {
    const g = this.game;
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      this.audio.unlock();
      const action = btn.dataset.action;
      switch (action) {
        case 'play': this.startCampaign(g.suggestedCampaignIndex()); break;
        case 'levels': this.open('screen-levels'); break;
        case 'endless': g.startEndless(); break;
        case 'rift': g.startRift(); break;
        case 'help': this.open('screen-help'); break;
        case 'settings': this.open('screen-settings'); break;
        case 'close': this.close(); break;
        case 'resume': g.resume(); break;
        case 'restart': this.restartLevel(); break;
        case 'quit': g.goToMenu(); break;
        case 'fullscreen': this.toggleFullscreen(); break;
        case 'retry': g.restart(); break;
        case 'next': g.advance(); break;
        case 'replay-tutorial':
          g.save.tutorialDone = false;
          g.persist();
          this.toast('Tips will show on level I. Tap <b>Play</b> to see them.', 3000);
          this.close();
          break;
        case 'reset-progress': this.confirmReset(btn); break;
        default: break;
      }
    });

    $('level-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-level]');
      if (!card) return;
      this.audio.unlock();
      this.startCampaign(Number(card.dataset.level));
    });

    document.querySelectorAll('.settings-form').forEach((f) => f.addEventListener('submit', (e) => e.preventDefault()));
  }

  startCampaign(index) {
    this.game.startCampaign(index);
  }

  restartLevel() {
    this.game.restart();
    this.toast('Level restarted.', 1600);
  }

  confirmReset(btn) {
    if (btn.dataset.armed === '1') {
      clearProgress(this.game.save);
      btn.dataset.armed = '';
      btn.textContent = 'Reset progress';
      clearTimeout(this.confirmResetTimer);
      this.refreshTitle();
      this.toast('Progress cleared. Settings were kept.', 2600);
      return;
    }
    btn.dataset.armed = '1';
    btn.textContent = 'Tap again to erase all progress';
    clearTimeout(this.confirmResetTimer);
    this.confirmResetTimer = setTimeout(() => {
      btn.dataset.armed = '';
      btn.textContent = 'Reset progress';
    }, 4000);
  }

  /* ------------------------------- HUD ---------------------------------- */

  bindHud() {
    const g = this.game;
    const click = (id, fn) => $(id).addEventListener('click', () => { this.audio.unlock(); fn(); });
    click('btn-pause', () => g.pause());
    click('btn-hint', () => g.showHint());
    click('btn-restart', () => this.restartLevel());
    click('btn-sound', () => this.toggleMute());
    click('btn-help', () => this.showHelp());
    click('btn-fullscreen', () => this.toggleFullscreen());
    click('btn-rot-left', () => g.stepSnap90(-1));
    click('btn-rot-right', () => g.stepSnap90(1));
    click('btn-enter-rift', () => {
      this.el.riftAlert.hidden = true;
      g.startRift();
    });
    click('btn-dismiss-rift', () => { this.el.riftAlert.hidden = true; });
    click('btn-skip-tutorial', () => {
      g.save.tutorialDone = true;
      g.persist();
      this.el.tutorial.hidden = true;
    });

    if (document.fullscreenEnabled) {
      this.el.fullscreenBtn.hidden = false;
      $('btn-pause-fullscreen').hidden = false;
      document.addEventListener('fullscreenchange', () => {
        const on = !!document.fullscreenElement;
        this.el.fullscreenBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Enter full screen');
      });
    }
  }

  toggleFullscreen() {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  toggleMute() {
    const s = this.game.settings;
    s.muted = !s.muted;
    this.game.applySettings();
    this.game.persist();
    this.syncSoundButton();
    this.announce(s.muted ? 'Sound off' : 'Sound on');
  }

  syncSoundButton() {
    const muted = this.game.settings.muted;
    this.el.soundOn.hidden = muted;
    this.el.soundOff.hidden = !muted;
    this.el.soundBtn.setAttribute('aria-pressed', String(muted));
    this.el.soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  /* ----------------------------- game events ---------------------------- */

  bindGameEvents() {
    const g = this.game;
    g.events.on('phase', (phase) => this.onPhase(phase));
    g.events.on('levelLoaded', () => this.onLevelLoaded());
    g.events.on('toast', ({ html, ms }) => this.toast(html, ms));
    g.events.on('complete', (result) => this.showResult(result));
    g.events.on('settings', () => this.applyDisplaySettings());
    g.events.on('seamLocked', () => this.vibrate(18));
    g.events.on('switchTriggered', () => this.vibrate([30, 40, 30]));
    g.events.on('victory', () => this.vibrate([40, 50, 40, 50, 90]));
  }

  onPhase(phase) {
    if (phase === 'menu') {
      this.refreshTitle();
      this.setBase('screen-title');
    } else if (phase === 'playing') {
      this.setBase(null);
    } else if (phase === 'paused') {
      this.setBase('screen-pause');
      this.fillPause();
    } else if (phase === 'complete') {
      // result screen is opened by the 'complete' event
    }
    this.syncHud();
  }

  onLevelLoaded() {
    const g = this.game;
    this.cache = {};
    this.el.badge.textContent = g.level.badge;
    this.el.title.textContent = g.level.title;
    this.el.subtitle.textContent = g.level.subtitle;
    this.el.mode.textContent = MODE_LABELS[g.mode];
    this.el.best.hidden = true;
    if (g.mode === 'endless') {
      this.el.best.hidden = false;
      this.el.best.textContent = `Best depth ${g.save.endless.best}`;
    } else if (g.mode === 'rift') {
      this.el.best.hidden = false;
      this.el.best.textContent = `Rifts sealed ${g.save.rift.sealed}`;
    } else {
      const entry = g.save.campaign[String(g.campaignIndex)];
      if (entry && entry.bestSteps) {
        this.el.best.hidden = false;
        this.el.best.textContent = `Best ${entry.bestSteps} steps · ${starString(entry.stars)}`;
      }
    }
    this.el.toast.classList.remove('visible');
    this.announce(`${g.level.title}. ${g.level.subtitle}`);
  }

  vibrate(pattern) {
    if (!this.game.settings.haptics || !navigator.vibrate) return;
    // Browsers reject vibration until the page has seen a tap or key press.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    try { navigator.vibrate(pattern); } catch (err) { /* unsupported */ }
  }

  /* ------------------------------- toasts ------------------------------- */

  toast(html, ms = 3200) {
    const t = this.el.toast;
    t.innerHTML = html;
    t.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('visible'), ms);
    this.announce(t.textContent);
  }

  announce(text) {
    this.el.status.textContent = '';
    // Re-set on the next tick so repeated messages are announced again.
    setTimeout(() => { this.el.status.textContent = text; }, 40);
  }

  /* ------------------------------- result ------------------------------- */

  showResult(result) {
    const g = this.game;
    this.starTimers.forEach(clearTimeout);
    this.starTimers = [];

    const eyebrow = result.mode === 'campaign'
      ? `Level ${result.badge} complete`
      : result.mode === 'endless' ? `Depth ${result.depth} cleared` : 'Rift sealed';
    $('complete-eyebrow').textContent = eyebrow;
    $('complete-title').textContent = result.title;
    $('complete-quote').textContent = result.quote || '';
    $('stat-steps').textContent = String(result.steps);
    $('stat-par').textContent = result.par ? `(par ${result.par})` : '';
    $('stat-time').textContent = formatTime(result.time);
    $('stat-seams').textContent = String(result.seams);

    const notes = [];
    if (result.newBestStars) notes.push('New best rating!');
    if (result.newBestSteps) notes.push('Fewest steps yet!');
    if (result.newBestTime) notes.push('Fastest time yet!');
    if (result.hintsUsed) notes.push(`${result.hintsUsed} hint${result.hintsUsed > 1 ? 's' : ''} used (max ★★)`);
    if (result.mode === 'campaign') notes.push(`${result.cleared} / ${result.total} levels cleared`);
    if (result.mode === 'endless') notes.push(`Best depth ${result.best.depth}`);
    if (result.mode === 'rift') notes.push(`${result.best.sealed} rift${result.best.sealed === 1 ? '' : 's'} sealed`);
    const note = $('complete-note');
    note.textContent = notes.join(' · ');
    note.hidden = notes.length === 0;

    const next = $('btn-next');
    if (result.mode === 'campaign') next.textContent = result.isLast ? 'Try Endless' : 'Next level';
    else if (result.mode === 'endless') next.textContent = `Depth ${result.depth + 1}`;
    else next.textContent = 'Try Endless';
    document.querySelector('#screen-complete [data-action="levels"]').hidden = result.mode !== 'campaign';

    const starsEl = $('complete-stars');
    starsEl.setAttribute('aria-label', `${result.stars} of 3 stars`);
    const spans = starsEl.querySelectorAll('.star');
    spans.forEach((s) => s.classList.remove('lit'));
    spans.forEach((s, i) => {
      if (i >= result.stars) return;
      const delay = g.reducedMotion ? 0 : 450 + i * 380;
      this.starTimers.push(setTimeout(() => {
        s.classList.add('lit');
        this.audio.playStar(i);
      }, delay));
    });

    this.setBase('screen-complete');
    this.announce(`${eyebrow}. ${result.stars} of 3 stars. ${result.steps} steps.`);
  }

  /* ----------------------------- title / pause -------------------------- */

  refreshTitle() {
    const g = this.game;
    const cleared = Object.keys(g.save.campaign).length;
    const total = g.campaignLevels.length;
    const stars = Object.values(g.save.campaign).reduce((n, e) => n + e.stars, 0);
    $('btn-play').textContent = cleared === 0 ? 'Play' : cleared >= total ? 'Play again' : `Continue · Level ${g.campaignLevels[g.suggestedCampaignIndex()].badge}`;
    $('title-progress').textContent = cleared === 0
      ? 'Eight handcrafted levels, plus endless and rift modes.'
      : `${cleared} / ${total} levels · ${stars} / ${total * 3} stars`;
    $('title-endless-note').textContent = g.save.endless.best ? `best D${g.save.endless.best}` : '';
    this.updateRiftCountdown(true);
  }

  fillPause() {
    const g = this.game;
    if (g.level) $('pause-level').textContent = `${g.level.badge}. ${g.level.title}`;
  }

  buildLevelGrid() {
    const g = this.game;
    const grid = $('level-grid');
    const suggested = g.suggestedCampaignIndex();
    const frag = document.createDocumentFragment();
    g.campaignLevels.forEach((lvl, i) => {
      const entry = g.save.campaign[String(i)];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card-btn' + (entry ? ' cleared' : '') + (i === suggested && !entry ? ' suggested' : '');
      card.dataset.level = String(i);
      const stars = entry ? entry.stars : 0;
      card.setAttribute('aria-label',
        `Level ${lvl.badge}, ${lvl.title}. ${entry ? `${stars} of 3 stars, best ${entry.bestSteps} steps` : 'Not completed'}.`);

      const badge = document.createElement('span');
      badge.className = 'lc-badge';
      badge.textContent = lvl.badge;
      const name = document.createElement('span');
      name.className = 'lc-name';
      name.textContent = lvl.title;
      const starsEl = document.createElement('span');
      starsEl.className = 'lc-stars';
      starsEl.setAttribute('aria-hidden', 'true');
      starsEl.textContent = starString(stars);
      const stat = document.createElement('span');
      stat.className = 'lc-stat';
      stat.textContent = entry
        ? `${entry.bestSteps} steps · ${formatTime(entry.bestTime || 0)}`
        : i === suggested ? 'Up next' : `Par ${lvl.par}`;
      card.append(badge, name, starsEl, stat);
      frag.appendChild(card);
    });
    grid.replaceChildren(frag);

    const cleared = Object.keys(g.save.campaign).length;
    const stars = Object.values(g.save.campaign).reduce((n, e) => n + e.stars, 0);
    $('levels-summary').textContent = `${cleared} / ${g.campaignLevels.length} cleared · ${stars} / ${g.campaignLevels.length * 3} stars`;
    $('levels-endless-note').textContent = g.save.endless.best ? `Best depth ${g.save.endless.best}` : 'Levels that keep getting harder';
    $('levels-rift-note').textContent = `${g.save.rift.sealed} sealed · next in ${this.riftCountdownText()}`;
  }

  /* ------------------------------ rift timer ---------------------------- */

  riftCountdownText() {
    const remaining = RIFT_INTERVAL_MS - (Date.now() % RIFT_INTERVAL_MS);
    return formatTime(remaining / 1000);
  }

  updateRiftCountdown(force) {
    const text = this.riftCountdownText();
    if (!force && text === this.cache.rift) return;
    this.cache.rift = text;
    $('title-rift-note').textContent = `next ${text}`;
    if (this.topScreen === 'screen-levels') $('levels-rift-note').textContent = `${this.game.save.rift.sealed} sealed · next in ${text}`;

    const slot = getCurrentRiftSlot();
    if (slot > this.latestRiftSlot) {
      this.latestRiftSlot = slot;
      if (this.game.phase !== 'menu') {
        this.el.riftAlertText.textContent = `A new rift opened: World ${riftWorldNumber(slot)}.`;
        this.el.riftAlert.hidden = false;
        this.audio.playSeamLock();
      }
    }
  }

  /* ------------------------------ settings ------------------------------ */

  bindSettings() {
    const g = this.game;
    const form = $('screen-settings');
    form.querySelectorAll('[data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      const commit = () => { g.persist(); };
      if (input.type === 'range') {
        input.addEventListener('input', () => {
          g.settings[key] = Number(input.value) / 100;
          input.nextElementSibling.textContent = `${input.value}%`;
          g.applySettings();
        });
        input.addEventListener('change', commit);
      } else if (input.type === 'checkbox') {
        input.addEventListener('change', () => {
          g.settings[key] = input.checked;
          g.applySettings();
          commit();
          this.syncSoundButton();
        });
      } else {
        input.addEventListener('change', () => {
          g.settings[key] = input.value;
          g.applySettings();
          commit();
        });
      }
    });
  }

  syncSettingsForm() {
    const s = this.game.settings;
    $('screen-settings').querySelectorAll('[data-setting]').forEach((input) => {
      const value = s[input.dataset.setting];
      if (input.type === 'range') {
        input.value = String(Math.round(value * 100));
        input.nextElementSibling.textContent = `${input.value}%`;
      } else if (input.type === 'checkbox') {
        input.checked = !!value;
      } else {
        input.value = value;
      }
    });
  }

  applyDisplaySettings() {
    const s = this.game.settings;
    document.body.classList.toggle('cb', s.colorBlind);
    document.body.classList.toggle('reduce-motion', s.reducedMotion);
    this.syncSoundButton();
  }

  /* ---------------------------- per-frame update ------------------------ */

  update() {
    const g = this.game;
    this.updateRiftCountdown(false);
    if (g.phase === 'menu') return;

    const c = this.cache;
    if (c.steps !== g.steps) {
      c.steps = g.steps;
      this.el.steps.textContent = `Steps ${g.steps}${g.level.par ? ` / par ${g.level.par}` : ''}`;
    }
    const secs = Math.floor(g.levelTime);
    if (c.secs !== secs) {
      c.secs = secs;
      this.el.time.textContent = formatTime(secs);
    }

    const aligned = g.activeOpticalIds.size > 0;
    if (c.aligned !== aligned) {
      c.aligned = aligned;
      this.el.seamPill.classList.toggle('active', aligned);
      this.el.compassDock.classList.toggle('aligned', aligned);
    }
    if (c.walking !== g.walking) {
      c.walking = g.walking;
      this.el.compassDock.classList.toggle('locked', g.walking);
    }

    this.updateTutorial();
  }

  updateTutorial() {
    const g = this.game;
    const active = g.mode === 'campaign' && g.campaignIndex === 0 && !g.save.tutorialDone &&
      g.phase === 'playing' && !g.levelWon;
    let stage = -1;
    if (active) {
      stage = g.seams > 0 ? 3 : g.activeOpticalIds.size > 0 ? 2 : g.rotationTravel > 12 ? 1 : 0;
    }
    if (this.cache.tutorialStage === stage) return;
    this.cache.tutorialStage = stage;
    if (stage < 0) {
      this.el.tutorial.hidden = true;
    } else {
      this.el.tutorial.hidden = false;
      this.el.tutorialText.textContent = TUTORIAL_TEXT[stage];
    }
  }
}
