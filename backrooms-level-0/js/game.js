// Game flow: start, pause, notes, jumpscare, game over and victory.

import { SPAWN_GX, SPAWN_GZ, STATE } from './config.js';
import { settings, game, world } from './state.js';
import { saved, persist, runKey } from './storage.js';
import { dom, $ } from './dom.js';
import { sound } from './audio.js';
import { entity } from './entity.js';
import { cellToWorld } from './maze.js';
import { buildWorld } from './world.js';
import { resetPlayer } from './player.js';
import { requestLock, exitLock, clearInput } from './input.js';
import { showToast } from './hud.js';
import { showScreen, hideScreens, refreshTitle, refreshPauseStatus, showGameOverScreen, showVictoryScreen } from './ui.js';

const GRACE_SECONDS = { standard: 25, nightmare: 12 };
const tmpDir = new THREE.Vector3();

function resetRunState() {
  game.elapsed = 0;
  game.distance = 0;
  game.timesSpotted = 0;
  game.breakersPowered = 0;
  game.hallucinationTimer = 0;
  game.notesFound = new Set();
  game.tutorialShown = new Set();
  game.graceTimer = settings.mode === 'survival' ? GRACE_SECONDS[settings.difficulty] : 0;
  clearTimeout(game.victoryTimeout);
}

export function startNewRun() {
  sound.init();
  const nightmare = settings.difficulty === 'nightmare';
  world.scene.fog.density = nightmare ? 0.084 : 0.066;
  world.hemi.intensity = nightmare ? 0.22 : 0.38;

  resetRunState();
  buildWorld();
  resetPlayer(cellToWorld(SPAWN_GX, SPAWN_GZ));
  world.shadow.visible = false;
  entity.spawnFarFromPlayer();
  clearInput();

  hideScreens();
  dom.whiteoutOverlay.style.opacity = '0';
  dom.hud.style.display = 'block';
  dom.toast.classList.remove('visible');
  dom.captions.classList.add('hidden');
  dom.modeBadge.textContent = settings.mode === 'explore'
    ? 'LEVEL 0 // LIMINAL EXPLORE'
    : `LEVEL 0 // SURVIVAL (${settings.difficulty.toUpperCase()})`;

  saved.stats.runs++;
  persist();

  game.state = STATE.PLAYING;
  requestLock();
  if (saved.tutorialDone) {
    showToast(settings.mode === 'explore'
      ? 'EXPLORE LEVEL 0 — FLIP 5 BREAKERS TO FIND THE EXIT'
      : 'FIND & FLIP 5 BREAKER SWITCHES — USE THE EMF TRACKER', 4.6);
  }
}

export function pauseGame() {
  if (game.state !== STATE.PLAYING) return;
  game.state = STATE.PAUSED;
  exitLock();
  clearInput();
  refreshPauseStatus();
  showScreen('pause');
}

export function resumeGame() {
  if (game.state !== STATE.PAUSED) return;
  hideScreens();
  game.state = STATE.PLAYING;
  requestLock();
}

export function returnToTitle() {
  clearTimeout(game.victoryTimeout);
  game.state = STATE.TITLE;
  exitLock();
  clearInput();
  dom.hud.style.display = 'none';
  dom.whiteoutOverlay.style.opacity = '0';
  entity.deactivate();
  world.shadow.visible = false;
  refreshTitle();
  showScreen('title');
}

// ---- lore notes ----
export function openLoreNote(note) {
  if (game.state !== STATE.PLAYING) return;
  game.state = STATE.NOTE;
  exitLock();
  clearInput();
  sound.playPaperRustle();
  const isNew = !saved.journal.includes(note.id);
  if (isNew) {
    saved.journal.push(note.id);
    persist();
  }
  game.notesFound.add(note.id);
  $('note-title').textContent = note.title;
  $('note-body').textContent = note.body;
  $('note-new').classList.toggle('hidden', !isNew);
  showScreen('note');
  $('btn-close-note').focus({ preventScroll: true });
}

export function closeLoreNote() {
  if (game.state !== STATE.NOTE) return;
  sound.playPaperRustle();
  hideScreens();
  game.state = STATE.PLAYING;
  requestLock();
}

// ---- death ----
export function triggerJumpscare() {
  if (game.state !== STATE.PLAYING) return;
  game.state = STATE.JUMPSCARE;
  game.jumpscareTimer = 1.55;
  exitLock();
  clearInput();
  dom.hud.style.display = 'none';
  sound.playEntityShriek(true);

  // Snap the entity right in front of the camera
  world.camera.getWorldDirection(tmpDir);
  tmpDir.y = 0;
  tmpDir.normalize();
  entity.pos.set(world.camera.position.x + tmpDir.x * 1.15, 0, world.camera.position.z + tmpDir.z * 1.15);
  entity.group.position.copy(entity.pos);
  entity.group.lookAt(world.camera.position.x, 0, world.camera.position.z);
  world.flashlight.intensity = 4.2;
}

export function showGameOver() {
  game.state = STATE.GAMEOVER;
  saved.stats.deaths++;
  saved.stats.totalDistance += game.distance;
  persist();
  showGameOverScreen({
    time: game.elapsed,
    breakers: game.breakersPowered,
    distance: game.distance,
    notes: game.notesFound.size
  });
}

// ---- escape ----
export function triggerVictory() {
  if (game.state !== STATE.PLAYING) return;
  game.state = STATE.VICTORY;
  exitLock();
  clearInput();
  dom.hud.style.display = 'none';
  sound.playVictoryEscape();
  dom.whiteoutOverlay.style.opacity = '1';

  const key = runKey(settings);
  const prev = saved.stats.bestTimes[key];
  const newBest = !prev || game.elapsed < prev;
  if (newBest) saved.stats.bestTimes[key] = game.elapsed;
  saved.stats.escapes++;
  saved.stats.totalDistance += game.distance;
  persist();

  let rating;
  if (settings.mode === 'explore') rating = 'EXPLORER';
  else if (game.timesSpotted === 0) rating = 'S // GHOST';
  else if (game.timesSpotted <= 2) rating = 'A // STEALTH';
  else if (game.timesSpotted <= 4) rating = 'B // SURVIVOR';
  else rating = 'C // CLOSE CALL';

  const stats = { time: game.elapsed, spotted: game.timesSpotted, rating, best: saved.stats.bestTimes[key], newBest };
  game.victoryTimeout = setTimeout(() => {
    dom.whiteoutOverlay.style.opacity = '0';
    showVictoryScreen(stats);
  }, 1450);
}

export function retry() {
  if (game.state === STATE.GAMEOVER || game.state === STATE.VICTORY) startNewRun();
}

