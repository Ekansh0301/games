// Static configuration: world constants, quality tiers, level definitions, defaults.

export const GRID_SIZE = 23;        // 23x23 labyrinth per level
export const SPAWN_GX = 11;         // central open spawn bay
export const SPAWN_GZ = 11;
export const CELL_SIZE = 4.2;       // metres per tile
export const PLAYER_RADIUS = 0.45;
export const EYE_STAND = 1.68;
export const EYE_CROUCH = 1.02;
export const MAX_POOL_LIGHTS = 10;  // upper bound of pooled dynamic point lights
export const MAX_FRAME_DT = 0.05;   // clamp so a lag spike never teleports anything
export const SPAWN_GRACE_SECONDS = 12; // the entity is dormant right after a level starts
export const TRANSITION_SECONDS = 2.5;
export const HINT_AFTER_SECONDS = 110; // stuck-assist: remind about the EMF scanner

export const CELL = { FLOOR: 0, WALL: 1 };

export const STORAGE_KEYS = {
  settings: 'backrooms-descent:settings:v1',
  progress: 'backrooms-descent:progress:v1'
};

// Quality tiers. `lights` caps the pooled point lights; `pixelRatio` caps devicePixelRatio.
export const QUALITY = {
  low:    { label: 'LOW',    pixelRatio: 1,   lights: 4,  far: 36, anisotropy: 1, vhsWidth: 160, vhsEvery: 3, antialias: false },
  medium: { label: 'MEDIUM', pixelRatio: 1.5, lights: 7,  far: 46, anisotropy: 4, vhsWidth: 240, vhsEvery: 2, antialias: true },
  high:   { label: 'HIGH',   pixelRatio: 2,   lights: 10, far: 52, anisotropy: 8, vhsWidth: 320, vhsEvery: 2, antialias: true }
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
  mode: 'survival',
  startLevel: 0
};

export const LEVELS = [
  {
    index: 0,
    code: 'LEVEL 0',
    name: 'THE LOBBY',
    classText: 'CLASS 1 — SAFE / UNSECURE / LOW ENTITY COUNT',
    classColor: '#f0df7c',
    desc: 'Endless damp mono-yellow rooms, moist carpet, and maddening 60Hz fluorescent hum. Flip 4 Circuit Breakers to power the Exit Door to Level 1.',
    tip: 'Turn off your flashlight [F] and crouch [C] behind pillars or half-walls when your EMF scanner spikes red.',
    wallHeight: 3.3,
    fogColor: 0x1c190e,
    fogDensity: 0.068,
    hemiSky: 0x9c9258,
    hemiGround: 0x2c2612,
    hemiIntensity: 0.42,
    lightColor: 0xfff3c2,
    lightIntensity: 1.05,
    objType: 'breaker',
    objCount: 4,
    objName: 'BREAKERS',
    exitName: 'EXIT DOOR (TO LEVEL 1)',
    entityName: 'The Bacteria',
    entityType: 'bacteria',
    notes: [
      {
        title: 'M.E.G. ORIENTATION SLIP #00-A',
        body: 'If you are reading this, you noclipped out of reality into Level 0.\n\nKeep calm. The buzzing fluorescent tubes are normal. Find and flip the four (4) auxiliary circuit breakers mounted on the yellow walls to restore power to the steel Exit Door.'
      },
      {
        title: 'SCRIBBLED POLAROID — "DON\'T RUN"',
        body: 'The tall black wire-thing hears footsteps echoing across the wet carpet.\n\nPress [F] to shut off your camcorder light and [C] to crouch behind pillars or half-walls. Toggle your EMF scanner [Q] — if it screams ERR // 99.9mG, hide immediately.'
      }
    ]
  },
  {
    index: 1,
    code: 'LEVEL 1',
    name: 'HABITABLE ZONE',
    classText: 'CLASS 1/2 — UNSAFE / VARIABLE LIGHTING',
    classColor: '#f0a658',
    desc: 'A vast brutalist concrete warehouse with oil puddles and M.E.G. supply crates. Beware periodic LIGHTS OUT blackouts! Collect 3 Power Fuse Cells to activate the Blast Elevator to Level 2.',
    tip: 'Lights Out makes The Stalker faster. Stay crouched behind crates and keep your flashlight off while the banner flashes.',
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
    exitName: 'BLAST ELEVATOR (TO LEVEL 2)',
    entityName: 'The Stalker',
    entityType: 'stalker',
    hasLightsOut: true,
    notes: [
      {
        title: 'M.E.G. BASE ALPHA — WAREHOUSE LOG',
        body: 'Level 1 is far larger than it appears. Overhead sodium lamps fail completely every ~40 seconds for twelve seconds of total darkness.\n\nWhen LIGHTS OUT hits, The Stalker moves faster. Keep fresh AA batteries on hand and locate 3 glowing Power Fuse Cells atop supply crates.'
      },
      {
        title: 'ELEVATOR MAINTENANCE MEMO',
        body: 'Freight Blast Elevator #4 descends directly into Level 2 maintenance tunnels.\n\nAll three (3) high-voltage Fuse Cells are required before the hydraulic doors will engage. Almond Water crates are stockpiled around the concrete pillars.'
      }
    ]
  },
  {
    index: 2,
    code: 'LEVEL 2',
    name: 'PIPE DREAMS',
    classText: 'CLASS 3 — UNSAFE / UNSECURE / HIGH ENTITY COUNT',
    classColor: '#ff6458',
    desc: 'Claustrophobic concrete maintenance tunnels lined with blistering rusted pipes and steam vents. Turn 4 Red Pressure Valves to depressurize the Maintenance Hatch to Level 37.',
    tip: 'The Smiler only gives up when it loses you. Break line of sight around a corner, then kill your light and crouch.',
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
    exitName: 'MAINTENANCE HATCH (TO LEVEL 37)',
    entityName: 'The Smiler',
    entityType: 'smiler',
    notes: [
      {
        title: 'TUNNEL SURVEYOR WARNING — SECTOR 2B',
        body: 'The pipes carry scalding steam — do not linger near active vents. Worse, a Smiler patrols these maintenance corridors.\n\nIf you see a disembodied glowing white grin floating in the dark ahead of you, kill your light [F] and take a side corridor.'
      },
      {
        title: 'PRESSURE LOCK SCHEMATIC',
        body: 'Four (4) red wheel valves regulate tunnel pressure along the bulkhead walls.\n\nCranking all four valves vents the lock seal on the heavy Steel Maintenance Hatch leading down into the flooded Poolrooms.'
      }
    ]
  },
  {
    index: 3,
    code: 'LEVEL 37',
    name: 'THE POOLROOMS',
    classText: 'CLASS 0 — SUBLIMITY / LIMINAL ANOMALY',
    classColor: '#76f2ff',
    desc: 'A surreal, echoing bathhouse of glossy white tiles and shimmering ankle-deep cyan water. Activate 3 Submerged Drainage Switches to stabilize the Reality Rift Portal and escape the Backrooms.',
    tip: 'Ripples that move against the current are the Lurker. Wading is quieter than sprinting; walk, do not run.',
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
    exitName: 'REALITY RIFT PORTAL (ESCAPE)',
    entityName: 'The Hydrolitis Lurker',
    entityType: 'lurker',
    hasWater: true,
    notes: [
      {
        title: 'M.E.G. ARCHIVE — SUBLIMITY (LEVEL 37)',
        body: 'The warm water here feels peaceful at first, and the tiled arches stretch forever beneath phantom skylights.\n\nDo not let the stillness fool you. Ripples moving against the current mean the Hydrolitis Lurker has caught your scent.'
      },
      {
        title: 'FINAL EXIT PROTOCOL — REALITY RIFT',
        body: 'Three (3) illuminated yellow Drainage Switches sit just above the waterline.\n\nActivating all three lowers the local resonance enough to tear open a Reality Rift Portal back to the Frontrooms. Step through it and never look back.'
      }
    ]
  }
];

export const TOTAL_NOTES = LEVELS.reduce((n, l) => n + l.notes.length, 0);
