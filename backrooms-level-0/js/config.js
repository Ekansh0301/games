// Static configuration: world dimensions, tuning constants and quality tiers.

export const GRID_SIZE = 31;          // 31x31 interconnected maze grid
export const SPAWN_GX = 15;           // Central spawn hall
export const SPAWN_GZ = 15;
export const CELL_SIZE = 4.2;         // Metres per grid cell
export const WALL_HEIGHT = 3.4;       // Oppressive drop-ceiling height
export const PLAYER_RADIUS = 0.46;
export const EYE_STAND = 1.68;
export const EYE_CROUCH = 1.02;
export const TOTAL_BREAKERS = 5;
export const MAX_DT = 0.05;           // Largest simulated frame step (seconds)
export const MAX_SUBSTEP = 1 / 60;    // Movement is sub-stepped to this size (anti-tunnelling)

export const CELL_WALL = 1;
export const CELL_FLOOR = 0;

export const STATE = {
  TITLE: 'TITLE',
  PLAYING: 'PLAYING',
  NOTE: 'NOTE',
  PAUSED: 'PAUSED',
  JUMPSCARE: 'JUMPSCARE',
  GAMEOVER: 'GAMEOVER',
  VICTORY: 'VICTORY'
};

// Rendering quality tiers. `lights` = pooled dynamic ceiling point lights.
export const QUALITY = {
  low:    { pixelRatio: 1,   lights: 4,  bump: false, vhsRes: [160, 90],  antialias: false },
  medium: { pixelRatio: 1.5, lights: 7,  bump: true,  vhsRes: [240, 135], antialias: true },
  high:   { pixelRatio: 2,   lights: 10, bump: true,  vhsRes: [320, 180], antialias: true }
};

export const DEFAULT_SETTINGS = {
  mode: 'survival',          // 'survival' | 'explore'
  difficulty: 'standard',    // 'standard' | 'nightmare'
  sensitivity: 1.0,
  masterVolume: 0.8,
  musicVolume: 0.8,
  sfxVolume: 0.9,
  fov: 72,
  vhsIntensity: 0.75,
  brightness: 1.0,
  invertY: false,
  headBob: true,
  screenShake: true,
  quality: 'high',
  captions: false,
  compass: false,
  minimap: false,
  touchControls: 'auto'      // 'auto' | 'on' | 'off'
};

// Camcorder timecode origin: 1996-08-14 02:14:38 AM
export const TIMECODE_START_SEC = 2 * 3600 + 14 * 60 + 38;

export const STORAGE_KEY = 'backrooms-level-0:v1';
