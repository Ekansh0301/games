/**
 * Persistence: campaign/endless progress and user settings in localStorage.
 * Every access is wrapped in try/catch (private mode, quota, disabled storage).
 */
const PROGRESS_KEY = 'reality-bender:progress:v1';
const SETTINGS_KEY = 'reality-bender:settings:v1';

const systemPrefersReducedMotion =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouchDevice = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export const progress = {
  unlockedLevel: 1,
  stars: {},
  bestMoves: {},
  bestTimes: {},
  lastLevel: 1,
  endlessFloor: 1,
  endlessBest: 1,
  endlessStreak: 0,
  endlessBestStreak: 0,
  tutorialsDone: {}
};

export const settings = {
  masterVolume: 0.8,
  musicVolume: 1,
  sfxVolume: 1,
  muted: false,
  reducedMotion: systemPrefersReducedMotion,
  quality: 'high', // 'high' | 'low'
  onScreenControls: isTouchDevice,
  showTips: true
};

const clamp01 = (v, fallback) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback);

function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    /* storage unavailable: progress simply will not persist */
  }
}

/** Keep only well-formed { "<levelId>": positive number } entries. */
function cleanNumberMap(map, maxValue = Infinity) {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  for (const key of Object.keys(map)) {
    const v = Number(map[key]);
    if (Number.isFinite(v) && v > 0) out[key] = Math.min(maxValue, v);
  }
  return out;
}

export function loadProgress(levelCount) {
  const p = readJSON(PROGRESS_KEY);
  if (!p) return;
  const int = (v, min, max = Infinity) => Math.max(min, Math.min(max, Math.floor(Number(v)) || min));
  progress.unlockedLevel = int(p.unlockedLevel, 1, levelCount);
  progress.stars = cleanNumberMap(p.stars, 3);
  progress.bestMoves = cleanNumberMap(p.bestMoves);
  progress.bestTimes = cleanNumberMap(p.bestTimes);
  progress.lastLevel = int(p.lastLevel || progress.unlockedLevel, 1, levelCount);
  progress.endlessFloor = int(p.endlessFloor, 1);
  progress.endlessBest = int(p.endlessBest, 1);
  progress.endlessStreak = int(p.endlessStreak, 0);
  progress.endlessBestStreak = int(p.endlessBestStreak, 0);
  progress.tutorialsDone = p.tutorialsDone && typeof p.tutorialsDone === 'object' ? { ...p.tutorialsDone } : {};
}

export function saveProgress() {
  writeJSON(PROGRESS_KEY, progress);
}

export function resetProgress() {
  progress.unlockedLevel = 1;
  progress.stars = {};
  progress.bestMoves = {};
  progress.bestTimes = {};
  progress.lastLevel = 1;
  progress.endlessFloor = 1;
  progress.endlessBest = 1;
  progress.endlessStreak = 0;
  progress.endlessBestStreak = 0;
  progress.tutorialsDone = {};
  saveProgress();
}

export function loadSettings() {
  const s = readJSON(SETTINGS_KEY);
  if (!s) return;
  settings.masterVolume = clamp01(s.masterVolume, settings.masterVolume);
  settings.musicVolume = clamp01(s.musicVolume, settings.musicVolume);
  settings.sfxVolume = clamp01(s.sfxVolume, settings.sfxVolume);
  settings.muted = Boolean(s.muted);
  if (typeof s.reducedMotion === 'boolean') settings.reducedMotion = s.reducedMotion;
  if (s.quality === 'low' || s.quality === 'high') settings.quality = s.quality;
  if (typeof s.onScreenControls === 'boolean') settings.onScreenControls = s.onScreenControls;
  if (typeof s.showTips === 'boolean') settings.showTips = s.showTips;
}

export function saveSettings() {
  writeJSON(SETTINGS_KEY, settings);
}
