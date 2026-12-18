// Applies user settings to the live renderer, audio, HUD and input layers.

import { QUALITY } from './config.js';
import { settings, world } from './state.js';
import { saved, persist } from './storage.js';
import { sound } from './audio.js';
import { initLightPool } from './lighting.js';
import { applyVhsQuality } from './vhs.js';
import { applyHudSettings } from './hud.js';
import { refreshTouchMode } from './input.js';

export function saveSettings() {
  saved.settings = { ...settings };
  persist();
}

// Sizes the renderer and camera, honouring the quality tier's pixel-ratio cap.
export function resizeRenderer() {
  const { renderer, camera } = world;
  if (!renderer) return;
  const cap = QUALITY[settings.quality].pixelRatio;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
}

export function applyQuality() {
  resizeRenderer();
  if (world.scene) initLightPool();
  applyVhsQuality();
}

export function applySettings() {
  const { camera, renderer } = world;
  if (camera) {
    camera.fov = settings.fov;
    camera.updateProjectionMatrix();
  }
  if (renderer) renderer.toneMappingExposure = 1.05 * settings.brightness;
  sound.applyVolumes();
  applyHudSettings();
  refreshTouchMode();
}
