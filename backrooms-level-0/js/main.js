// Entry point: boots the renderer, wires modules together and runs the game loop.

import { STATE, MAX_DT, SPAWN_GX, SPAWN_GZ, QUALITY } from './config.js';
import { settings, game, player, world, hooks } from './state.js';
import { loadSave, saved } from './storage.js';
import { dom, $ } from './dom.js';
import { createProceduralTextures } from './textures.js';
import { buildWorld } from './world.js';
import { cellToWorld } from './maze.js';
import { updateCeilingLights } from './lighting.js';
import { initVhs, renderVhsOverlay } from './vhs.js';
import { sound } from './audio.js';
import { entity } from './entity.js';
import { updatePlayer } from './player.js';
import { updateInteractablePrompt, handleInteract, triggerEmfScan } from './interactions.js';
import { updateHud, showToast, showCaption, setPrompt } from './hud.js';
import { updateTutorial } from './tutorial.js';
import { initInput, syncMobileControls } from './input.js';
import { applySettings, applyQuality, resizeRenderer, saveSettings } from './settings.js';
import {
  startNewRun, pauseGame, resumeGame, returnToTitle, openLoreNote, closeLoreNote,
  triggerJumpscare, showGameOver, triggerVictory, retry
} from './game.js';
import {
  showScreen, openPanel, closePanel, isPanelOpen, refreshTitle, syncSettingsForm, bindSettingsForm
} from './ui.js';

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function loadSettings() {
  loadSave();
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const stored = saved.settings;
  if (reduceMotion) Object.assign(settings, { headBob: false, screenShake: false, vhsIntensity: 0.3 });
  if (coarse) settings.quality = 'medium';
  Object.assign(settings, stored);
}

function fatal(message) {
  dom.fatalErrorText.textContent = message;
  dom.fatalError.classList.remove('hidden');
  document.getElementById('title-screen').classList.add('hidden');
}

function initRenderer() {
  const renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: QUALITY[settings.quality].antialias,
    powerPreference: 'high-performance'
  });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  world.renderer = renderer;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x16140c);
  scene.fog = new THREE.FogExp2(0x1b190f, 0.068);
  world.scene = scene;

  world.camera = new THREE.PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.08, 48);

  world.hemi = new THREE.HemisphereLight(0x8a824f, 0x262211, 0.36);
  scene.add(world.hemi);

  // Handheld flashlight
  world.flashlight = new THREE.SpotLight(0xfff5d8, 2.6, 33, Math.PI / 5.4, 0.54, 1.38);
  world.flashTarget = new THREE.Object3D();
  scene.add(world.flashlight, world.flashTarget);
  world.flashlight.target = world.flashTarget;

  // Peripheral shadow hallucination (only visible at low sanity)
  const shadMat = new THREE.MeshBasicMaterial({ color: 0x050504, transparent: true, opacity: 0.78 });
  world.shadow = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 2.3, 6), shadMat);
  body.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), shadMat);
  head.position.y = 2.48;
  world.shadow.add(body, head);
  world.shadow.visible = false;
  scene.add(world.shadow);
}

function wireHooks() {
  hooks.jumpscare = triggerJumpscare;
  hooks.victory = triggerVictory;
  hooks.openNote = openLoreNote;
  hooks.toast = showToast;
  hooks.caption = showCaption;
}

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  } catch (err) { /* fullscreen unsupported */ }
}

// Escape inside menus: close a settings/journal/controls panel, or resume.
function escapeMenu() {
  if (isPanelOpen()) closePanel();
  else if (game.state === STATE.PAUSED) resumeGame();
}

function bindMenus() {
  const on = (id, fn) => $(id).addEventListener('click', fn);

  const setMode = (mode) => { settings.mode = mode; saveSettings(); refreshTitle(); };
  const setDiff = (d) => { settings.difficulty = d; saveSettings(); refreshTitle(); };
  on('mode-survival', () => setMode('survival'));
  on('mode-explore', () => setMode('explore'));
  on('diff-standard', () => setDiff('standard'));
  on('diff-nightmare', () => setDiff('nightmare'));

  on('btn-start', startNewRun);
  on('btn-title-controls', () => openPanel('controls'));
  on('btn-title-settings', () => { syncSettingsForm(); openPanel('settings'); });
  on('btn-title-journal', () => openPanel('journal'));
  on('btn-title-fullscreen', toggleFullscreen);
  on('btn-fullscreen', toggleFullscreen);

  on('btn-resume', resumeGame);
  on('btn-pause-settings', () => { syncSettingsForm(); openPanel('settings'); });
  on('btn-pause-controls', () => openPanel('controls'));
  on('btn-pause-journal', () => openPanel('journal'));
  on('btn-pause-fullscreen', toggleFullscreen);
  on('btn-restart-pause', startNewRun);
  on('btn-mainmenu-pause', returnToTitle);

  on('btn-close-note', closeLoreNote);
  on('btn-retry', retry);
  on('btn-menu-go', returnToTitle);
  on('btn-play-again', retry);
  on('btn-menu-vic', returnToTitle);
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', closePanel));

  let saveTimer = 0;
  bindSettingsForm(
    (key) => {
      if (key === 'quality') applyQuality();
      applySettings();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveSettings, 250);
    },
    () => { applyQuality(); applySettings(); saveSettings(); }
  );
}

function boot() {
  loadSettings();
  player.pos = new THREE.Vector3(0, 1.68, 0);
  player.vel = new THREE.Vector3();

  try {
    initRenderer();
  } catch (err) {
    console.error('WebGL initialisation failed:', err);
    fatal('Your browser could not start WebGL, which this game needs. Try another browser or enable hardware acceleration.');
    return;
  }

  try {
    createProceduralTextures(world.renderer.capabilities.getMaxAnisotropy());
    initVhs();
    applyQuality();      // pixel ratio, light pool, VHS buffer
    buildWorld();        // the title screen flies through a real level
  } catch (err) {
    console.error('Failed to build the level:', err);
    fatal('Something went wrong while building the level. Reload to try again.');
    return;
  }

  wireHooks();
  initInput({
    pause: pauseGame,
    resume: resumeGame,
    escapeMenu,
    interact: handleInteract,
    emf: triggerEmfScan,
    toggleLight,
    closeNote: closeLoreNote,
    retry,
    resize: resizeRenderer
  });
  bindMenus();
  syncSettingsForm();
  applySettings();
  refreshTitle();
  showScreen('title');

  game.state = STATE.TITLE;
  lastTime = performance.now();
  requestAnimationFrame(frame);
}

function toggleLight() {
  if (game.state !== STATE.PLAYING) return;
  if (player.battery > 0) {
    player.flashlightOn = !player.flashlightOn;
    sound.playFlashlightClick(player.flashlightOn);
  } else {
    sound.playFlashlightClick(false);
    showToast('NO BATTERY — FIND BATTERIES TO RECHARGE', 2.2);
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastTime = 0;
let slowFrames = 0;
let fastFrames = 0;
const titleDir = new THREE.Vector3();
const lookTarget = new THREE.Vector3();

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  // Clamp: a stalled tab or a long GC pause must never teleport the player
  const dt = Math.min(Math.max(rawDt, 0), MAX_DT);
  if (!(dt >= 0)) return;

  let entityDist = 999;

  switch (game.state) {
    case STATE.TITLE:
      updateTitleScene(dt);
      break;

    case STATE.PLAYING:
      game.elapsed += dt;
      if (game.graceTimer > 0) game.graceTimer = Math.max(0, game.graceTimer - dt);
      entityDist = entity.update(dt);
      // The entity may have caught the player this frame
      if (game.state === STATE.PLAYING) {
        updatePlayer(dt, entityDist);
        updateInteractablePrompt();
        updateTutorial();
        const light = updateCeilingLights(dt, player.pos);
        sound.updateContinuous(dt, light.lightPresence, light.flickerSpike, entityDist, entity.state, true);
        updateHud(dt, entityDist);
        watchPerformance(rawDt);
      }
      break;

    case STATE.JUMPSCARE:
      updateJumpscare(dt);
      entityDist = 0.5;
      break;

    case STATE.PAUSED:
    case STATE.NOTE:
      sound.updateContinuous(dt, 0.2, 0, 999, 'PATROL', false);
      break;

    default:
      // GAMEOVER / VICTORY: keep the world animating quietly behind the overlay
      sound.updateContinuous(dt, 0.2, 0, 999, 'PATROL', false);
      break;
  }

  if (game.state !== STATE.PLAYING) setPrompt(null);
  syncMobileControls();
  world.renderer.render(world.scene, world.camera);
  renderVhsOverlay(entityDist);
}

// Slow camera glide through the spawn hall behind the title menu.
function updateTitleScene(dt) {
  game.titleAngle += dt * 0.24;
  const a = game.titleAngle;
  const centre = cellToWorld(SPAWN_GX, SPAWN_GZ);
  const cam = world.camera;
  cam.position.set(centre.x + Math.sin(a) * 3.2, 1.65 + Math.sin(a * 2.2) * 0.08, centre.z + Math.cos(a * 0.7) * 3.2);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(Math.sin(a * 1.1) * 0.06, a * 0.65, Math.cos(a * 0.8) * 0.02);
  world.flashlight.position.copy(cam.position);
  cam.getWorldDirection(titleDir);
  world.flashTarget.position.copy(cam.position).addScaledVector(titleDir, 10);
  world.flashlight.intensity = 1.9 + (Math.random() < 0.03 ? -0.9 : 0);

  const light = updateCeilingLights(dt, cam.position);
  sound.updateContinuous(dt, light.lightPresence, light.flickerSpike, 999, 'PATROL', false);
}

function updateJumpscare(dt) {
  game.jumpscareTimer -= dt;
  const cam = world.camera;
  lookTarget.set(entity.pos.x + (Math.random() - 0.5) * 0.28, 2.48 + (Math.random() - 0.5) * 0.28, entity.pos.z);
  cam.lookAt(lookTarget);
  cam.rotation.z = (Math.random() - 0.5) * 0.45;
  world.flashlight.intensity = Math.random() < 0.5 ? 5.5 : 0.4;
  entity._animateBody(dt, 9.0, 0.5);
  if (game.jumpscareTimer <= 0) showGameOver();
}

// If the GPU cannot keep up for several seconds, step quality down once (unless the user chose).
function watchPerformance(rawDt) {
  if (saved.settings.quality || settings.quality === 'low' || rawDt <= 0) return;
  if (rawDt > 1 / 24) { slowFrames++; fastFrames = 0; } else { fastFrames++; if (fastFrames > 30) slowFrames = 0; }
  if (slowFrames > 150) {
    slowFrames = 0;
    settings.quality = settings.quality === 'high' ? 'medium' : 'low';
    applyQuality();
    syncSettingsForm();
    showToast(`GRAPHICS QUALITY LOWERED TO ${settings.quality.toUpperCase()} FOR SMOOTHER PLAY`, 3.5);
  }
}

boot();
