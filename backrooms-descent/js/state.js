// Shared mutable runtime state. Modules import these singletons instead of using globals.
import { LEVELS, EYE_STAND } from './config.js';

export const STATE = {
  TITLE: 'TITLE',
  TRANSITION: 'TRANSITION',
  PLAYING: 'PLAYING',
  NOTE: 'NOTE',
  PAUSED: 'PAUSED',
  JUMPSCARE: 'JUMPSCARE',
  GAMEOVER: 'GAMEOVER',
  VICTORY: 'VICTORY'
};

// Three.js objects (assigned once in main.js)
export const gfx = {
  renderer: null,
  scene: null,
  camera: null,
  world: null,          // THREE.Group holding everything level-specific; disposed on level change
  flashlight: null,
  flashlightTarget: null,
  hemi: null
};

export const game = {
  state: STATE.TITLE,
  levelIdx: 0,
  levelCfg: LEVELS[0],
  isTouch: false,

  // run statistics
  time: 0,               // free-running animation clock (never paused by game state)
  runTime: 0,
  levelTime: 0,
  idleTime: 0,           // seconds since the last objective progress (stuck-assist)
  hintShown: false,
  notesRead: new Set(),
  levelsCleared: 0,
  levelTimes: [],        // {idx, time} per cleared level in this run
  timesSpotted: 0,
  clockBase: 3 * 3600 + 17 * 60 + 42,

  // timers driven by the main loop
  transitionLeft: 0,
  jumpscareLeft: 0,
  titleCamTime: 0,
  entityDist: 999,       // distance to the active entity (999 = none / dormant)

  // world data, reset on every level build
  grid: [],
  spawnDist: null,
  colliders: [],         // {minX,maxX,minZ,maxZ,lowCover}
  ceilingLights: [],
  interactables: [],
  particles: [],
  steamVents: [],
  waterMesh: null,
  riftPortal: null,
  exitObj: null,
  objectivesDone: 0,
  objectivesTotal: 0,
  target: null,

  // Level 1 blackout
  lightsOut: false,
  lightsOutTimer: 38
};

export const player = {
  pos: { x: 0, z: 0 },
  yaw: 0,
  pitch: 0,
  velX: 0,
  velZ: 0,
  eyeHeight: EYE_STAND,
  crouching: false,
  crouchToggle: false,
  sprinting: false,
  exhausted: false,
  flashlightOn: true,
  battery: 100,
  stamina: 100,
  sanity: 100,
  bobPhase: 0,
  lastBobSin: 0,
  tilt: 0,
  flashYaw: 0,
  flashPitch: 0,
  shake: 0,
  noise: 0,
  emfOn: false,
  emfBeepTimer: 0,
  batteryWarned: 0
};

// Raw input snapshot
export const input = {
  keys: {},
  pointerLocked: false,
  dragging: false,
  dragX: 0,
  dragY: 0,
  moveX: 0,
  moveY: 0,
  sprint: false,
  crouch: false,
  lookTouchId: null,
  lookX: 0,
  lookY: 0
};
