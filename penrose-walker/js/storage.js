// Persistent save data (settings + progress). Every access is wrapped in
// try/catch so private-mode browsers and blocked storage never break the game.

import { STORAGE_KEY, LEGACY_STORAGE_KEY, DEFAULT_SETTINGS, QUALITY_PRESETS } from './config.js';

const MAX_RIFT_SLOTS = 200;

export function defaultSave() {
  const prefersReduced = typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    version: 2,
    settings: { ...DEFAULT_SETTINGS, reducedMotion: prefersReduced },
    tutorialDone: false,
    campaign: {},               // levelIndex -> { stars, bestSteps, bestTime }
    endless: { best: 0, depth: 1 },
    rift: { sealed: 0, slots: [] }
  };
}

const clamp01 = (v, fallback) => (typeof v === 'number' && isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const posInt = (v, fallback = 0) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

function sanitize(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;

  const s = raw.settings || {};
  const d = base.settings;
  base.settings = {
    master: clamp01(s.master, d.master),
    music: clamp01(s.music, d.music),
    sfx: clamp01(s.sfx, d.sfx),
    muted: bool(s.muted, d.muted),
    quality: s.quality in QUALITY_PRESETS ? s.quality : d.quality,
    reducedMotion: bool(s.reducedMotion, d.reducedMotion),
    colorBlind: bool(s.colorBlind, d.colorBlind),
    autoAlign: bool(s.autoAlign, d.autoAlign),
    haptics: bool(s.haptics, d.haptics)
  };
  base.tutorialDone = bool(raw.tutorialDone, false);

  if (raw.campaign && typeof raw.campaign === 'object') {
    for (const [key, entry] of Object.entries(raw.campaign)) {
      if (!/^\d+$/.test(key) || !entry || typeof entry !== 'object') continue;
      base.campaign[key] = {
        stars: Math.min(3, Math.max(1, posInt(entry.stars, 1))),
        bestSteps: posInt(entry.bestSteps, 0) || null,
        bestTime: Number.isFinite(entry.bestTime) && entry.bestTime > 0 ? entry.bestTime : null
      };
    }
  }
  if (raw.endless) {
    base.endless.best = posInt(raw.endless.best);
    base.endless.depth = Math.max(1, posInt(raw.endless.depth, 1));
  }
  if (raw.rift) {
    base.rift.sealed = posInt(raw.rift.sealed);
    if (Array.isArray(raw.rift.slots)) {
      base.rift.slots = raw.rift.slots.filter(Number.isFinite).slice(-MAX_RIFT_SLOTS);
    }
  }
  return base;
}

/** Carries progress over from the first (single-file) release if present. */
function migrateLegacy() {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const old = JSON.parse(raw);
    const save = defaultSave();
    for (const idx of old.campaignCleared || []) {
      if (Number.isInteger(idx) && idx >= 0) save.campaign[idx] = { stars: 1, bestSteps: null, bestTime: null };
    }
    save.endless.best = posInt(old.endlessBest);
    save.rift.sealed = posInt(old.timedCleared);
    return sanitize(save);
  } catch (err) {
    return null;
  }
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return sanitize(JSON.parse(raw));
  } catch (err) {
    return defaultSave();
  }
  return migrateLegacy() || defaultSave();
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch (err) {
    // Storage may be full or blocked; progress simply will not persist.
  }
}

export function clearProgress(save) {
  const fresh = defaultSave();
  save.tutorialDone = false;
  save.campaign = fresh.campaign;
  save.endless = fresh.endless;
  save.rift = fresh.rift;
  persistSave(save);
}
