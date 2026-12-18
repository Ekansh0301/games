// Keyboard, mouse (pointer lock with drag fallback), touch controls and focus/visibility handling.
import { game, gfx, player, input, STATE } from './state.js';
import { settings } from './storage.js';
import { sound } from './audio.js';
import { syncChrome } from './hud.js';
import { requestLock, resetInput } from './platform.js';
import {
  pauseGame, resumeGame, closeNote, handleInteract, toggleFlashlight, toggleEmf, toggleCrouch, retryLevel
} from './game.js';
import { closeTopOverlay } from './menus.js';

const MAX_PITCH = Math.PI * 0.46;
const LOOK_RAD_PER_PX = 0.0022;
const TOUCH_LOOK_RAD_PER_PX = 0.0052;
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

function applyLook(dx, dy, radPerPx) {
  player.yaw -= dx * radPerPx * settings.sensitivity;
  const dir = settings.invertY ? -1 : 1;
  player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, player.pitch - dy * radPerPx * settings.sensitivity * dir));
}

function onKeyDown(e) {
  input.keys[e.code] = true;
  sound.init();

  if (game.state === STATE.PLAYING && GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return; // toggles must not auto-repeat while a key is held

  if (e.code === 'Escape') {
    if (closeTopOverlay()) { e.preventDefault(); return; }
    if (game.state === STATE.NOTE) closeNote();
    else if (game.state === STATE.PLAYING) pauseGame();
    else if (game.state === STATE.PAUSED) resumeGame();
    return;
  }

  switch (game.state) {
    case STATE.NOTE:
      if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); closeNote(); }
      break;
    case STATE.PLAYING:
      if (e.code === 'KeyF') toggleFlashlight();
      else if (e.code === 'KeyE') handleInteract();
      else if (e.code === 'KeyQ') toggleEmf();
      else if (e.code === 'KeyC') toggleCrouch();
      else if (e.code === 'KeyP') pauseGame();
      break;
    case STATE.PAUSED:
      if (e.code === 'KeyP') resumeGame();
      break;
    case STATE.GAMEOVER:
      if (e.code === 'KeyR') retryLevel();
      break;
    default:
  }
}

function bindKeyboardAndMouse() {
  const canvas = gfx.renderer.domElement;
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (e) => { input.keys[e.code] = false; });

  // Losing focus (alt-tab, another window, hidden tab): drop held keys, pause, silence the audio
  const onFocusLost = () => {
    resetInput();
    if (game.state === STATE.PLAYING) pauseGame();
    sound.suspend();
  };
  window.addEventListener('blur', onFocusLost);
  window.addEventListener('focus', () => { if (!document.hidden) sound.resume(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) onFocusLost();
    else sound.resume();
  });

  // Losing the pointer lock (Esc is swallowed by the browser while locked) must pause the game,
  // otherwise it would keep running with no visible cursor.
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    const wasLocked = input.pointerLocked;
    input.pointerLocked = locked;
    if (wasLocked && !locked && game.state === STATE.PLAYING) pauseGame();
  });
  document.addEventListener('pointerlockerror', () => { input.pointerLocked = false; });

  canvas.addEventListener('mousedown', (e) => {
    sound.init();
    if (game.state !== STATE.PLAYING || game.isTouch || e.button !== 0) return;
    if (!input.pointerLocked) {
      requestLock();
      input.dragging = true;
      input.dragX = e.clientX;
      input.dragY = e.clientY;
    }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mouseup', () => { input.dragging = false; });

  document.addEventListener('mousemove', (e) => {
    if (game.state !== STATE.PLAYING) return;
    if (input.pointerLocked) {
      // Some browsers emit one giant bogus delta when the lock engages; ignore it
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      applyLook(e.movementX, e.movementY, LOOK_RAD_PER_PX);
    } else if (input.dragging) {
      const dx = e.clientX - input.dragX, dy = e.clientY - input.dragY;
      input.dragX = e.clientX; input.dragY = e.clientY;
      applyLook(dx, dy, LOOK_RAD_PER_PX * 1.4);
    }
  });

  // Switch between mouse and touch layouts on the fly (hybrid laptops, tablets with keyboards)
  window.addEventListener('pointerdown', (e) => {
    const touch = e.pointerType === 'touch';
    if (touch !== game.isTouch && (e.pointerType === 'touch' || e.pointerType === 'mouse')) {
      game.isTouch = touch;
      syncChrome();
    }
  }, { passive: true });
}

function bindTouch() {
  const joy = document.getElementById('joy-zone');
  const knob = document.getElementById('joy-knob');
  const look = document.getElementById('look-zone');
  let joyId = null;

  const updateJoy = (t) => {
    const r = joy.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, maxR = r.width * 0.42;
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.moveX = dx / maxR;
    input.moveY = dy / maxR;
  };
  const endJoy = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) { joyId = null; input.moveX = 0; input.moveY = 0; knob.style.transform = ''; }
    }
  };
  joy.addEventListener('touchstart', (e) => {
    e.preventDefault(); sound.init();
    if (joyId === null) { joyId = e.changedTouches[0].identifier; updateJoy(e.changedTouches[0]); }
  }, { passive: false });
  joy.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === joyId) updateJoy(t);
  }, { passive: false });
  joy.addEventListener('touchend', endJoy);
  joy.addEventListener('touchcancel', endJoy);

  look.addEventListener('touchstart', (e) => {
    e.preventDefault(); sound.init();
    if (input.lookTouchId === null) {
      const t = e.changedTouches[0];
      input.lookTouchId = t.identifier; input.lookX = t.clientX; input.lookY = t.clientY;
    }
  }, { passive: false });
  look.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === input.lookTouchId && game.state === STATE.PLAYING) {
        applyLook(t.clientX - input.lookX, t.clientY - input.lookY, TOUCH_LOOK_RAD_PER_PX);
        input.lookX = t.clientX; input.lookY = t.clientY;
      }
    }
  }, { passive: false });
  const endLook = (e) => {
    for (const t of e.changedTouches) if (t.identifier === input.lookTouchId) input.lookTouchId = null;
  };
  look.addEventListener('touchend', endLook);
  look.addEventListener('touchcancel', endLook);

  const toggleButton = (id, key) => {
    const btn = document.getElementById(id);
    btn.addEventListener('click', () => {
      input[key] = !input[key];
      btn.classList.toggle('active', input[key]);
      btn.setAttribute('aria-pressed', String(input[key]));
    });
  };
  toggleButton('mob-sprint', 'sprint');
  toggleButton('mob-crouch', 'crouch');

  document.getElementById('mob-use').addEventListener('click', handleInteract);
  document.getElementById('mob-pause').addEventListener('click', pauseGame);
  document.getElementById('mob-light').addEventListener('click', toggleFlashlight);
  document.getElementById('mob-emf').addEventListener('click', toggleEmf);
}

export function bindInput() {
  bindKeyboardAndMouse();
  bindTouch();
}
