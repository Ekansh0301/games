// localStorage access: every call is wrapped so private mode / blocked storage never throws.
import { STORAGE_PREFIX, DEFAULT_SETTINGS, QUALITY } from './config.js';

function read(key) {
  try {
    return localStorage.getItem(STORAGE_PREFIX + key);
  } catch (_) {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, value);
  } catch (_) {
    /* storage unavailable: progress simply is not persisted */
  }
}

function readJson(key) {
  const raw = read(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

const clamp = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

export function loadSettings() {
  const saved = readJson('settings');
  const prefersReduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const d = { ...DEFAULT_SETTINGS, reduceMotion: prefersReduced };
  if (!saved) return d;
  return {
    master: clamp(saved.master, 0, 1, d.master),
    music: clamp(saved.music, 0, 1, d.music),
    sfx: clamp(saved.sfx, 0, 1, d.sfx),
    muted: bool(saved.muted, d.muted),
    sensitivity: clamp(saved.sensitivity, 0.4, 2, d.sensitivity),
    invertY: bool(saved.invertY, d.invertY),
    quality: Object.prototype.hasOwnProperty.call(QUALITY, saved.quality) ? saved.quality : d.quality,
    screenShake: bool(saved.screenShake, d.screenShake),
    reduceMotion: bool(saved.reduceMotion, d.reduceMotion)
  };
}

export function saveSettings(settings) {
  write('settings', JSON.stringify(settings));
}

export function defaultSettings() {
  const prefersReduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { ...DEFAULT_SETTINGS, reduceMotion: prefersReduced };
}

/** Best-run records. Migrates the legacy single "best score" key. */
export function loadRecords() {
  const saved = readJson('records') || {};
  const legacyBest = parseInt(read('best'), 10);
  const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return {
    bestScore: Math.max(num(saved.bestScore), num(legacyBest)),
    bestTime: num(saved.bestTime),
    bestSector: num(saved.bestSector),
    bestCombo: num(saved.bestCombo),
    runs: num(saved.runs)
  };
}

export function saveRecords(records) {
  write('records', JSON.stringify(records));
  write('best', String(records.bestScore)); // keep legacy key in sync
}

export function isTutorialDone() {
  return read('tutorial') === '1';
}

export function markTutorialDone() {
  write('tutorial', '1');
}
