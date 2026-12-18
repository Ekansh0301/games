// Cached DOM references. Modules are deferred, so the document is already parsed.

const $ = (id) => document.getElementById(id);

export const dom = {
  body: document.body,
  canvas: $('game-canvas'),
  vhsCanvas: $('vhs-canvas'),
  glitchOverlay: $('glitch-overlay'),
  whiteoutOverlay: $('whiteout-overlay'),
  hud: $('hud'),
  timestamp: $('hud-timestamp'),
  modeBadge: $('hud-mode-badge'),
  minimap: $('minimap'),
  compass: $('compass'),
  compassMarker: $('compass-marker'),
  compassLabel: $('compass-label'),
  objective: $('hud-objective'),
  hint: $('hud-hint'),
  battPct: $('hud-batt-pct'),
  battFill: $('hud-batt-fill'),
  staminaBar: $('stamina-bar'),
  staminaVal: $('stamina-val'),
  sanityBar: $('sanity-bar'),
  sanityVal: $('sanity-val'),
  stealth: $('hud-stealth'),
  emfPanel: $('emf-panel'),
  emfArrow: $('emf-arrow'),
  emfBars: Array.from(document.querySelectorAll('#emf-bars .emf-bar-seg')),
  emfReadout: $('emf-readout'),
  crosshair: $('crosshair'),
  prompt: $('interact-prompt'),
  promptKey: $('prompt-key'),
  promptText: $('prompt-text'),
  toast: $('toast-msg'),
  threat: $('threat'),
  captions: $('captions'),
  lockHint: $('lock-hint'),
  mobileControls: $('mobile-controls'),
  fatalError: $('fatal-error'),
  fatalErrorText: $('fatal-error-text')
};

export const screens = {
  title: $('title-screen'),
  controls: $('controls-screen'),
  settings: $('settings-screen'),
  journal: $('journal-screen'),
  note: $('note-screen'),
  pause: $('pause-screen'),
  gameover: $('gameover-screen'),
  victory: $('victory-screen')
};

export { $ };
