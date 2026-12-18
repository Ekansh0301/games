// Looking at / using breakers, pickups, notes and the exit door; EMF scanner.

import { TOTAL_BREAKERS, STATE } from './config.js';
import { game, player, world, hooks } from './state.js';
import { Textures } from './textures.js';
import { sound } from './audio.js';
import { entity } from './entity.js';
import { spawnBreakerSparks } from './props.js';
import { setPrompt } from './hud.js';

const camDir = new THREE.Vector3();
const toItem = new THREE.Vector3();

// Finds the interactable the camera is pointing at (closest to crosshair, within reach).
export function updateInteractablePrompt() {
  world.camera.getWorldDirection(camDir);

  let best = null;
  let bestScore = -1;
  const items = world.interactables;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.collected || item.activated) continue;
    toItem.subVectors(item.worldPos, world.camera.position);
    const dist = toItem.length();
    if (dist > (item.type === 'exit' ? 3.2 : 2.85)) continue;
    toItem.divideScalar(dist || 1);
    const dot = camDir.dot(toItem);
    if (dot > 0.72 && dot > bestScore) {
      bestScore = dot;
      best = item;
    }
  }

  world.target = best;
  if (!best) {
    setPrompt(null);
  } else if (best.type === 'exit') {
    setPrompt(best.unlocked
      ? { text: 'OPEN EMERGENCY EXIT — ESCAPE LEVEL 0', usable: true }
      : { text: `EXIT LOCKED — POWER BREAKERS (${game.breakersPowered}/${TOTAL_BREAKERS})`, usable: false });
  } else {
    setPrompt({ text: best.label, usable: true });
  }
}

export function handleInteract() {
  const item = world.target;
  if (game.state !== STATE.PLAYING || !item) return;

  if (item.type === 'breaker' && !item.activated) {
    item.activated = true;
    item.leverPivot.rotation.x = -0.6;
    item.ledMat.color.setHex(0x4dff7a);
    item.glowMat.color.setHex(0x36ff6e);
    spawnBreakerSparks(item.worldPos);
    sound.playBreakerFlip();
    player.shake = Math.max(player.shake, 0.22);

    game.breakersPowered++;
    // The surge carries through the grid: the entity comes to investigate
    entity.alertToLocation(item.worldPos, true);

    if (game.breakersPowered >= TOTAL_BREAKERS) {
      const door = world.exitDoor;
      door.unlocked = true;
      door.signMat.map = Textures.exitSignUnlocked;
      door.signMat.needsUpdate = true;
      door.beaconMat.color.setHex(0x3bff72);
      sound.playExitUnlockedAlarm();
      hooks.toast('ALL 5 BREAKERS ACTIVE — EMERGENCY EXIT UNLOCKED! USE EMF SCAN TO LOCATE IT', 5.0);
    } else {
      hooks.toast(`CIRCUIT BREAKER POWERED (${game.breakersPowered}/${TOTAL_BREAKERS}) — IT HEARD THAT`, 3.4);
    }
  } else if (item.type === 'almond' && !item.collected) {
    item.collected = true;
    item.mesh.visible = false;
    player.stamina = 100;
    player.sanity = Math.min(100, player.sanity + 45);
    sound.playDrinkWater();
    hooks.toast('DRANK ALMOND WATER — STAMINA & SANITY RESTORED', 2.8);
  } else if (item.type === 'battery' && !item.collected) {
    item.collected = true;
    item.mesh.visible = false;
    player.battery = Math.min(100, player.battery + 45);
    sound.playBatteryPickup();
    hooks.toast(`FLASHLIGHT CHARGED (${Math.round(player.battery)}%)`, 2.4);
  } else if (item.type === 'note') {
    hooks.openNote(item.noteData);
  } else if (item.type === 'exit') {
    if (item.unlocked) {
      hooks.victory();
    } else {
      sound.playFlashlightClick(false);
      hooks.toast(`EXIT DOOR UNPOWERED — FLIP ${TOTAL_BREAKERS - game.breakersPowered} MORE BREAKER(S)`, 3.0);
    }
  }
}

// EMF scanner: points at the nearest unpowered breaker, or the exit once unlocked.
export function triggerEmfScan() {
  if (game.state !== STATE.PLAYING || player.emfCooldown > 0) return;

  let target = null;
  let label = '';
  if (game.breakersPowered >= TOTAL_BREAKERS && world.exitDoor) {
    target = world.exitDoor.worldPos;
    label = 'EXIT';
  } else {
    let bestDist = Infinity;
    for (const item of world.interactables) {
      if (item.type === 'breaker' && !item.activated) {
        const d = item.worldPos.distanceTo(player.pos);
        if (d < bestDist) {
          bestDist = d;
          target = item.worldPos;
          label = 'BREAKER';
        }
      }
    }
  }
  if (!target) return;

  sound.playEmfPing();
  player.emfCooldown = 5.0;
  player.emfActiveTimer = 4.2;
  player.emfTargetPos = target.clone();
  player.emfLabel = label;
}

// Where the current objective is (nearest unpowered breaker or the exit); null if none.
export function currentObjectiveTarget() {
  if (game.breakersPowered >= TOTAL_BREAKERS) return world.exitDoor ? world.exitDoor.worldPos : null;
  let best = null;
  let bestDist = Infinity;
  for (const item of world.interactables) {
    if (item.type === 'breaker' && !item.activated) {
      const d = item.worldPos.distanceToSquared(player.pos);
      if (d < bestDist) { bestDist = d; best = item.worldPos; }
    }
  }
  return best;
}
