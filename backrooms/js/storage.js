// One persisted save: settings, per-level best times, run statistics, the lore journal and the
// tutorial flag. Every access is wrapped in try/catch because localStorage can throw (private
// mode, disabled storage, quota). Older saves from "The Backrooms: Descent" and the standalone
// Level 0 game are read once for migration and never modified.
import { DEFAULT_SETTINGS, STORAGE_KEYS, QUALITY, MODES, LEVELS, ALL_NOTE_IDS } from './config.js';

function readJson(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

const clamp = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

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

// ---- live objects (mutated in place so every module sees the same data) ----------------------
export const settings = detectDefaults();
// { best: { survival: {0: seconds, ...}, ... }, fullRun: { survival: seconds }, runs, deaths, clears, escapes }
export const progress = { best: {}, fullRun: {}, runs: 0, deaths: 0, clears: 0, escapes: 0 };
export const journal = new Set();       // note ids ever collected
export const meta = { tutorialDone: false };

function persist() {
  try {
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({
      v: 1, settings, progress, journal: Array.from(journal), tutorialDone: meta.tutorialDone
    }));
  } catch (err) {
    /* storage unavailable: nothing will persist, the game still runs */
  }
}

function applySettings(saved) {
  if (!isObj(saved)) return;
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
  settings.compass = bool(saved.compass, d.compass);
  settings.minimap = bool(saved.minimap, d.minimap);
  settings.mode = MODES[saved.mode] ? saved.mode : d.mode;
  settings.startLevel = LEVELS[saved.startLevel] ? saved.startLevel : d.startLevel;
}

function applyProgress(saved) {
  if (!isObj(saved)) return;
  const cleanTimes = (src) => {
    const out = {};
    if (!isObj(src)) return out;
    for (const mode of Object.keys(MODES)) {
      if (!isObj(src[mode])) continue;
      out[mode] = {};
      for (const idx of Object.keys(src[mode])) {
        const t = src[mode][idx];
        if (LEVELS[idx] && typeof t === 'number' && Number.isFinite(t) && t > 0) out[mode][idx] = t;
      }
    }
    return out;
  };
  progress.best = cleanTimes(saved.best);
  progress.fullRun = {};
  if (isObj(saved.fullRun)) {
    for (const mode of Object.keys(MODES)) {
      const t = saved.fullRun[mode];
      if (typeof t === 'number' && Number.isFinite(t) && t > 0) progress.fullRun[mode] = t;
    }
  }
  progress.runs = clamp(saved.runs, 0, 1e9, 0);
  progress.deaths = clamp(saved.deaths, 0, 1e9, 0);
  progress.clears = clamp(saved.clears, 0, 1e9, 0);
  progress.escapes = clamp(saved.escapes, 0, 1e9, 0);
}

function applyJournal(ids) {
  if (!Array.isArray(ids)) return;
  ids.forEach((id) => { if (typeof id === 'string' && ALL_NOTE_IDS.has(id)) journal.add(id); });
}

function migrateLegacy() {
  // "The Backrooms: Descent"
  applySettings(readJson(STORAGE_KEYS.legacyDescentSettings));
  applyProgress(readJson(STORAGE_KEYS.legacyDescentProgress));

  // Standalone "Level 0": journal, tutorial flag and best escape times
  const l0 = readJson(STORAGE_KEYS.legacyLevel0);
  if (isObj(l0)) {
    applyJournal(l0.journal);
    meta.tutorialDone = Boolean(l0.tutorialDone);
    const times = isObj(l0.stats) && isObj(l0.stats.bestTimes) ? l0.stats.bestTimes : {};
    const keyToMode = { 'survival-standard': 'survival', 'survival-nightmare': 'nightmare', explore: 'explore' };
    for (const key of Object.keys(keyToMode)) {
      const t = times[key];
      if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0) continue;
      const mode = keyToMode[key];
      progress.best[mode] = progress.best[mode] || {};
      const prev = progress.best[mode][0];
      if (typeof prev !== 'number' || t < prev) progress.best[mode][0] = Math.round(t * 10) / 10;
    }
  }
}

export function loadSave() {
  const saved = readJson(STORAGE_KEYS.save);
  if (isObj(saved)) {
    applySettings(saved.settings);
    applyProgress(saved.progress);
    applyJournal(saved.journal);
    meta.tutorialDone = bool(saved.tutorialDone, false);
  } else {
    migrateLegacy();
  }
}

// ---- settings --------------------------------------------------------------------------------
export function saveSettings() { persist(); }

/** Restores defaults but keeps the title-screen choices (game mode and starting level). */
export function resetSettings() {
  const { mode, startLevel } = settings;
  Object.assign(settings, detectDefaults(), { mode, startLevel });
  persist();
}

// ---- progress --------------------------------------------------------------------------------
export function getBest(mode, levelIdx) {
  const t = progress.best[mode] && progress.best[mode][levelIdx];
  return typeof t === 'number' ? t : null;
}

export function recordRunStart() {
  progress.runs++;
  persist();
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
  persist();
  return { best: getBest(mode, levelIdx), isNewBest };
}

export function recordEscape(mode, seconds) {
  const prev = progress.fullRun[mode];
  const isNewBest = typeof prev !== 'number' || seconds < prev;
  if (isNewBest) progress.fullRun[mode] = Math.round(seconds * 10) / 10;
  progress.escapes++;
  persist();
  return { best: progress.fullRun[mode], isNewBest };
}

export function recordDeath() {
  progress.deaths++;
  persist();
}

// ---- journal / tutorial ------------------------------------------------------------------------
/** Adds a note to the persistent journal. Returns true when it was not collected before. */
export function addJournalNote(id) {
  if (journal.has(id)) return false;
  journal.add(id);
  persist();
  return true;
}

export function markTutorialDone() {
  if (meta.tutorialDone) return;
  meta.tutorialDone = true;
  persist();
}
