// Shared mutable state. Modules import these objects and mutate their fields
// (ES module bindings themselves are read-only across modules).

import { DEFAULT_SETTINGS, EYE_STAND, STATE } from './config.js';

export const settings = { ...DEFAULT_SETTINGS };

export const game = {
  state: STATE.TITLE,
  elapsed: 0,             // seconds of active play this run
  distance: 0,            // metres walked this run
  timesSpotted: 0,
  breakersPowered: 0,
  jumpscareTimer: 0,
  graceTimer: 0,          // entity is dormant until this reaches 0
  hallucinationTimer: 0,
  notesFound: new Set(),  // note ids collected this run
  nearMisses: 0,
  victoryTimeout: 0,
  titleAngle: 0,
  tutorialShown: new Set()
};

export const player = {
  pos: { x: 0, y: EYE_STAND, z: 0 },   // replaced by a THREE.Vector3 in main.js
  yaw: 0,
  pitch: 0,
  vel: null,
  eyeHeight: EYE_STAND,
  floorOffset: 0,
  crouching: false,
  crouchToggle: false,
  sprinting: false,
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
  noiseLevel: 0,
  isHidden: false,
  emfCooldown: 0,
  emfActiveTimer: 0,
  emfTargetPos: null,
  emfLabel: ''
};

export const world = {
  renderer: null,
  scene: null,
  camera: null,
  group: null,
  grid: [],
  colliders: [],          // {minX,maxX,minZ,maxZ} pillars and half-walls
  pitCells: new Set(),
  monitors: [],
  fixtures: [],
  interactables: [],
  sparks: [],
  exitDoor: null,
  target: null,           // interactable currently looked at
  explored: null,         // Uint8Array(GRID_SIZE^2), minimap memory
  flashlight: null,
  flashTarget: null,
  hemi: null,
  lightPool: [],
  shadow: null            // peripheral hallucination silhouette
};

export const input = {
  keys: {},
  locked: false,          // pointer currently locked to the canvas
  lockFailed: false,      // pointer lock unavailable: fall back to drag-to-look
  isTouch: false,
  touch: { moveX: 0, moveY: 0, sprint: false, crouch: false, lookId: null, lastX: 0, lastY: 0 },
  dragging: false
};

// Cross-module callbacks, wired up in main.js to avoid circular imports.
export const hooks = {
  jumpscare: () => {},
  victory: () => {},
  openNote: () => {},
  toast: () => {},
  caption: () => {}
};
