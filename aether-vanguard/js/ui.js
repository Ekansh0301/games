// DOM layer: HUD, overlays, settings panel, popups and hints. Contains no game rules.

const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');
const MAX_POPUPS = 10;

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

export class UI {
  /**
   * @param {object} h callbacks: onLaunch, onResume, onRestart, onMenu, onPauseToggle, onMute,
   *   onFullscreen, onSettingChange(key, value), onSettingsReset
   */
  constructor(handlers) {
    this.h = handlers;
    this.cache = Object.create(null);
    this.base = 'start'; // overlay shown when no panel is open
    this.panel = null;
    this.panelOpener = null;
    this.timers = { banner: 0, hint: 0, fx: new Map() };

    this.el = {
      hud: $('hud'),
      score: $('hud-score'),
      best: $('hud-best'),
      comboBadge: $('combo-badge'),
      combo: $('hud-combo'),
      comboBar: $('combo-bar-fill'),
      sector: $('hud-sector'),
      shieldPct: $('hud-shield-pct'),
      shieldFill: $('shield-fill'),
      boostPct: $('hud-boost-pct'),
      boostFill: $('boost-fill'),
      rollRing: $('roll-ring'),
      powerupPill: $('powerup-pill'),
      powerupFill: $('powerup-fill'),
      popups: $('popup-layer'),
      banner: $('sector-banner'),
      bannerTitle: $('sector-banner-title'),
      hint: $('hint'),
      fx: { damage: $('damage-fx'), boost: $('boost-fx'), shield: $('shield-fx'), alert: $('alert-fx') },
      overlays: {
        start: $('start-overlay'),
        pause: $('pause-overlay'),
        gameover: $('gameover-overlay'),
        settings: $('settings-overlay'),
        help: $('help-overlay')
      },
      recordLine: $('record-line'),
      touch: $('touch-controls'),
      btnMute: $('btn-mute'),
      iconOn: $('icon-sound-on'),
      iconOff: $('icon-sound-off'),
      btnPause: $('btn-pause'),
      btnFullscreen: $('btn-fullscreen'),
      fatal: $('fatal-error'),
      fatalMessage: $('fatal-message')
    };

    this._bindButtons();
    this._bindSettings();
    if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) {
      this.el.btnFullscreen.hidden = true;
    }
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------
  _bindButtons() {
    const on = (id, fn) => $(id).addEventListener('click', (e) => {
      fn(e);
    });
    on('btn-launch', () => this.h.onLaunch());
    on('btn-play-again', () => this.h.onLaunch());
    on('btn-resume', () => this.h.onResume());
    on('btn-pause-restart', () => this.h.onRestart());
    on('btn-pause-menu', () => this.h.onMenu());
    on('btn-gameover-menu', () => this.h.onMenu());
    on('btn-title-settings', (e) => this.openPanel('settings', e.currentTarget));
    on('btn-pause-settings', (e) => this.openPanel('settings', e.currentTarget));
    on('btn-title-help', (e) => this.openPanel('help', e.currentTarget));
    on('btn-pause-help', (e) => this.openPanel('help', e.currentTarget));
    on('btn-settings-back', () => this.closePanel());
    on('btn-help-back', () => this.closePanel());
    on('btn-settings-reset', () => this.h.onSettingsReset());

    // HUD buttons must not keep focus, otherwise Space (fire) would re-click them.
    const hudButton = (el, fn) => el.addEventListener('click', () => { fn(); el.blur(); });
    hudButton(this.el.btnPause, () => this.h.onPauseToggle());
    hudButton(this.el.btnMute, () => this.h.onMute());
    hudButton(this.el.btnFullscreen, () => this.h.onFullscreen());
  }

  _bindSettings() {
    const slider = (id, key, outId, scale = 100) => {
      const input = $(id);
      const out = $(outId);
      input.addEventListener('input', () => {
        const value = Number(input.value) / scale;
        out.textContent = `${Math.round(value * 100)}%`;
        this.h.onSettingChange(key, value);
      });
    };
    slider('set-master', 'master', 'out-master');
    slider('set-music', 'music', 'out-music');
    slider('set-sfx', 'sfx', 'out-sfx');
    slider('set-sensitivity', 'sensitivity', 'out-sensitivity');

    const toggle = (id, key) => {
      $(id).addEventListener('change', (e) => this.h.onSettingChange(key, e.target.checked));
    };
    toggle('set-invert', 'invertY');
    toggle('set-shake', 'screenShake');
    toggle('set-reduce', 'reduceMotion');
    $('set-quality').addEventListener('change', (e) => this.h.onSettingChange('quality', e.target.value));
  }

  /** Reflect a settings object in the form controls. */
  renderSettings(s) {
    const setSlider = (id, outId, value) => {
      $(id).value = String(Math.round(value * 100));
      $(outId).textContent = `${Math.round(value * 100)}%`;
    };
    setSlider('set-master', 'out-master', s.master);
    setSlider('set-music', 'out-music', s.music);
    setSlider('set-sfx', 'out-sfx', s.sfx);
    setSlider('set-sensitivity', 'out-sensitivity', s.sensitivity);
    $('set-invert').checked = s.invertY;
    $('set-shake').checked = s.screenShake;
    $('set-reduce').checked = s.reduceMotion;
    $('set-quality').value = s.quality;
    this.setMuted(s.muted);
    document.documentElement.dataset.quality = s.quality;
    document.documentElement.classList.toggle('reduce-motion', s.reduceMotion);
  }

  // ---------------------------------------------------------------------------
  // Overlays
  // ---------------------------------------------------------------------------
  /** Show one of 'start' | 'pause' | 'gameover', or null for none. Closes any open panel. */
  showOverlay(name) {
    this.base = name;
    this.panel = null;
    for (const [key, el] of Object.entries(this.el.overlays)) {
      el.classList.toggle('hidden', key !== name);
    }
    if (name) this._focusFirst(this.el.overlays[name]);
    else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }

  get panelOpen() {
    return this.panel !== null;
  }

  openPanel(name, opener = null) {
    if (this.base) this.el.overlays[this.base].classList.add('hidden');
    this.panel = name;
    this.panelOpener = opener;
    this.el.overlays[name].classList.remove('hidden');
    this._focusFirst(this.el.overlays[name]);
  }

  closePanel() {
    if (!this.panel) return;
    this.el.overlays[this.panel].classList.add('hidden');
    this.panel = null;
    if (this.base) {
      this.el.overlays[this.base].classList.remove('hidden');
      const opener = this.panelOpener;
      if (opener && opener.isConnected) opener.focus();
      else this._focusFirst(this.el.overlays[this.base]);
    }
  }

  _focusFirst(overlay) {
    const target = overlay.querySelector('[data-autofocus]') || overlay.querySelector('button');
    if (target) setTimeout(() => target.focus({ preventScroll: true }), 30);
  }

  setRecords(records) {
    this.el.recordLine.textContent = records.bestScore > 0
      ? `BEST ${records.bestScore.toLocaleString()}  ·  SECTOR ${pad2(records.bestSector)}  ·  ${formatTime(records.bestTime)}`
      : '';
  }

  showFatal(message) {
    this.el.fatalMessage.textContent = message;
    this.el.fatal.classList.add('show');
  }

  setTouch(active) {
    this.el.touch.classList.toggle('active', active);
  }

  showHud(visible) {
    this.el.hud.classList.toggle('visible', visible);
  }

  setMuted(muted) {
    this.el.iconOn.style.display = muted ? 'none' : 'block';
    this.el.iconOff.style.display = muted ? 'block' : 'none';
    this.el.btnMute.setAttribute('aria-pressed', String(muted));
    this.el.btnMute.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  // ---------------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------------
  _text(key, el, value) {
    if (this.cache[key] !== value) {
      this.cache[key] = value;
      el.textContent = value;
    }
  }

  _width(key, el, pct) {
    if (this.cache[key] !== pct) {
      this.cache[key] = pct;
      el.style.width = `${pct}%`;
    }
  }

  _flag(key, el, cls, on) {
    if (this.cache[key] !== on) {
      this.cache[key] = on;
      el.classList.toggle(cls, on);
    }
  }

  /** Refresh HUD from a snapshot. Only touches the DOM for values that changed. */
  updateHud(s) {
    const e = this.el;
    this._text('score', e.score, Math.floor(s.score).toLocaleString());
    this._text('best', e.best, Math.max(s.best, Math.floor(s.score)).toLocaleString());
    this._text('sector', e.sector, `SECTOR ${pad2(s.sector)}`);
    this._text('combo', e.combo, `x${s.combo}`);
    this._flag('comboOff', e.comboBadge, 'inactive', s.combo <= 1);
    this._width('comboBar', e.comboBar, s.combo > 1 ? Math.round(s.comboPct) : 0);

    this._text('shieldPct', e.shieldPct, `${s.shieldPct}%`);
    this._width('shield', e.shieldFill, s.shieldPct);
    this._flag('shieldWarn', e.shieldFill, 'warn', s.shieldPct <= 55 && s.shieldPct > 28);
    this._flag('shieldCrit', e.shieldFill, 'critical', s.shieldPct <= 28);
    this._text('boostPct', e.boostPct, `${s.boostPct}%`);
    this._width('boost', e.boostFill, s.boostPct);
    this._flag('rollCd', e.rollRing, 'cooldown', s.rollCooling);

    this._flag('pu', e.powerupPill, 'active', s.tripleLeftPct > 0);
    if (s.tripleLeftPct > 0) this._width('puFill', e.powerupFill, Math.round(s.tripleLeftPct));
  }

  setAlert(on) {
    this.el.fx.alert.classList.toggle('on', on);
  }

  flash(name, ms = 220) {
    const el = this.el.fx[name];
    el.style.opacity = '1';
    clearTimeout(this.timers.fx.get(name));
    this.timers.fx.set(name, setTimeout(() => { el.style.opacity = '0'; }, ms));
  }

  setFx(name, value) {
    const el = this.el.fx[name];
    const v = String(value);
    if (el.style.opacity !== v) el.style.opacity = v;
  }

  banner(sector) {
    this.el.bannerTitle.textContent = `SECTOR ${pad2(sector)}`;
    this.el.banner.classList.add('show');
    clearTimeout(this.timers.banner);
    this.timers.banner = setTimeout(() => this.el.banner.classList.remove('show'), 2300);
  }

  hideBanner() {
    clearTimeout(this.timers.banner);
    this.el.banner.classList.remove('show');
  }

  hint(text, ms = 3600) {
    this.el.hint.textContent = text;
    this.el.hint.classList.add('show');
    clearTimeout(this.timers.hint);
    this.timers.hint = setTimeout(() => this.el.hint.classList.remove('show'), ms);
  }

  hideHint() {
    clearTimeout(this.timers.hint);
    this.el.hint.classList.remove('show');
  }

  popup(x, y, text, color) {
    const layer = this.el.popups;
    while (layer.childElementCount >= MAX_POPUPS) layer.firstElementChild.remove();
    const el = document.createElement('div');
    el.className = 'score-popup';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${Math.min(Math.max(x, 60), window.innerWidth - 60)}px`;
    el.style.top = `${Math.min(Math.max(y, 70), window.innerHeight - 90)}px`;
    layer.appendChild(el);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 1500); // fallback when animations are disabled
  }

  clearPopups() {
    this.el.popups.textContent = '';
  }

  pulseCombo() {
    const el = this.el.comboBadge;
    el.classList.add('pulse');
    setTimeout(() => el.classList.remove('pulse'), 180);
  }

  // ---------------------------------------------------------------------------
  // Game over
  // ---------------------------------------------------------------------------
  showGameOver(r) {
    $('go-score').textContent = r.score.toLocaleString();
    $('go-best').textContent = r.best.toLocaleString();
    $('go-sector').textContent = pad2(r.sector);
    $('go-time').textContent = formatTime(r.time);
    $('go-kills').textContent = String(r.kills);
    $('go-accuracy').textContent = `${r.accuracy}%`;
    $('go-rings').textContent = String(r.rings);
    $('go-combo').textContent = `x${r.maxCombo}`;
    $('new-record-badge').classList.toggle('hidden', !r.isRecord);
    this.showOverlay('gameover');
  }
}
