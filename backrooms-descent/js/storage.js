// Persistence for settings and per-level progress. Every access is wrapped in try/catch
// because localStorage can throw (private mode, disabled storage, quota).
import { DEFAULT_SETTINGS, STORAGE_KEYS, QUALITY, MODES, LEVELS } from './config.js';

function readJson(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    /* storage unavailable: settings simply will not persist */
  }
}

const clamp = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

function detectDefaults() {
  const defaults = { ...DEFAULT_SETTINGS };
  try {
    if (window.matchMedia('(pointer: coarse)').matches) defaults.quality = 'low';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      defaults.headBob = false;
      defaults.screenShake = false;
      defaults.vhsIntensity = 0.3;
    }
  } catch (err) { /* matchMedia unavailable */ }
  return defaults;
}

export const settings = detectDefaults();

export function loadSettings() {
  const saved = readJson(STORAGE_KEYS.settings);
  if (!saved || typeof saved !== 'object') return settings;
  const d = detectDefaults();
  settings.masterVolume = clamp(saved.masterVolume, 0, 1, d.masterVolume);
  settings.musicVolume = clamp(saved.musicVolume, 0, 1, d.musicVolume);
  settings.sfxVolume = clamp(saved.sfxVolume, 0, 1, d.sfxVolume);
  settings.sensitivity = clamp(saved.sensitivity, 0.3, 2.4, d.sensitivity);
  settings.fov = clamp(saved.fov, 65, 95, d.fov);
  settings.invertY = bool(saved.invertY, d.invertY);
  settings.headBob = bool(saved.headBob, d.headBob);
  settings.screenShake = bool(saved.screenShake, d.screenShake);
  settings.vhsEnabled = bool(saved.vhsEnabled, d.vhsEnabled);
  settings.vhsIntensity = clamp(saved.vhsIntensity, 0, 1, d.vhsIntensity);
  settings.quality = QUALITY[saved.quality] ? saved.quality : d.quality;
  settings.brightness = clamp(saved.brightness, 0.6, 1.6, d.brightness);
  settings.captions = bool(saved.captions, d.captions);
  settings.mode = MODES[saved.mode] ? saved.mode : d.mode;
  settings.startLevel = LEVELS[saved.startLevel] ? saved.startLevel : d.startLevel;
  return settings;
}

export function saveSettings() {
  writeJson(STORAGE_KEYS.settings, settings);
}

export function resetSettings() {
  Object.assign(settings, detectDefaults());
  saveSettings();
}

// ---- progress -------------------------------------------------------------
// { best: { survival: {0: seconds, ...}, ... }, fullRun: { survival: seconds }, deaths: n, clears: n, escapes: n }
export const progress = { best: {}, fullRun: {}, deaths: 0, clears: 0, escapes: 0 };

export function loadProgress() {
  const saved = readJson(STORAGE_KEYS.progress);
  if (saved && typeof saved === 'object') {
    progress.best = saved.best && typeof saved.best === 'object' ? saved.best : {};
    progress.fullRun = saved.fullRun && typeof saved.fullRun === 'object' ? saved.fullRun : {};
    progress.deaths = clamp(saved.deaths, 0, 1e9, 0);
    progress.clears = clamp(saved.clears, 0, 1e9, 0);
    progress.escapes = clamp(saved.escapes, 0, 1e9, 0);
  }
  return progress;
}

export function getBest(mode, levelIdx) {
  const t = progress.best[mode] && progress.best[mode][levelIdx];
  return typeof t === 'number' ? t : null;
}

/** Records a cleared level. Returns { best, isNewBest }. */
export function recordLevelClear(mode, levelIdx, seconds) {
  const prev = getBest(mode, levelIdx);
  const isNewBest = prev === null || seconds < prev;
  if (isNewBest) {
    progress.best[mode] = progress.best[mode] || {};
    progress.best[mode][levelIdx] = Math.round(seconds * 10) / 10;
  }
  progress.clears++;
  writeJson(STORAGE_KEYS.progress, progress);
  return { best: getBest(mode, levelIdx), isNewBest };
}

export function recordEscape(mode, seconds) {
  const prev = progress.fullRun[mode];
  const isNewBest = typeof prev !== 'number' || seconds < prev;
  if (isNewBest) progress.fullRun[mode] = Math.round(seconds * 10) / 10;
  progress.escapes++;
  writeJson(STORAGE_KEYS.progress, progress);
  return { best: progress.fullRun[mode], isNewBest };
}

export function recordDeath() {
  progress.deaths++;
  writeJson(STORAGE_KEYS.progress, progress);
}
