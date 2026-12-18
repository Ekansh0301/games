/**
 * Input: pointer (mouse / touch / pen) drag, tap and wheel, plus keyboard.
 * Pointer state is reset whenever the page loses focus or becomes hidden, so
 * a lost pointerup can never leave a drag stuck.
 */
import {
  game, walkToBlock, previewPathTo, clearPreview, rotateWorld, flipGravity,
  stepInDirection, undo, requestHint, restartLevel, startEndless
} from './game.js';
import { anim } from './animation.js';
import { hitTestTile, getPlayerScreenPosition } from './renderer.js';
import { handleBack, toggleFullscreen, toggleMute, openScreen, isOverlayOpen } from './ui.js';
import { sound } from './audio.js';

const ROTATE_DRAG_PX = 56;
const GRAVITY_DRAG_PX = 64;
const TAP_SLOP_MOUSE = 14;
const TAP_SLOP_TOUCH = 22;
const DOUBLE_TAP_MS = 360;

let canvas = null;
let lastTapTime = 0;
let lastWheelTime = 0;
let activePointerId = null;

function resetDrag() {
  anim.drag.active = false;
  anim.drag.consumed = false;
  anim.drag.mode = null;
  anim.dragAngleOffset = 0;
  activePointerId = null;
  canvas.classList.remove('dragging');
}

function updateHover(clientX, clientY) {
  if (game.phase !== 'playing' || anim.drag.active) {
    clearPreview();
    canvas.classList.remove('hover-tile');
    return;
  }
  const idx = hitTestTile(clientX, clientY);
  const reachable = previewPathTo(idx);
  canvas.classList.toggle('hover-tile', reachable);
}

function onPointerDown(e) {
  if (e.button === 2 || game.phase !== 'playing') return;
  sound.unlock();
  if (activePointerId !== null) return; // ignore second finger
  activePointerId = e.pointerId;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
  Object.assign(anim.drag, {
    active: true, startX: e.clientX, startY: e.clientY, currX: e.clientX, currY: e.clientY,
    mode: null, consumed: false
  });
}

function onPointerMove(e) {
  if (game.phase !== 'playing') return;
  if (!anim.drag.active) {
    if (e.pointerType === 'mouse') updateHover(e.clientX, e.clientY);
    return;
  }
  if (e.pointerId !== activePointerId) return;
  const drag = anim.drag;
  drag.currX = e.clientX;
  drag.currY = e.clientY;
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;

  if (!drag.mode && Math.hypot(dx, dy) > 12) {
    drag.mode = Math.abs(dx) >= Math.abs(dy) ? 'horiz' : 'vert';
    canvas.classList.add('dragging');
    clearPreview();
  }
  if (drag.consumed) return;

  if (drag.mode === 'horiz') {
    const clamped = Math.max(-ROTATE_DRAG_PX, Math.min(ROTATE_DRAG_PX, dx));
    anim.dragAngleOffset = (clamped / ROTATE_DRAG_PX) * 0.34;
    if (Math.abs(dx) >= ROTATE_DRAG_PX) {
      drag.consumed = true;
      anim.dragAngleOffset = 0;
      rotateWorld(dx > 0 ? 1 : -1);
    }
  } else if (drag.mode === 'vert' && Math.abs(dy) >= GRAVITY_DRAG_PX) {
    drag.consumed = true;
    flipGravity();
  }
}

function onPointerUp(e) {
  if (!anim.drag.active || e.pointerId !== activePointerId) return;
  const { startX, startY, consumed } = anim.drag;
  const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
  const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
  try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* not captured */ }
  resetDrag();
  if (consumed || game.phase !== 'playing') return;

  if (dist < (touch ? TAP_SLOP_TOUCH : TAP_SLOP_MOUSE)) {
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const player = getPlayerScreenPosition();
    const now = performance.now();

    // Double-tap on the Architect flips gravity
    if (Math.hypot(px - player.sx, py - player.sy) < player.radius * (touch ? 1.3 : 1) && now - lastTapTime < DOUBLE_TAP_MS) {
      lastTapTime = 0;
      flipGravity();
      return;
    }
    lastTapTime = now;

    const idx = hitTestTile(e.clientX, e.clientY, touch ? 30 : 0);
    if (idx !== null) walkToBlock(idx);
  }
}

function onWheel(e) {
  if (game.phase !== 'playing') return;
  e.preventDefault();
  const now = performance.now();
  if (now - lastWheelTime < 240) return;
  const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(delta) > 6) {
    lastWheelTime = now;
    rotateWorld(delta > 0 ? 1 : -1);
  }
}

const KEY_STEPS = {
  w: 'up', arrowup: 'up',
  d: 'right', arrowright: 'right',
  s: 'down', arrowdown: 'down',
  a: 'left', arrowleft: 'left'
};

function onKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target;
  const tag = target && target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
    if (e.key === 'Escape') handleBack();
    return;
  }
  const key = e.key.toLowerCase();

  if (key === 'escape' || (key === 'p' && !e.repeat)) {
    e.preventDefault();
    handleBack();
    return;
  }
  if (key === 'f' && !e.repeat) {
    toggleFullscreen();
    return;
  }
  if (key === 'm' && !e.repeat) {
    toggleMute();
    return;
  }

  // Space / Enter belong to the focused button, if any
  const onButton = tag === 'BUTTON' || tag === 'A';
  if (game.phase !== 'playing' || isOverlayOpen()) return;

  switch (key) {
    case 'q': rotateWorld(-1); return;
    case 'e': rotateWorld(1); return;
    case 'g': flipGravity(); return;
    case ' ':
      if (onButton) return;
      e.preventDefault();
      flipGravity();
      return;
    case 'h': if (!e.repeat) requestHint(); return;
    case 'r': if (!e.repeat) restartLevel(); return;
    case 'z': case 'backspace':
      e.preventDefault();
      undo();
      return;
    case 'n': if (game.mode === 'endless' && !e.repeat) startEndless(true); return;
    case '?': case '/': case 'f1':
      e.preventDefault();
      openScreen('screen-howto');
      return;
    default:
      if (KEY_STEPS[key]) {
        e.preventDefault();
        stepInDirection(KEY_STEPS[key]);
      }
  }
}

export function initInput(canvasElement) {
  canvas = canvasElement;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', resetDrag);
  canvas.addEventListener('lostpointercapture', () => {
    if (anim.drag.active) resetDrag();
  });
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !anim.drag.active) {
      clearPreview();
      canvas.classList.remove('hover-tile');
    }
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (game.phase === 'playing') flipGravity();
  });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('blur', resetDrag);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetDrag();
  });
}
