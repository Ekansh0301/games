// Game flow: run/level lifecycle, interaction rules, per-frame simulation.
import { THREE } from './three.js';
import { LEVELS, MODES, TRANSITION_SECONDS, HINT_AFTER_SECONDS } from './config.js';
import { game, gfx, player, STATE } from './state.js';
import {
  settings, meta, recordLevelClear, recordEscape, recordDeath, recordRunStart, addJournalNote
} from './storage.js';
import { sound } from './audio.js';
import { TexBank } from './textures.js';
import { buildLevel } from './level-builder.js';
import { entity } from './entity.js';
import { updatePlayer, resetPlayerForLevel } from './player.js';
import { updateEnvironment, updateLightsOut } from './environment.js';
import { updateInteractTarget, animateInteractables, spawnSparks } from './interactables.js';
import { updateTutorial } from './tutorial.js';
import { dom, showToast, resetHudTransient, syncChrome, setLevelBadge, updateHud, pulseEmfHint } from './hud.js';
import {
  showScreen, hideScreen, hideAllScreens, fillTransition, fillNote, fillGameOver, fillVictory,
  refreshTitle, refreshPauseStatus
} from './ui.js';
import { requestLock, exitLock, resetInput } from './platform.js';
import { cellToWorld } from './grid.js';

let lastClear = null;    // result of the previous level, shown on the transition card
const camDir = new THREE.Vector3();

export function setState(next) {
  game.state = next;
  syncChrome();
}

// ---- run / level lifecycle ------------------------------------------------------------

export function startRun(levelIdx) {
  sound.init();
  game.runTime = 0;
  game.levelsCleared = 0;
  game.levelTimes = [];
  game.timesSpotted = 0;
  game.distance = 0;
  game.tutorialShown = new Set();
  game.notesRead = new Set();
  recordRunStart();
  player.battery = 100;
  player.sanity = 100;
  player.stamina = 100;
  player.emfOn = false;
  lastClear = null;
  enterLevel(levelIdx);
}

/** Restart the current level (pause menu or death screen). Run stats are kept. */
export function retryLevel() {
  sound.init();
  player.stamina = 100;
  player.battery = Math.min(100, Math.max(player.battery, 65));
  player.sanity = Math.min(100, Math.max(player.sanity, 65));
  lastClear = null;
  enterLevel(game.levelIdx);
}

function enterLevel(levelIdx) {
  const cfg = LEVELS[levelIdx];
  exitLock();
  resetInput();
  resetHudTransient();
  hideAllScreens();
  setState(STATE.TRANSITION);
  sound.playNoclipTransition();

  fillTransition(cfg, lastClear);
  showScreen('transition');

  // The world is built while the static card is on screen
  buildLevel(levelIdx);
  resetPlayerForLevel();
  entity.spawnForLevel(cfg);
  game.levelTime = 0;
  game.idleTime = 0;
  game.hintShown = false;
  pulseEmfHint(false);
  game.transitionLeft = TRANSITION_SECONDS;
}

function finishTransition() {
  hideScreen('transition');
  setLevelBadge(`${game.levelCfg.code} — ${game.levelCfg.name} // ${MODES[settings.mode].label}`);
  setState(STATE.PLAYING);
  requestLock();
  // The first-run tutorial has its own hints; afterwards remind the player of the goal
  if (meta.tutorialDone) {
    showToast(`${game.levelCfg.code}: COMPLETE ${game.objectivesTotal} ${game.levelCfg.objName} — PRESS [Q] FOR EMF SCANNER`, 4.6);
  }
}

function completeLevel() {
  const idx = game.levelIdx;
  game.levelsCleared++;
  game.levelTimes.push({ idx, time: game.levelTime });
  const result = recordLevelClear(settings.mode, idx, game.levelTime);
  if (idx < LEVELS.length - 1) {
    lastClear = { time: game.levelTime, best: result.best, isNewBest: result.isNewBest };
    // Slight recovery on descending
    player.stamina = 100;
    player.battery = Math.min(100, Math.max(player.battery, 65));
    player.sanity = Math.min(100, Math.max(player.sanity, 65));
    enterLevel(idx + 1);
  } else {
    setState(STATE.VICTORY);
    exitLock();
    resetInput();
    sound.playNoclipTransition();
    fillVictory(recordEscape(settings.mode, game.runTime));
    showScreen('victory');
  }
}

export function returnToTitle() {
  exitLock();
  resetInput();
  resetHudTransient();
  hideAllScreens();
  entity.despawn();
  buildLevel(0); // live Level 0 backdrop behind the title
  setState(STATE.TITLE);
  refreshTitle();
  showScreen('title');
}

// ---- notes / pause --------------------------------------------------------------------

function openNote(noteData) {
  if (game.state !== STATE.PLAYING) return;
  game.notesRead.add(noteData.id);
  const isNew = addJournalNote(noteData.id);
  setState(STATE.NOTE);
  exitLock();
  resetInput();
  sound.playPaper();
  fillNote(noteData, game.levelCfg, isNew);
  showScreen('note');
}

export function closeNote() {
  if (game.state !== STATE.NOTE) return;
  sound.playPaper();
  hideScreen('note');
  setState(STATE.PLAYING);
  requestLock();
}

export function pauseGame() {
  if (game.state !== STATE.PLAYING) return;
  setState(STATE.PAUSED);
  exitLock();
  resetInput();
  refreshPauseStatus();
  showScreen('pause');
}

export function resumeGame() {
  if (game.state !== STATE.PAUSED) return;
  hideScreen('settings');
  hideScreen('controls');
  hideScreen('journal');
  hideScreen('pause');
  setState(STATE.PLAYING);
  requestLock();
}

// ---- player verbs (shared by keyboard and touch buttons) ------------------------------------

export function toggleFlashlight() {
  if (game.state !== STATE.PLAYING) return;
  if (player.battery > 0) {
    player.flashlightOn = !player.flashlightOn;
    sound.playFlashlight(player.flashlightOn);
  } else {
    sound.playFlashlight(false);
    showToast('NO BATTERY — FIND AA BATTERIES', 2.2);
  }
}

export function toggleEmf() {
  if (game.state !== STATE.PLAYING) return;
  player.emfOn = !player.emfOn;
  player.emfBeepTimer = 0;
  pulseEmfHint(false);
  sound.playFlashlight(player.emfOn);
}

export function toggleCrouch() {
  if (game.state !== STATE.PLAYING) return;
  player.crouchToggle = !player.crouchToggle;
}

export function handleInteract() {
  if (game.state !== STATE.PLAYING || !game.target) return;
  const it = game.target;
  const cfg = game.levelCfg;

  if (it.type === 'objective' && !it.done) {
    it.done = true;
    sound.playObjectiveSound(it.objType);
    player.shake = Math.max(player.shake, 0.2);
    if (it.objType !== 'fuse') spawnSparks(it.worldPos);

    if (it.objType === 'breaker') {
      it.animPart.rotation.x = -0.6;
      it.ledMat.color.setHex(0x4dff7a);
      it.glow.color.setHex(0x36ff6e);
    } else if (it.objType === 'valve') {
      it.animPart.rotation.z = Math.PI * 1.25;
      it.ledMat.color.setHex(0x4dff7a);
      it.glow.color.setHex(0x36ff6e);
    } else if (it.objType === 'drain') {
      it.animPart.position.z = 0.13;
      it.ledMat.color.setHex(0x52ff9a);
      it.glow.color.setHex(0x42ffb8);
    } else if (it.objType === 'fuse') {
      it.fuseMesh.visible = false;
      it.glow.intensity = 0;
    }

    game.objectivesDone++;
    game.idleTime = 0;
    game.hintShown = false;
    pulseEmfHint(false);
    entity.alertTo(it.worldPos.x, it.worldPos.z, true);

    if (game.objectivesDone >= game.objectivesTotal) {
      const exit = game.exitObj;
      exit.unlocked = true;
      exit.signMat.map = TexBank.signUnlocked;
      exit.signMat.needsUpdate = true;
      exit.beacon.color.setHex(0x3bff76);
      exit.beacon.intensity = 2.0;
      if (game.riftPortal) {
        game.riftPortal.material.color.setHex(0x9effff);
        game.riftPortal.material.opacity = 0.92;
      }
      sound.playExitUnlocked();
      showToast(`ALL ${cfg.objName} COMPLETE — ${cfg.exitName} UNLOCKED! FOLLOW THE COMPASS`, 4.8);
    } else {
      showToast(`${cfg.objName}: ${game.objectivesDone} / ${game.objectivesTotal} — IT HEARD THAT!`, 3.0);
    }
  } else if (it.type === 'almond' && !it.done) {
    it.done = true;
    it.mesh.visible = false;
    player.stamina = 100;
    player.exhausted = false;
    player.sanity = Math.min(100, player.sanity + 45);
    sound.playAlmondDrink();
    showToast('DRANK ALMOND WATER — SANITY & STAMINA RESTORED', 2.6);
  } else if (it.type === 'battery' && !it.done) {
    it.done = true;
    it.mesh.visible = false;
    player.battery = Math.min(100, player.battery + 45);
    sound.playBattery();
    showToast(`FLASHLIGHT CHARGED (${Math.round(player.battery)}%)`, 2.2);
  } else if (it.type === 'note') {
    openNote(it.noteData);
  } else if (it.type === 'exit') {
    if (it.unlocked) {
      completeLevel();
    } else {
      sound.playFlashlight(false);
      showToast(`LOCKED — ${game.objectivesTotal - game.objectivesDone} MORE ${cfg.objName} NEEDED`, 2.8);
    }
  }
}

// ---- capture ------------------------------------------------------------------------------

function triggerJumpscare() {
  if (game.state !== STATE.PLAYING) return;
  setState(STATE.JUMPSCARE);
  game.jumpscareLeft = 1.45;
  exitLock();
  resetInput();
  sound.playShriek(true);

  gfx.camera.getWorldDirection(camDir);
  camDir.y = 0; camDir.normalize();
  entity.x = gfx.camera.position.x + camDir.x * 1.15;
  entity.z = gfx.camera.position.z + camDir.z * 1.15;
  if (entity.root) {
    entity.root.position.set(entity.x, 0, entity.z);
    entity.root.lookAt(gfx.camera.position.x, 0, gfx.camera.position.z);
  }
  gfx.flashlight.intensity = 4.6;
}

function showGameOver() {
  setState(STATE.GAMEOVER);
  recordDeath();
  fillGameOver();
  showScreen('gameover');
}

// ---- per-frame ---------------------------------------------------------------------------------

function updatePrompt() {
  const it = game.target;
  if (!it) {
    dom.crosshair.classList.remove('active');
    dom.prompt.classList.remove('visible');
    dom.mobUse.classList.remove('ready');
    return;
  }
  let text;
  if (it.type === 'exit') {
    text = it.unlocked
      ? `[E] ENTER ${game.levelCfg.exitName}`
      : `LOCKED — COMPLETE ${game.objectivesDone}/${game.objectivesTotal} ${game.levelCfg.objName}`;
  } else {
    text = it.label;
  }
  dom.prompt.textContent = game.isTouch ? text.replace('[E]', '[USE]') : text;
  dom.crosshair.classList.add('active');
  dom.prompt.classList.add('visible');
  dom.mobUse.classList.add('ready');
}

/** 0..1 "how scary is it right now", drives the VHS post effect and danger vignette. */
export function currentStress() {
  const s = game.state;
  if (s === STATE.JUMPSCARE || s === STATE.TRANSITION) return 1;
  if (s !== STATE.PLAYING) return 0;
  let stress = 0;
  if (settings.mode !== 'explore' && game.entityDist < 16) stress = Math.pow(1 - game.entityDist / 16, 1.45);
  if (player.sanity < 35) stress = Math.max(stress, ((35 - player.sanity) / 35) * 0.72);
  return stress;
}

export function stepGame(dt) {
  game.time += dt;
  const cam = gfx.camera;

  switch (game.state) {
    case STATE.TITLE: {
      game.titleCamTime += dt * 0.25;
      const t = game.titleCamTime;
      const sp = cellToWorld(game.spawnGx, game.spawnGz);
      cam.position.set(sp.x + Math.sin(t) * 3.0, 1.65 + Math.sin(t * 2) * 0.08, sp.z + Math.cos(t * 0.7) * 3.0);
      cam.rotation.order = 'YXZ';
      cam.rotation.set(Math.sin(t) * 0.06, t * 0.6, 0);
      gfx.flashlight.position.copy(cam.position);
      cam.getWorldDirection(camDir);
      gfx.flashlightTarget.position.copy(cam.position).addScaledVector(camDir, 10);
      gfx.flashlight.intensity = 1.9 + (Math.random() < 0.03 ? -0.9 : 0);
      updateEnvironment(dt, cam.position);
      sound.updateContinuous(dt, 0, 999, 'PATROL', false, { lightsOut: false, sanity: 100 });
      break;
    }
    case STATE.TRANSITION:
      game.transitionLeft -= dt;
      sound.updateContinuous(dt, game.levelIdx, 999, 'PATROL', false, { lightsOut: false, sanity: player.sanity });
      if (game.transitionLeft <= 0) finishTransition();
      break;
    case STATE.PLAYING: {
      game.runTime += dt;
      game.levelTime += dt;
      game.idleTime += dt;

      const raw = entity.update(dt);
      // While the entity is still dormant at level start nothing about it should be felt
      const entityDist = entity.grace > 0 ? 999 : raw;
      game.entityDist = entityDist;
      if (entity.caught) { triggerJumpscare(); break; }

      updatePlayer(dt, entityDist);
      updateLightsOut(dt);
      updateEnvironment(dt, player.pos);
      animateInteractables(game.time);
      updateTutorial();
      updateInteractTarget();
      updatePrompt();
      sound.updateContinuous(dt, game.levelIdx, entityDist, entity.state, true, { lightsOut: game.lightsOut, sanity: player.sanity });

      if (!game.hintShown && game.idleTime > HINT_AFTER_SECONDS && game.objectivesDone < game.objectivesTotal) {
        game.hintShown = true;
        if (!player.emfOn) { pulseEmfHint(true); showToast('LOST? PRESS [Q] — THE EMF SCANNER POINTS TO THE NEAREST OBJECTIVE', 5); }
      }

      updateHud(dt, {
        active: entity.active && entity.grace <= 0,
        dist: entityDist,
        state: entity.state,
        yaw: entity.active ? entity.bearingYaw() : null
      });
      break;
    }
    case STATE.JUMPSCARE: {
      game.jumpscareLeft -= dt;
      const j = settings.screenShake ? 0.28 : 0.04;
      cam.lookAt(entity.x + (Math.random() - 0.5) * j, 2.25 + (Math.random() - 0.5) * j, entity.z);
      cam.rotation.z = (Math.random() - 0.5) * (settings.screenShake ? 0.44 : 0.05);
      gfx.flashlight.intensity = settings.screenShake ? (Math.random() < 0.5 ? 5.6 : 0.4) : 4.6;
      entity.animate(dt, 8.5, 0.5);
      game.entityDist = 0.5;
      if (game.jumpscareLeft <= 0) showGameOver();
      break;
    }
    default:
      // paused / note / game over / victory: keep a quiet ambience, simulation is frozen
      sound.updateContinuous(dt, game.levelIdx, 999, 'PATROL', false, { lightsOut: game.lightsOut, sanity: player.sanity });
      if (game.state !== STATE.PLAYING) game.entityDist = 999;
  }
}
