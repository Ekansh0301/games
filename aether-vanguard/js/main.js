// Entry point: builds the world, wires UI and input to the game, and starts the loop.
import { loadSettings, loadRecords } from './storage.js';
import { AudioEngine } from './audio.js';
import { Assets } from './assets.js';
import { World } from './world.js';
import { createShip } from './player.js';
import { Effects } from './effects.js';
import { UI } from './ui.js';
import { Game } from './game.js';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch (_) {
    return false;
  }
}

function boot() {
  let game = null;
  const ui = new UI({
    onLaunch: () => game.startRun(),
    onResume: () => game.resume(),
    onRestart: () => game.startRun(),
    onMenu: () => game.toMenu(),
    onPauseToggle: () => game.handleEscape(),
    onMute: () => game.toggleMute(),
    onFullscreen: () => game.toggleFullscreen(),
    onSettingChange: (key, value) => game.changeSetting(key, value),
    onSettingsReset: () => game.resetSettings()
  });

  if (typeof THREE === 'undefined') {
    ui.showFatal('The 3D engine failed to load. Check your connection and reload the page.');
    return;
  }
  if (!webglAvailable()) {
    ui.showFatal('WebGL is disabled or unsupported in this browser. Try another browser or enable hardware acceleration.');
    return;
  }

  try {
    const assets = new Assets();
    const world = new World(document.getElementById('game-canvas'), assets);
    const ship = createShip(assets);
    world.scene.add(ship.group);
    const effects = new Effects(world.scene, assets, world.camera);

    game = new Game({
      world, assets, ship, effects, ui,
      audio: new AudioEngine(),
      settings: loadSettings(),
      records: loadRecords()
    });
    ui.showOverlay('start');
    game.start();
  } catch (err) {
    console.error('Aether Vanguard failed to start:', err);
    ui.showFatal('Something went wrong while starting the game. Reloading the page may help.');
  }
}

boot();
