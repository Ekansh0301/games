// Entry point: creates the renderer and scene, wires modules together, runs the main loop.
import { THREE } from './three.js';
import { MAX_FRAME_DT, QUALITY } from './config.js';
import { game, gfx } from './state.js';
import { settings, loadSave } from './storage.js';
import { audioHooks } from './audio.js';
import { buildAllTextures } from './textures.js';
import { initLightPool } from './environment.js';
import { initVhs, renderVhs } from './postfx.js';
import { caption } from './hud.js';
import { applySettings, resizeRenderer, syncSettingsUI } from './settings-ui.js';
import { bindMenus } from './menus.js';
import { bindInput } from './input.js';
import { returnToTitle, stepGame, currentStress } from './game.js';

function showFatal(message) {
  const el = document.getElementById('boot-error');
  el.textContent = message;
  el.hidden = false;
  document.getElementById('boot').hidden = true;
}

function createRenderer() {
  const canvas = document.getElementById('game-canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: QUALITY[settings.quality].antialias,
    powerPreference: 'high-performance'
  });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  return renderer;
}

function boot() {
  loadSave();

  // Touch layout by default on phones/tablets; switches live if the user touches/uses a mouse
  try { game.isTouch = window.matchMedia('(pointer: coarse)').matches; } catch (err) { game.isTouch = false; }

  gfx.renderer = createRenderer();
  gfx.scene = new THREE.Scene();
  gfx.camera = new THREE.PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.08, QUALITY[settings.quality].far);

  gfx.hemi = new THREE.HemisphereLight(0x9c9258, 0x2c2612, 0.4);
  gfx.scene.add(gfx.hemi);
  gfx.flashlight = new THREE.SpotLight(0xfff5d8, 2.8, 34, Math.PI / 5.2, 0.54, 1.35);
  gfx.flashlightTarget = new THREE.Object3D();
  gfx.scene.add(gfx.flashlight, gfx.flashlightTarget);
  gfx.flashlight.target = gfx.flashlightTarget;

  // Peripheral shadow hallucination (only shown at low sanity)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x050504, transparent: true, opacity: 0.78 });
  gfx.shadow = new THREE.Group();
  const shadowBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 2.3, 6), shadowMat);
  shadowBody.position.y = 1.15;
  const shadowHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), shadowMat);
  shadowHead.position.y = 2.48;
  gfx.shadow.add(shadowBody, shadowHead);
  gfx.shadow.visible = false;
  gfx.scene.add(gfx.shadow);

  audioHooks.caption = caption;
  buildAllTextures(gfx.renderer.capabilities.getMaxAnisotropy());
  initLightPool();
  initVhs();
  applySettings();
  syncSettingsUI();
  bindInput();
  bindMenus();
  window.addEventListener('resize', resizeRenderer);

  returnToTitle();
  document.getElementById('boot').hidden = true;

  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(Math.max((now - last) / 1000, 0), MAX_FRAME_DT); // clamp lag spikes / tab switches
    last = now;
    if (document.hidden) return;
    stepGame(dt);
    gfx.renderer.render(gfx.scene, gfx.camera);
    renderVhs(currentStress());
  };
  requestAnimationFrame(frame);
}

try {
  boot();
} catch (err) {
  console.error('The Backrooms failed to start:', err);
  showFatal('This game needs WebGL, which your browser could not start. Try a recent Chrome, Firefox, Edge or Safari with hardware acceleration enabled.');
}
