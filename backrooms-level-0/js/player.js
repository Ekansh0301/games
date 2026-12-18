// Player movement, camera, flashlight, stamina, sanity.

import { GRID_SIZE, PLAYER_RADIUS, EYE_STAND, EYE_CROUCH, MAX_SUBSTEP } from './config.js';
import { settings, game, player, world, input, hooks } from './state.js';
import { worldToCell, isCellWalkable } from './maze.js';
import { resolveAgainstWorld } from './collision.js';
import { sound } from './audio.js';
import { entity } from './entity.js';

// Put the player back at a spawn point with fresh vitals.
export function resetPlayer(spawn) {
  player.pos.set(spawn.x, EYE_STAND, spawn.z);
  player.yaw = 0;
  player.pitch = 0;
  player.flashYaw = 0;
  player.flashPitch = 0;
  player.vel.set(0, 0, 0);
  player.eyeHeight = EYE_STAND;
  player.floorOffset = 0;
  player.crouching = false;
  player.crouchToggle = false;
  player.sprinting = false;
  player.flashlightOn = true;
  player.battery = 100;
  player.stamina = 100;
  player.sanity = 100;
  player.shake = 0;
  player.tilt = 0;
  player.noiseLevel = 0;
  player.isHidden = false;
  player.emfCooldown = 0;
  player.emfActiveTimer = 0;
  player.emfTargetPos = null;
  player.emfLabel = '';
  player.bobPhase = 0;
  player.lastBobSin = 0;
}

export function updatePlayer(dt, entityDist) {
  const keys = input.keys;
  const touch = input.touch;

  // Crouch: hold Ctrl, toggle with C, or the touch button
  player.crouching = Boolean(keys.ControlLeft || keys.ControlRight || player.crouchToggle || touch.crouch);

  let forward = 0;
  let strafe = 0;
  if (keys.KeyW || keys.ArrowUp) forward += 1;
  if (keys.KeyS || keys.ArrowDown) forward -= 1;
  if (keys.KeyD || keys.ArrowRight) strafe += 1;
  if (keys.KeyA || keys.ArrowLeft) strafe -= 1;
  if (input.isTouch) {
    forward += -touch.moveY;
    strafe += touch.moveX;
  }

  const inputLen = Math.hypot(forward, strafe);
  if (inputLen > 1) {
    forward /= inputLen;
    strafe /= inputLen;
  }
  const isMoving = inputLen > 0.08;

  // Sprint (not while crouching or exhausted)
  const wantsSprint = Boolean(keys.ShiftLeft || keys.ShiftRight || touch.sprint);
  if (wantsSprint && isMoving && !player.crouching && player.stamina > 4) {
    player.sprinting = true;
    player.stamina = Math.max(0, player.stamina - 22 * dt);
  } else {
    player.sprinting = false;
    player.stamina = Math.min(100, player.stamina + (isMoving ? 8.5 : 15) * dt);
  }

  const moveSpeed = player.crouching ? 2.15 : (player.sprinting ? 6.75 : 4.05);
  const sinY = Math.sin(player.yaw);
  const cosY = Math.cos(player.yaw);
  const targetVx = (-sinY * forward + cosY * strafe) * moveSpeed;
  const targetVz = (-cosY * forward - sinY * strafe) * moveSpeed;

  const accel = Math.min(1, dt * 13);
  player.vel.x += (targetVx - player.vel.x) * accel;
  player.vel.z += (targetVz - player.vel.z) * accel;

  // Sub-stepped movement: fixed small steps so a slow frame can never tunnel through geometry
  const prevX = player.pos.x;
  const prevZ = player.pos.z;
  const steps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
  const stepDt = dt / steps;
  for (let i = 0; i < steps; i++) {
    player.pos.x += player.vel.x * stepDt;
    player.pos.z += player.vel.z * stepDt;
    resolveAgainstWorld(player.pos, PLAYER_RADIUS);
  }
  if (!Number.isFinite(player.pos.x) || !Number.isFinite(player.pos.z)) {
    player.pos.x = prevX;
    player.pos.z = prevZ;
    player.vel.set(0, 0, 0);
  }

  const movedDist = Math.hypot(player.pos.x - prevX, player.pos.z - prevZ);
  game.distance += movedDist;

  // Acoustic footprint the entity can hear
  if (!isMoving || movedDist < 0.002) player.noiseLevel = 0;
  else if (player.sprinting) player.noiseLevel = 1.0;
  else if (player.crouching) player.noiseLevel = 0.08;
  else player.noiseLevel = 0.42;

  player.isHidden = player.crouching && !player.flashlightOn;

  // Eye height: crouch + sunken carpet step-down
  const curCell = worldToCell(player.pos.x, player.pos.z);
  const targetFloorOff = world.pitCells.has(`${curCell.gx},${curCell.gz}`) ? -0.14 : 0;
  player.floorOffset += (targetFloorOff - player.floorOffset) * Math.min(1, dt * 12);
  const targetEye = (player.crouching ? EYE_CROUCH : EYE_STAND) + player.floorOffset;
  player.eyeHeight += (targetEye - player.eyeHeight) * Math.min(1, dt * 10);

  // Remember explored cells for the minimap
  markExplored(curCell.gx, curCell.gz);

  // Handheld camcorder head-bob + synchronised footsteps
  const horizSpeed = movedDist / Math.max(0.001, dt);
  const bobScale = settings.headBob ? 1 : 0;
  let bobY = 0;
  let bobX = 0;
  if (horizSpeed > 0.45) {
    const bobFreq = player.sprinting ? 12.6 : (player.crouching ? 6.4 : 8.8);
    const bobAmp = (player.sprinting ? 0.072 : (player.crouching ? 0.024 : 0.042)) * bobScale;
    player.bobPhase += dt * bobFreq;
    const s = Math.sin(player.bobPhase);
    bobY = s * bobAmp;
    bobX = Math.cos(player.bobPhase * 0.5) * bobAmp * 0.65;
    if (player.lastBobSin > -0.75 && s <= -0.75) {
      sound.playFootstep(player.sprinting ? 'sprint' : (player.crouching ? 'crouch' : 'walk'));
    }
    player.lastBobSin = s;
  } else {
    player.bobPhase += dt * 1.6;
    bobY = Math.sin(player.bobPhase) * 0.014 * bobScale;
    bobX = Math.cos(player.bobPhase * 0.7) * 0.009 * bobScale;
    player.lastBobSin = 0;
  }

  const targetTilt = -strafe * 0.026 * bobScale;
  player.tilt += (targetTilt - player.tilt) * Math.min(1, dt * 8);

  // Camera shake (chase, breaker slam)
  if (settings.mode === 'survival' && entity.state === 'HUNT' && entityDist < 16) {
    player.shake = Math.max(player.shake, (1 - entityDist / 16) * 0.14);
  }
  player.shake = Math.max(0, player.shake - dt * 0.85);
  const shakeAmt = settings.screenShake ? player.shake : 0;
  const shakeX = (Math.random() - 0.5) * shakeAmt * 0.22;
  const shakeY = (Math.random() - 0.5) * shakeAmt * 0.22;

  const camera = world.camera;
  camera.position.set(
    player.pos.x + cosY * bobX + shakeX,
    player.eyeHeight + bobY + shakeY,
    player.pos.z - sinY * bobX
  );
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.rotation.z = player.tilt + (Math.random() - 0.5) * shakeAmt * 0.15;

  updateFlashlight(dt, cosY, sinY);
  updateSanity(dt, entityDist);

  if (player.emfCooldown > 0) player.emfCooldown = Math.max(0, player.emfCooldown - dt);
  if (player.emfActiveTimer > 0) player.emfActiveTimer = Math.max(0, player.emfActiveTimer - dt);
}

function markExplored(gx, gz) {
  const ex = world.explored;
  if (!ex) return;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = gx + dx;
      const z = gz + dz;
      if (x >= 0 && z >= 0 && x < GRID_SIZE && z < GRID_SIZE) ex[z * GRID_SIZE + x] = 1;
    }
  }
}

// Spring-damped handheld flashlight with battery drain and low-battery flicker.
function updateFlashlight(dt, cosY, sinY) {
  const flashlight = world.flashlight;
  const camera = world.camera;

  if (player.flashlightOn && player.battery > 0) {
    const drainRate = settings.difficulty === 'nightmare' ? 1.15 : 0.72;
    player.battery = Math.max(0, player.battery - drainRate * dt);
    if (player.battery <= 0) {
      player.flashlightOn = false;
      sound.playFlashlightClick(false);
      hooks.toast('FLASHLIGHT BATTERY DEPLETED — FIND BATTERIES', 3.5);
    }
  }

  player.flashYaw += (player.yaw - player.flashYaw) * Math.min(1, dt * 11);
  player.flashPitch += (player.pitch - player.flashPitch) * Math.min(1, dt * 11);

  flashlight.position.set(
    camera.position.x + cosY * 0.22,
    camera.position.y - 0.16,
    camera.position.z - sinY * 0.22
  );
  const fDirX = -Math.sin(player.flashYaw) * Math.cos(player.flashPitch);
  const fDirY = Math.sin(player.flashPitch);
  const fDirZ = -Math.cos(player.flashYaw) * Math.cos(player.flashPitch);
  world.flashTarget.position.set(
    flashlight.position.x + fDirX * 12,
    flashlight.position.y + fDirY * 12,
    flashlight.position.z + fDirZ * 12
  );

  if (player.flashlightOn && player.battery > 0) {
    let beam = 2.75;
    if (player.battery < 20) {
      const flick = Math.random() < (0.14 + (20 - player.battery) * 0.025) ? 0.15 : 1.0;
      beam *= flick * (0.55 + (player.battery / 20) * 0.45);
    }
    flashlight.intensity = beam;
  } else {
    flashlight.intensity = 0;
  }
}

// Sanity drains near the entity and in the dark; low sanity brings peripheral hallucinations.
function updateSanity(dt, entityDist) {
  if (settings.mode !== 'survival') return;
  const shadow = world.shadow;

  if (entityDist < 16) {
    const drain = (1 - entityDist / 16) * (entity.state === 'HUNT' ? 14 : 6);
    player.sanity = Math.max(0, player.sanity - drain * dt);
  } else if (!player.flashlightOn) {
    player.sanity = Math.max(15, player.sanity - 0.9 * dt);
  } else {
    player.sanity = Math.min(100, player.sanity + 1.8 * dt);
  }

  if (player.sanity < 42 && shadow) {
    if (game.hallucinationTimer > 0) {
      game.hallucinationTimer -= dt;
      if (game.hallucinationTimer <= 0) shadow.visible = false;
    } else if (Math.random() < dt * 0.16) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const angle = player.yaw + side * 0.68;
      const hx = player.pos.x - Math.sin(angle) * 7.2;
      const hz = player.pos.z - Math.cos(angle) * 7.2;
      const hc = worldToCell(hx, hz);
      if (isCellWalkable(hc.gx, hc.gz)) {
        shadow.position.set(hx, 0, hz);
        shadow.lookAt(player.pos.x, 0, player.pos.z);
        shadow.visible = true;
        game.hallucinationTimer = 0.28 + Math.random() * 0.25;
        sound.playDistantSpook();
      }
    }
  } else if (shadow) {
    shadow.visible = false;
  }
}
