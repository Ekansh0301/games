// Static configuration: world constants, quality tiers, level definitions, defaults.

import { LORE } from './lore.js';

export const MAX_GRID_SIZE = 31;    // largest level grid; path-finding buffers are sized for it
export const CELL_SIZE = 4.2;       // metres per tile
export const PLAYER_RADIUS = 0.45;
export const EYE_STAND = 1.68;
export const EYE_CROUCH = 1.02;
export const MAX_POOL_LIGHTS = 10;  // upper bound of pooled dynamic point lights
export const MAX_FRAME_DT = 0.05;   // clamp so a lag spike never teleports anything
export const SPAWN_GRACE_SECONDS = 12; // default: the entity is dormant right after a level starts
export const TRANSITION_SECONDS = 2.5;
export const HINT_AFTER_SECONDS = 110; // stuck-assist: remind about the EMF scanner

export const CELL = { FLOOR: 0, WALL: 1 };

export const STORAGE_KEYS = {
  save: 'backrooms:save:v1',
  // Older builds: read once for migration, never written
  legacyDescentSettings: 'backrooms-descent:settings:v1',
  legacyDescentProgress: 'backrooms-descent:progress:v1',
  legacyLevel0: 'backrooms-level-0:v1'
};

// Quality tiers. `lights` caps the pooled point lights; `pixelRatio` caps devicePixelRatio.
export const QUALITY = {
  low:    { label: 'LOW',    pixelRatio: 1,   lights: 4,  far: 36, anisotropy: 1, vhsWidth: 160, vhsEvery: 3, bump: false, antialias: false },
  medium: { label: 'MEDIUM', pixelRatio: 1.5, lights: 7,  far: 46, anisotropy: 4, vhsWidth: 240, vhsEvery: 2, bump: true, antialias: true },
  high:   { label: 'HIGH',   pixelRatio: 2,   lights: 10, far: 52, anisotropy: 8, vhsWidth: 320, vhsEvery: 2, bump: true, antialias: true }
};

export const MODES = {
  survival:  { label: 'SURVIVAL',  speedMul: 1.0,  sightRange: 17, hearSprint: 13.5, giveUp: 4.4, drain: 1.0,  batteryDrain: 0.72, fogMul: 1.0,  deadLights: 0.24, almond: 6, battery: 7 },
  nightmare: { label: 'NIGHTMARE', speedMul: 1.18, sightRange: 22, hearSprint: 17,   giveUp: 6.0, drain: 1.45, batteryDrain: 1.15, fogMul: 1.18, deadLights: 0.34, almond: 4, battery: 5 },
  explore:   { label: 'EXPLORE',   speedMul: 0,    sightRange: 0,  hearSprint: 0,    giveUp: 0,   drain: 0,    batteryDrain: 0.72, fogMul: 1.0,  deadLights: 0.24, almond: 6, battery: 7 }
};

export const DEFAULT_SETTINGS = {
  masterVolume: 0.8,
  musicVolume: 0.8,
  sfxVolume: 0.9,
  sensitivity: 1.0,
  fov: 75,
  invertY: false,
  headBob: true,
  screenShake: true,
  vhsEnabled: true,
  vhsIntensity: 0.75,
  quality: 'high',
  brightness: 1.0,
  captions: false,
  compass: false,       // objective compass is always visible (otherwise only once the exit is open)
  minimap: false,       // minimap of explored halls
  mode: 'survival',
  startLevel: 0
};

/**
 * Level definitions. Per-level layout fields:
 *   gridSize / spawn      maze dimensions and the central spawn cell
 *   exitMinDist           the exit is placed at least this many steps from the spawn (if possible)
 *   objMinDist            objectives keep at least this BFS distance from the spawn
 *   entityMinDist         the entity spawns at least this far from the player
 *   noticeTime            seconds the entity freezes ("notice") before a chase starts (0 = none)
 *   grace                 seconds the entity stays dormant at level start, per game mode
 */
const GRACE_DEFAULT = { survival: SPAWN_GRACE_SECONDS, nightmare: SPAWN_GRACE_SECONDS, explore: 0 };

export const LEVELS = [
  {
    index: 0,
    code: 'LEVEL 0',
    name: 'THE LOBBY',
    classText: 'CLASS 1 — SAFE / UNSECURE / LOW ENTITY COUNT',
    classColor: '#f0df7c',
    desc: 'Endless damp mono-yellow rooms, moist carpet, and maddening 60Hz fluorescent hum. Flip 5 Circuit Breakers to power the Exit Door to Level 1, and stay silent when it comes.',
    tip: 'Turn off your flashlight [F] and crouch [C] behind pillars or half-walls when your EMF scanner spikes red.',
    gridSize: 31,
    spawn: { gx: 15, gz: 15 },
    exitMinDist: 18,
    objMinDist: 8,
    entityMinDist: 16,
    noticeTime: 0.7,
    grace: { survival: 25, nightmare: 12, explore: 0 },
    loopChance: 0.17,
    pickupMul: 1.4,
    wallHeight: 3.4,
    fogColor: 0x1c190e,
    fogDensity: 0.066,
    hemiSky: 0x9c9258,
    hemiGround: 0x2c2612,
    hemiIntensity: 0.4,
    lightColor: 0xfff3c2,
    lightIntensity: 1.05,
    objType: 'breaker',
    objCount: 5,
    objName: 'BREAKERS',
    objSingular: 'BREAKER',
    exitName: 'EXIT DOOR (TO LEVEL 1)',
    entityName: 'The Bacteria',
    entityType: 'bacteria',
    notes: LORE[0]
  },
  {
    index: 1,
    code: 'LEVEL 1',
    name: 'HABITABLE ZONE',
    classText: 'CLASS 1/2 — UNSAFE / VARIABLE LIGHTING',
    classColor: '#f0a658',
    desc: 'A vast brutalist concrete warehouse with oil puddles and M.E.G. supply crates. Beware periodic LIGHTS OUT blackouts! Collect 3 Power Fuse Cells to activate the Blast Elevator to Level 2.',
    tip: 'Lights Out makes The Stalker faster. Stay crouched behind crates and keep your flashlight off while the banner flashes.',
    gridSize: 23,
    spawn: { gx: 11, gz: 11 },
    exitMinDist: 12,
    objMinDist: 5,
    entityMinDist: 12,
    noticeTime: 0,
    grace: GRACE_DEFAULT,
    loopChance: 0.24,
    pickupMul: 1,
    wallHeight: 4.1,
    fogColor: 0x111316,
    fogDensity: 0.064,
    hemiSky: 0x6c7580,
    hemiGround: 0x1b1d20,
    hemiIntensity: 0.36,
    lightColor: 0xffd79e,
    lightIntensity: 1.15,
    objType: 'fuse',
    objCount: 3,
    objName: 'FUSE CELLS',
    objSingular: 'FUSE CELL',
    exitName: 'BLAST ELEVATOR (TO LEVEL 2)',
    entityName: 'The Stalker',
    entityType: 'stalker',
    hasLightsOut: true,
    notes: LORE[1]
  },
  {
    index: 2,
    code: 'LEVEL 2',
    name: 'PIPE DREAMS',
    classText: 'CLASS 3 — UNSAFE / UNSECURE / HIGH ENTITY COUNT',
    classColor: '#ff6458',
    desc: 'Claustrophobic concrete maintenance tunnels lined with blistering rusted pipes and steam vents. Turn 4 Red Pressure Valves to depressurize the Maintenance Hatch to Level 37.',
    tip: 'The Smiler only gives up when it loses you. Break line of sight around a corner, then kill your light and crouch.',
    gridSize: 23,
    spawn: { gx: 11, gz: 11 },
    exitMinDist: 12,
    objMinDist: 5,
    entityMinDist: 12,
    noticeTime: 0,
    grace: GRACE_DEFAULT,
    loopChance: 0.14,
    pickupMul: 1,
    wallHeight: 3.1,
    fogColor: 0x140d0b,
    fogDensity: 0.082,
    hemiSky: 0x6e4738,
    hemiGround: 0x140e0c,
    hemiIntensity: 0.28,
    lightColor: 0xff7b42,
    lightIntensity: 1.05,
    objType: 'valve',
    objCount: 4,
    objName: 'VALVES',
    objSingular: 'VALVE',
    exitName: 'MAINTENANCE HATCH (TO LEVEL 37)',
    entityName: 'The Smiler',
    entityType: 'smiler',
    notes: LORE[2]
  },
  {
    index: 3,
    code: 'LEVEL 37',
    name: 'THE POOLROOMS',
    classText: 'CLASS 0 — SUBLIMITY / LIMINAL ANOMALY',
    classColor: '#76f2ff',
    desc: 'A surreal, echoing bathhouse of glossy white tiles and shimmering ankle-deep cyan water. Activate 3 Submerged Drainage Switches to stabilize the Reality Rift Portal and escape the Backrooms.',
    tip: 'Ripples that move against the current are the Lurker. Wading is quieter than sprinting; walk, do not run.',
    gridSize: 23,
    spawn: { gx: 11, gz: 11 },
    exitMinDist: 12,
    objMinDist: 5,
    entityMinDist: 12,
    noticeTime: 0,
    grace: GRACE_DEFAULT,
    loopChance: 0.19,
    pickupMul: 1,
    wallHeight: 4.3,
    fogColor: 0x133038,
    fogDensity: 0.052,
    hemiSky: 0x8eeeff,
    hemiGround: 0x1e5c68,
    hemiIntensity: 0.56,
    lightColor: 0xbef9ff,
    lightIntensity: 1.15,
    objType: 'drain',
    objCount: 3,
    objName: 'DRAIN SWITCHES',
    objSingular: 'DRAIN SWITCH',
    exitName: 'REALITY RIFT PORTAL (ESCAPE)',
    entityName: 'The Hydrolitis Lurker',
    entityType: 'lurker',
    hasWater: true,
    notes: LORE[3]
  }
];

export const TOTAL_NOTES = LEVELS.reduce((n, l) => n + l.notes.length, 0);
export const ALL_NOTE_IDS = new Set(LEVELS.flatMap((l) => l.notes.map((n) => n.id)));

/** Camcorder timecode origin: 1996-08-14 02:14:38 AM. */
export const TIMECODE_START_SEC = 2 * 3600 + 14 * 60 + 38;
