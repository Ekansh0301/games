// localStorage persistence. Everything is wrapped in try/catch: storage can be
// disabled (private mode, sandboxed iframes) and the game must still run.

import { DEFAULT_SETTINGS, STORAGE_KEY } from './config.js';

const EMPTY_STATS = () => ({ runs: 0, escapes: 0, deaths: 0, bestTimes: {}, totalDistance: 0 });

export const saved = {
  settings: {},
  stats: EMPTY_STATS(),
  journal: [],            // note ids ever collected
  tutorialDone: false
};

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && typeof data === 'object') {
      saved.settings = sanitizeSettings(data.settings);
      saved.stats = { ...EMPTY_STATS(), ...(data.stats || {}) };
      saved.journal = Array.isArray(data.journal) ? data.journal.filter((id) => typeof id === 'string') : [];
      saved.tutorialDone = Boolean(data.tutorialDone);
    }
  } catch (err) {
    // Corrupt or unavailable storage: fall back to defaults.
  }
}

export function persist() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch (err) {
    // Quota exceeded or storage disabled: ignore.
  }
}

// Keep only known keys whose type matches the defaults.
function sanitizeSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof raw[key] === typeof DEFAULT_SETTINGS[key]) out[key] = raw[key];
  }
  return out;
}

export function runKey(settings) {
  return settings.mode === 'explore' ? 'explore' : `survival-${settings.difficulty}`;
}
