// Camcorder HUD: bars, objective box, EMF scanner, compass, toasts and audio captions.
import { TIMECODE_START_SEC } from './config.js';
import { game, player, STATE } from './state.js';
import { settings } from './storage.js';
import { sound } from './audio.js';
import { drawMinimap } from './minimap.js';

const $ = (id) => document.getElementById(id);

export const dom = {
  hud: $('hud'),
  mobileControls: $('mobile-controls'),
  time: $('hud-time'),
  levelBadge: $('hud-level-badge'),
  objective: $('hud-objective'),
  hint: $('hud-hint'),
  minimap: $('minimap'),
  battPct: $('hud-batt-pct'),
  battFill: $('hud-batt-fill'),
  battShell: $('hud-batt-shell'),
  lightsOut: $('lightsout-banner'),
  lockHint: $('click-lock-hint'),
  stealth: $('hud-stealth'),
  staminaFill: $('stamina-fill'),
  staminaTxt: $('stamina-txt'),
  sanityFill: $('sanity-fill'),
  sanityTxt: $('sanity-txt'),
  emfBox: $('emf-box'),
  emfArrow: $('emf-arrow'),
  emfLeds: Array.from(document.querySelectorAll('#emf-leds .emf-led')),
  emfText: $('emf-text'),
  crosshair: $('crosshair'),
  prompt: $('interact-prompt'),
  toast: $('toast'),
  captions: $('captions'),
  threat: $('threat'),
  threatArrow: $('threat-arrow'),
  compass: $('hud-compass'),
  compassArrow: $('compass-arrow'),
  compassText: $('compass-text'),
  mobUse: $('mob-use')
};

// ---- tiny write-through caches so unchanged values never touch the DOM ----------
// (separate maps: one element can have both its text and a style property managed here)
const textCache = new WeakMap();
const styleCache = new WeakMap();
function setText(el, text) {
  if (textCache.get(el) !== text) { textCache.set(el, text); el.textContent = text; }
}
function setStyle(el, prop, value) {
  let c = styleCache.get(el);
  if (!c) { c = {}; styleCache.set(el, c); }
  if (c[prop] !== value) { c[prop] = value; el.style[prop] = value; }
}
function setClass(el, cls, on) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

export function formatTime(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  return String(m).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0');
}

// ---- toast ------------------------------------------------------------------------
let toastTimer = 0;
export function showToast(msg, seconds = 3.2) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('visible');
  toastTimer = seconds;
}

export function hideToast() {
  toastTimer = 0;
  dom.toast.classList.remove('visible');
}

// ---- captions (accessibility): short descriptions of key audio cues ---------------
const captionCooldown = {};
let captionTimer = 0;
export function caption(tag, text, seconds = 2.6, cooldown = 3.5) {
  if (!settings.captions) return;
  const now = performance.now() / 1000;
  if (captionCooldown[tag] && now - captionCooldown[tag] < cooldown) return;
  captionCooldown[tag] = now;
  dom.captions.textContent = `[${text}]`;
  dom.captions.classList.add('visible');
  captionTimer = seconds;
}

/** Hides the interaction prompt (used whenever the player is not in direct control). */
export function clearPrompt() {
  dom.crosshair.classList.remove('active');
  dom.prompt.classList.remove('visible');
  dom.mobUse.classList.remove('ready');
}

/** Applies the HUD-related settings (minimap visibility). */
export function applyHudSettings() {
  dom.minimap.classList.toggle('on', settings.minimap);
  if (!settings.captions) { captionTimer = 0; dom.captions.classList.remove('visible'); }
}

export function resetHudTransient() {
  hideToast();
  captionTimer = 0;
  dom.captions.classList.remove('visible');
  dom.threat.classList.remove('visible');
  dom.lightsOut.style.display = 'none';
}

/** Shows/hides HUD and touch controls to match the current game state. */
export function syncChrome() {
  const s = game.state;
  const hudOn = s === STATE.PLAYING || s === STATE.NOTE || s === STATE.PAUSED;
  dom.hud.style.display = hudOn ? 'block' : 'none';
  if (s !== STATE.PLAYING) clearPrompt();
  dom.mobileControls.style.display = (game.isTouch && s === STATE.PLAYING) ? 'block' : 'none';
  document.body.classList.toggle('touch-mode', game.isTouch);
}

export function setLevelBadge(text) {
  dom.levelBadge.textContent = text;
}

const bearingTarget = { x: 0, z: 0, tag: '', valid: false };

function findObjectiveTarget() {
  bearingTarget.valid = false;
  if (game.objectivesDone >= game.objectivesTotal && game.exitObj) {
    bearingTarget.x = game.exitObj.worldPos.x; bearingTarget.z = game.exitObj.worldPos.z;
    bearingTarget.tag = 'EXIT'; bearingTarget.valid = true;
    return;
  }
  let bestD = Infinity;
  for (let i = 0; i < game.interactables.length; i++) {
    const it = game.interactables[i];
    if (it.type === 'objective' && !it.done) {
      const d = Math.hypot(it.worldPos.x - player.pos.x, it.worldPos.z - player.pos.z);
      if (d < bestD) {
        bestD = d;
        bearingTarget.x = it.worldPos.x; bearingTarget.z = it.worldPos.z;
        bearingTarget.tag = 'OBJ'; bearingTarget.valid = true;
      }
    }
  }
}

function arrowToward(x, z) {
  // Player forward is (-sin yaw, -cos yaw); yaw of a direction (dx,dz) is atan2(-dx,-dz).
  const targetYaw = Math.atan2(-(x - player.pos.x), -(z - player.pos.z));
  return player.yaw - targetYaw; // CSS rotates clockwise
}

/**
 * @param {number} dt
 * @param {{dist:number, state:string, yaw:number|null, active:boolean}} threat entity info
 */
export function updateHud(dt, threat) {
  const cfg = game.levelCfg;
  const mode = settings.mode;

  // 1998 camcorder timestamp
  const sec = Math.floor(TIMECODE_START_SEC + game.runTime);
  const h24 = Math.floor((sec / 3600) % 24);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  setText(dom.time, `1996-08-14 ${String(h12).padStart(2, '0')}:${String(Math.floor((sec / 60) % 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')} ${h24 >= 12 ? 'PM' : 'AM'}`);

  // objective
  const ready = game.objectivesDone >= game.objectivesTotal;
  setText(dom.objective, ready ? `${cfg.exitName} OPEN!` : `${game.objectivesDone} / ${game.objectivesTotal} ${cfg.objName}`);
  setClass(dom.objective, 'ready', ready);

  // EMF hint line under the objective box
  let hint = '';
  if (!player.emfOn) {
    const key = game.isTouch ? 'EMF SCANNER' : '[Q] EMF';
    hint = ready ? `${key} TO LOCATE THE EXIT` : `${key} TO LOCATE THE NEXT ${cfg.objSingular}`;
  }
  setText(dom.hint, hint);

  // battery / stamina / sanity
  const bp = Math.ceil(player.battery);
  setText(dom.battPct, bp + '%');
  setStyle(dom.battFill, 'width', bp + '%');
  setStyle(dom.battFill, 'backgroundColor', bp < 20 ? '#ff4a42' : (bp < 45 ? '#e8ba4c' : '#ece29e'));
  setClass(dom.battShell, 'low', bp < 20 && player.battery > 0);

  const st = Math.round(player.stamina);
  setStyle(dom.staminaFill, 'width', st + '%');
  setText(dom.staminaTxt, player.exhausted ? 'WINDED' : st + '%');
  setStyle(dom.staminaFill, 'backgroundColor', player.exhausted ? '#ff6a5e' : '#dfd386');

  const sa = Math.round(player.sanity);
  setStyle(dom.sanityFill, 'width', sa + '%');
  setText(dom.sanityTxt, sa + '%');
  setStyle(dom.sanityFill, 'backgroundColor', sa < 35 ? '#ff544e' : '#7dd9c8');

  // stealth state
  let stealth = '', stealthColor = '';
  if (player.crouching && !player.flashlightOn) { stealth = '[CROUCHED // LIGHT OFF — CONCEALED]'; stealthColor = '#7eff9e'; }
  else if (player.crouching) { stealth = '[CROUCHING — QUIET]'; stealthColor = '#e6db88'; }
  else if (player.sprinting) { stealth = '[SPRINTING — LOUD]'; stealthColor = '#ff8478'; }
  else if (player.exhausted) { stealth = '[OUT OF BREATH — RECOVERING]'; stealthColor = '#ff8478'; }
  setText(dom.stealth, stealth);
  if (stealthColor) setStyle(dom.stealth, 'color', stealthColor);

  setStyle(dom.lockHint, 'display', (!game.isTouch && !document.pointerLockElement && game.state === STATE.PLAYING) ? 'block' : 'none');

  // threat indicator (telegraphs where the entity is while it hunts or is very close)
  const chasing = threat.state === 'HUNT' || threat.state === 'NOTICE';
  const showThreat = threat.active && mode !== 'explore' && threat.yaw !== null && (chasing || threat.dist < 9);
  setClass(dom.threat, 'visible', showThreat);
  setClass(dom.threat, 'hunting', showThreat && chasing);
  if (showThreat) setStyle(dom.threatArrow, 'transform', `rotate(${(player.yaw - threat.yaw).toFixed(3)}rad)`);

  // compass: guides to the exit once it is unlocked; with the setting on it always points
  // at the nearest objective (or the exit)
  findObjectiveTarget();
  const showCompass = Boolean(game.exitObj) && bearingTarget.valid && (ready || settings.compass);
  setClass(dom.compass, 'visible', showCompass);
  if (showCompass) {
    setStyle(dom.compassArrow, 'transform', `rotate(${arrowToward(bearingTarget.x, bearingTarget.z).toFixed(3)}rad)`);
    const label = bearingTarget.tag === 'EXIT' ? 'EXIT' : cfg.objSingular;
    setText(dom.compassText, `${label} ${Math.round(Math.hypot(bearingTarget.x - player.pos.x, bearingTarget.z - player.pos.z))}m`);
  }
  drawMinimap(dt);

  updateEmf(dt, threat);

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) dom.toast.classList.remove('visible');
  }
  if (captionTimer > 0) {
    captionTimer -= dt;
    if (captionTimer <= 0) dom.captions.classList.remove('visible');
  }
}

function updateEmf(dt, threat) {
  const haywire = settings.mode !== 'explore' && threat.active && threat.dist <= 12;
  if (!player.emfOn) {
    setClass(dom.emfBox, 'on', false);
    setClass(dom.emfBox, 'haywire', false);
    setStyle(dom.emfArrow, 'transform', 'rotate(0deg)');
    dom.emfLeds.forEach((l) => setClass(l, 'lit', false));
    setText(dom.emfText, 'EMF: [Q] OFF');
    return;
  }
  if (haywire) {
    setClass(dom.emfBox, 'on', false);
    setClass(dom.emfBox, 'haywire', true);
    dom.emfArrow.style.transform = `rotate(${(Math.random() - 0.5) * 6.28}rad)`;
    setText(dom.emfText, 'EMF: ERR // 99.9mG');
    dom.emfLeds.forEach((led) => {
      led.className = 'emf-led' + (Math.random() < 0.8 ? ' lit red' : '');
    });
    player.emfBeepTimer -= dt;
    if (player.emfBeepTimer <= 0) {
      player.emfBeepTimer = 0.16;
      sound.playEmfBeep(true, 5);
    }
    return;
  }
  setClass(dom.emfBox, 'haywire', false);
  setClass(dom.emfBox, 'on', true);
  findObjectiveTarget();
  if (!bearingTarget.valid) { setText(dom.emfText, 'EMF: NO SIGNAL'); return; }
  const dist = Math.round(Math.hypot(bearingTarget.x - player.pos.x, bearingTarget.z - player.pos.z));
  setStyle(dom.emfArrow, 'transform', `rotate(${arrowToward(bearingTarget.x, bearingTarget.z).toFixed(3)}rad)`);
  setText(dom.emfText, `${bearingTarget.tag}: ${dist}m`);
  const bars = Math.max(1, Math.min(5, Math.ceil((1 - Math.min(dist, 65) / 65) * 5)));
  dom.emfLeds.forEach((led, idx) => {
    const cls = 'emf-led' + (idx < bars ? (bars >= 4 ? ' lit mid' : ' lit') : '');
    if (led.className !== cls) led.className = cls;
  });
  player.emfBeepTimer -= dt;
  if (player.emfBeepTimer <= 0) {
    player.emfBeepTimer = Math.max(0.32, 1.65 - bars * 0.26);
    sound.playEmfBeep(false, bars);
  }
}

/** Highlights the EMF scanner as a gentle hint when the player seems lost. */
export function pulseEmfHint(on) {
  setClass(dom.emfBox, 'hint', on);
}
