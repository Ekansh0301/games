// Binds the settings form to the settings object and pushes every change to the engine.
import { QUALITY } from './config.js';
import { gfx } from './state.js';
import { settings, saveSettings, resetSettings } from './storage.js';
import { sound } from './audio.js';
import { setTextureAnisotropy } from './textures.js';
import { setLightQuality } from './environment.js';
import { resizeVhs } from './postfx.js';
import { applyHudSettings } from './hud.js';

const $ = (id) => document.getElementById(id);

// Sliders: UI units are integers; `toUi` / `fromUi` convert to the stored value.
const RANGES = [
  { key: 'masterVolume', input: 'set-master', out: 'out-master', toUi: (v) => Math.round(v * 100), fromUi: (v) => v / 100, fmt: (v) => `${v}%` },
  { key: 'musicVolume', input: 'set-music', out: 'out-music', toUi: (v) => Math.round(v * 100), fromUi: (v) => v / 100, fmt: (v) => `${v}%` },
  { key: 'sfxVolume', input: 'set-sfx', out: 'out-sfx', toUi: (v) => Math.round(v * 100), fromUi: (v) => v / 100, fmt: (v) => `${v}%` },
  { key: 'sensitivity', input: 'set-sens', out: 'out-sens', toUi: (v) => Math.round(v * 10), fromUi: (v) => v / 10, fmt: (v) => `${(v / 10).toFixed(1)}x` },
  { key: 'fov', input: 'set-fov', out: 'out-fov', toUi: (v) => Math.round(v), fromUi: (v) => v, fmt: (v) => `${v}°` },
  { key: 'brightness', input: 'set-bright', out: 'out-bright', toUi: (v) => Math.round(v * 100), fromUi: (v) => v / 100, fmt: (v) => `${v}%` },
  { key: 'vhsIntensity', input: 'set-vhs', out: 'out-vhs', toUi: (v) => Math.round(v * 100), fromUi: (v) => v / 100, fmt: (v) => `${v}%` }
];

const TOGGLES = [
  { key: 'invertY', input: 'set-invert' },
  { key: 'headBob', input: 'set-bob' },
  { key: 'screenShake', input: 'set-shake' },
  { key: 'vhsEnabled', input: 'set-vhs-on' },
  { key: 'captions', input: 'set-captions' },
  { key: 'compass', input: 'set-compass' },
  { key: 'minimap', input: 'set-minimap' }
];

let appliedQuality = null;

/** Renderer size / pixel ratio (called on resize and quality change). */
export function resizeRenderer() {
  const { renderer, camera } = gfx;
  if (!renderer || !camera) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[settings.quality].pixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

/** Pushes the current settings to renderer, camera, lights, audio and post effects. */
export function applySettings() {
  const { renderer, camera } = gfx;
  if (!renderer) return;
  const q = QUALITY[settings.quality];
  renderer.toneMappingExposure = 1.06 * settings.brightness;
  camera.fov = settings.fov;
  camera.far = q.far;
  camera.updateProjectionMatrix();
  sound.setVolumes();
  applyHudSettings();
  if (appliedQuality !== settings.quality) {
    appliedQuality = settings.quality;
    resizeRenderer();
    setTextureAnisotropy(Math.min(q.anisotropy, renderer.capabilities.getMaxAnisotropy()));
    setLightQuality(settings.quality);
    resizeVhs();
  }
}

/** Reflects the settings object into the form controls. */
export function syncSettingsUI() {
  RANGES.forEach((r) => {
    const el = $(r.input);
    const ui = r.toUi(settings[r.key]);
    el.value = String(ui);
    $(r.out).textContent = r.fmt(ui);
  });
  TOGGLES.forEach((t) => { $(t.input).checked = Boolean(settings[t.key]); });
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    const on = btn.dataset.quality === settings.quality;
    btn.classList.toggle('selected', on);
    btn.setAttribute('aria-checked', String(on));
  });
}

export function bindSettingsUI() {
  RANGES.forEach((r) => {
    const el = $(r.input);
    el.addEventListener('input', () => {
      const ui = parseInt(el.value, 10);
      settings[r.key] = r.fromUi(ui);
      $(r.out).textContent = r.fmt(ui);
      applySettings();
    });
    el.addEventListener('change', saveSettings);
  });
  TOGGLES.forEach((t) => {
    $(t.input).addEventListener('change', (e) => {
      settings[t.key] = e.target.checked;
      applySettings();
      saveSettings();
    });
  });
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      settings.quality = btn.dataset.quality;
      syncSettingsUI();
      applySettings();
      saveSettings();
    });
  });
  $('btn-settings-reset').addEventListener('click', () => {
    resetSettings();
    syncSettingsUI();
    applySettings();
  });
}
