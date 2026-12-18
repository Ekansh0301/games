// Tunable constants and defaults. No logic lives here.

export const STORAGE_PREFIX = 'aether_vanguard_';

export const BOUNDS = Object.freeze({ x: 24, y: 13.5 });
export const SECTOR_SECONDS = 28;
export const MAX_DT = 0.05;

export const SHIP = Object.freeze({
  radius: 1.85,
  maxShield: 100,
  maxBoost: 100
});

export const COMBO = Object.freeze({ max: 8, duration: 6.5 });
export const TRIPLE_SHOT_SECONDS = 10;
export const ROLL = Object.freeze({ duration: 0.46, cooldown: 1.15 });

/** Per-quality rendering budget. `particles` scales explosion debris counts. */
export const QUALITY = Object.freeze({
  low: { pixelRatio: 1, stars: 800, streaks: 36, particles: 0.5 },
  medium: { pixelRatio: 1.5, stars: 1400, streaks: 60, particles: 0.8 },
  high: { pixelRatio: 2, stars: 1900, streaks: 85, particles: 1 }
});

export const DEFAULT_SETTINGS = Object.freeze({
  master: 0.8,
  music: 0.5,
  sfx: 0.9,
  muted: false,
  sensitivity: 1,
  invertY: false,
  quality: 'high',
  screenShake: true,
  reduceMotion: false
});
