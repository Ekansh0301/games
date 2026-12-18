// Browser-integration helpers: pointer lock, fullscreen and input reset.
import { game, gfx, input } from './state.js';

export function requestLock() {
  if (game.isTouch || !gfx.renderer) return;
  try {
    const result = gfx.renderer.domElement.requestPointerLock();
    // Newer browsers return a promise that rejects if the lock is refused (e.g. right after Esc)
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch (err) { /* unsupported: the click-to-look hint covers it */ }
}

export function exitLock() {
  try {
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  } catch (err) { /* ignore */ }
}

/** Clears every held key / touch so nothing stays "stuck" after a blur, pause or level change. */
export function resetInput() {
  for (const k of Object.keys(input.keys)) input.keys[k] = false;
  input.dragging = false;
  input.moveX = 0; input.moveY = 0;
  input.sprint = false; input.crouch = false;
  input.lookTouchId = null;
  const knob = document.getElementById('joy-knob');
  if (knob) knob.style.transform = '';
  document.querySelectorAll('.mob-btn.active').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.mob-btn[aria-pressed="true"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
}

export const fullscreenSupported = Boolean(
  document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen
);

export function toggleFullscreen() {
  const doc = document;
  const root = doc.documentElement;
  try {
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
    } else {
      const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (err) { /* ignore */ }
}
