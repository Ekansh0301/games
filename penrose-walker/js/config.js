// Shared constants and tunables.

export const STORAGE_KEY = 'penrose-walker:v2';
export const LEGACY_STORAGE_KEY = 'penrose_walker_legacy_v1';

/** Camera azimuths (degrees) at which an optical seam can lock flush. */
export const CANONICAL_ANGLES = [45, 135, 225, 315];

export const SNAP_WINDOW_DEG = 7;     // magnetic snap range when you release a drag
export const LOCK_TOLERANCE_DEG = 1.8; // how close to the exact angle a seam counts as locked
export const RIFT_INTERVAL_MS = 5 * 60 * 1000;

export const SWITCH_ANIM_SECONDS = 1.35;
export const MAX_FRAME_DT = 0.05;

export const QUALITY_PRESETS = {
  low:    { dprCap: 1,   glow: false, stars: 40,  motes: 0,  nebula: false },
  medium: { dprCap: 1.5, glow: true,  stars: 70,  motes: 28, nebula: true },
  high:   { dprCap: 2,   glow: true,  stars: 110, motes: 64, nebula: true }
};

export const DEFAULT_SETTINGS = {
  master: 0.8,
  music: 0.5,
  sfx: 0.9,
  muted: false,
  quality: 'high',
  reducedMotion: false,
  colorBlind: false,
  autoAlign: false,
  haptics: true
};

export const MODE_LABELS = {
  campaign: 'Campaign',
  endless: 'Endless',
  rift: 'Rift'
};
