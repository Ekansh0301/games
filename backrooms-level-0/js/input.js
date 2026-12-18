// Keyboard, mouse (pointer lock + drag fallback), touch and focus handling.

import { STATE } from './config.js';
import { settings, game, player, input } from './state.js';
import { dom } from './dom.js';
import { sound } from './audio.js';

let actions = null;
const TOUCH_LOOK_SENS = 0.0052;
const MOUSE_SENS = 0.0021;
const MAX_PITCH = Math.PI * 0.46;

// ---- touch mode detection ----
let touchSeen = false;   // a real touch event arrived (hybrid devices)

function detectTouch() {
  if (settings.touchControls === 'on') return true;
  if (settings.touchControls === 'off') return false;
  if (touchSeen) return true;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  return coarse || ((navigator.maxTouchPoints || 0) > 0 && !fine);
}

export function refreshTouchMode() {
  input.isTouch = detectTouch();
  dom.body.classList.toggle('touch-mode', input.isTouch);
  if (!input.isTouch) resetTouchState();
}

// Shows the on-screen controls only while actually playing on touch.
let controlsShown = null;
export function syncMobileControls() {
  const show = input.isTouch && game.state === STATE.PLAYING;
  if (show !== controlsShown) {
    dom.mobileControls.style.display = show ? 'block' : 'none';
    controlsShown = show;
  }
}

export function resetTouchState() {
  const t = input.touch;
  t.moveX = 0; t.moveY = 0; t.lookId = null; t.sprint = false; t.crouch = false;
  const knob = document.getElementById('joy-knob');
  if (knob) knob.style.transform = 'translate(0, 0)';
  for (const id of ['mob-sprint', 'mob-crouch']) {
    const b = document.getElementById(id);
    if (b) { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); }
  }
}

// Forget every held key / touch (focus loss, restart): prevents stuck movement.
export function clearInput() {
  input.keys = {};
  input.dragging = false;
  player.crouchToggle = false;
  resetTouchState();
}

// ---- pointer lock ----
export function requestLock() {
  if (input.isTouch || document.pointerLockElement === dom.canvas) return;
  try {
    const p = dom.canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => { /* lock refused: drag-to-look still works */ });
  } catch (err) {
    // Some browsers throw while the post-Esc cooldown is active.
  }
}

export function exitLock() {
  try {
    if (document.pointerLockElement) document.exitPointerLock();
  } catch (err) { /* ignore */ }
}

function applyLook(dx, dy, sens) {
  player.yaw -= dx * sens;
  const dir = settings.invertY ? -1 : 1;
  player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, player.pitch - dy * dir * sens));
}

export function initInput(a) {
  actions = a;
  refreshTouchMode();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });
  window.addEventListener('blur', onFocusLost);
  document.addEventListener('visibilitychange', () => { if (document.hidden) onFocusLost(); });
  window.addEventListener('resize', () => actions.resize());
  window.matchMedia && window.matchMedia('(pointer: coarse)').addEventListener?.('change', refreshTouchMode);

  document.addEventListener('pointerlockchange', () => {
    input.locked = document.pointerLockElement === dom.canvas;
    if (!input.locked) {
      input.dragging = false;
      if (game.state === STATE.PLAYING && !input.isTouch) actions.pause();
    }
  });
  document.addEventListener('pointerlockerror', () => { input.locked = false; });

  document.addEventListener('mousemove', (e) => {
    if (game.state !== STATE.PLAYING || input.isTouch) return;
    if (input.locked || (input.dragging && (e.buttons & 1))) {
      applyLook(e.movementX || 0, e.movementY || 0, MOUSE_SENS * settings.sensitivity);
    }
  });
  dom.canvas.addEventListener('mousedown', (e) => {
    sound.init();
    if (game.state === STATE.PLAYING && !input.isTouch && !input.locked && e.button === 0) {
      input.dragging = true;
      requestLock();
    }
  });
  window.addEventListener('mouseup', () => { input.dragging = false; });

  // First touch anywhere switches to touch controls (hybrid devices)
  window.addEventListener('touchstart', () => {
    if (!touchSeen) {
      touchSeen = true;
      refreshTouchMode();
    }
    sound.init();
  }, { passive: true, once: false });

  bindTouchControls();
}

function onFocusLost() {
  clearInput();
  sound.suspend();
  if (game.state === STATE.PLAYING) actions.pause();
}

function onKeyDown(e) {
  sound.init();
  const tag = (e.target && e.target.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  if (e.repeat && e.code !== 'ArrowUp' && e.code !== 'ArrowDown') {
    input.keys[e.code] = true;
    return;
  }
  input.keys[e.code] = true;

  switch (game.state) {
    case STATE.PLAYING:
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.code === 'KeyF') actions.toggleLight();
      else if (e.code === 'KeyE') actions.interact();
      else if (e.code === 'KeyQ') actions.emf();
      else if (e.code === 'KeyC') player.crouchToggle = !player.crouchToggle;
      else if (e.code === 'KeyP' || e.code === 'Escape') actions.pause();
      break;
    case STATE.NOTE:
      if (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space') {
        e.preventDefault();
        actions.closeNote();
      }
      break;
    case STATE.PAUSED:
      if (e.code === 'KeyP' || e.code === 'Escape') actions.escapeMenu();
      break;
    case STATE.TITLE:
      if (e.code === 'Escape') actions.escapeMenu();
      break;
    case STATE.GAMEOVER:
    case STATE.VICTORY:
      if (e.code === 'KeyR' && !typing) actions.retry();
      else if (e.code === 'Enter' && !typing && !(document.activeElement && document.activeElement.tagName === 'BUTTON')) actions.retry();
      break;
    default:
      break;
  }
}

// ---- touch controls: virtual stick, look area and buttons (Pointer Events, multi-touch safe) ----
function bindTouchControls() {
  const joyZone = document.getElementById('joy-zone');
  const joyKnob = document.getElementById('joy-knob');
  const lookZone = document.getElementById('look-zone');
  const t = input.touch;
  let joyId = null;

  const updateJoy = (e) => {
    const rect = joyZone.getBoundingClientRect();
    const maxR = rect.width * 0.42;
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    // Small dead zone so a resting thumb does not creep
    const nx = dx / maxR;
    const ny = dy / maxR;
    t.moveX = Math.abs(nx) < 0.12 ? 0 : nx;
    t.moveY = Math.abs(ny) < 0.12 ? 0 : ny;
  };
  const endJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    t.moveX = 0; t.moveY = 0;
    joyKnob.style.transform = 'translate(0, 0)';
  };
  joyZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.init();
    if (joyId !== null) return;
    joyId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    updateJoy(e);
  });
  joyZone.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) updateJoy(e); });
  joyZone.addEventListener('pointerup', endJoy);
  joyZone.addEventListener('pointercancel', endJoy);
  joyZone.addEventListener('lostpointercapture', endJoy);

  lookZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.init();
    if (t.lookId !== null) return;
    t.lookId = e.pointerId;
    t.lastX = e.clientX;
    t.lastY = e.clientY;
    lookZone.setPointerCapture(e.pointerId);
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== t.lookId || game.state !== STATE.PLAYING) return;
    applyLook(e.clientX - t.lastX, e.clientY - t.lastY, TOUCH_LOOK_SENS * settings.sensitivity);
    t.lastX = e.clientX;
    t.lastY = e.clientY;
  });
  const endLook = (e) => { if (e.pointerId === t.lookId) t.lookId = null; };
  lookZone.addEventListener('pointerup', endLook);
  lookZone.addEventListener('pointercancel', endLook);
  lookZone.addEventListener('lostpointercapture', endLook);

  const press = (id, fn) => {
    document.getElementById(id).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.init();
      fn(e);
    });
  };
  press('mob-interact', () => actions.interact());
  press('mob-emf', () => actions.emf());
  press('mob-light', () => actions.toggleLight());
  press('mob-pause', () => actions.pause());

  const toggle = (id, key) => press(id, () => {
    t[key] = !t[key];
    const b = document.getElementById(id);
    b.classList.toggle('active', t[key]);
    b.setAttribute('aria-pressed', String(t[key]));
  });
  toggle('mob-sprint', 'sprint');
  toggle('mob-crouch', 'crouch');
}

