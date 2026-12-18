// Player movement, wall collision, camera rig, flashlight, stamina and sanity.
import { CELL_SIZE, PLAYER_RADIUS, EYE_STAND, EYE_CROUCH, MODES } from './config.js';
import { game, gfx, player, input } from './state.js';
import { settings } from './storage.js';
import { sound } from './audio.js';
import { showToast } from './hud.js';
import { entity } from './entity.js';
import { cellToWorld, worldToCell, isWalkable, isPitCell, halfSpan } from './grid.js';

const MAX_STEP = 0.18; // collision sub-step length; always well below PLAYER_RADIUS

export function resetPlayerForLevel() {
  const sp = cellToWorld(game.spawnGx, game.spawnGz);
  player.pos.x = sp.x; player.pos.z = sp.z;
  player.yaw = 0; player.pitch = 0;
  player.flashYaw = 0; player.flashPitch = 0;
  player.velX = 0; player.velZ = 0;
  player.eyeHeight = EYE_STAND;
  player.crouching = false;
  player.crouchToggle = false;
  player.sprinting = false;
  player.exhausted = false;
  player.flashlightOn = true;
  player.shake = 0;
  player.tilt = 0;
  player.noise = 0;
  player.batteryWarned = 0;
  player.floorOffset = 0;
  game.hallucinationTimer = 0;
  if (gfx.shadow) gfx.shadow.visible = false;
}

/** Pushes a circle (the player) out of an axis-aligned box. */
function pushOutAABB(pos, rad, minX, maxX, minZ, maxZ) {
  const cx = Math.max(minX, Math.min(pos.x, maxX));
  const cz = Math.max(minZ, Math.min(pos.z, maxZ));
  const dx = pos.x - cx, dz = pos.z - cz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= rad * rad) return;
  const d = Math.sqrt(dSq);
  if (d > 0.0001) {
    const ov = rad - d;
    pos.x += (dx / d) * ov;
    pos.z += (dz / d) * ov;
  } else {
    // centre is inside the box: leave through the nearest face
    const left = Math.abs(pos.x - minX), right = Math.abs(maxX - pos.x);
    const top = Math.abs(pos.z - minZ), bottom = Math.abs(maxZ - pos.z);
    const m = Math.min(left, right, top, bottom);
    if (m === left) pos.x = minX - rad;
    else if (m === right) pos.x = maxX + rad;
    else if (m === top) pos.z = minZ - rad;
    else pos.z = maxZ + rad;
  }
}

function resolveCollisions() {
  const HALF_SPAN = halfSpan();
  const c = worldToCell(player.pos.x, player.pos.z);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const gx = c.gx + dx, gz = c.gz + dz;
      if (!isWalkable(gx, gz)) {
        const minX = gx * CELL_SIZE - HALF_SPAN;
        const minZ = gz * CELL_SIZE - HALF_SPAN;
        pushOutAABB(player.pos, PLAYER_RADIUS, minX, minX + CELL_SIZE, minZ, minZ + CELL_SIZE);
      }
    }
  }
  for (let i = 0; i < game.colliders.length; i++) {
    const b = game.colliders[i];
    pushOutAABB(player.pos, PLAYER_RADIUS, b.minX, b.maxX, b.minZ, b.maxZ);
  }
  // Absolute safety net: never leave the playable square even if something went wrong
  const lim = HALF_SPAN - PLAYER_RADIUS;
  if (!Number.isFinite(player.pos.x) || !Number.isFinite(player.pos.z)) {
    const sp = cellToWorld(game.spawnGx, game.spawnGz);
    player.pos.x = sp.x; player.pos.z = sp.z;
    player.velX = 0; player.velZ = 0;
  }
  player.pos.x = Math.max(-lim, Math.min(lim, player.pos.x));
  player.pos.z = Math.max(-lim, Math.min(lim, player.pos.z));
}

export function updatePlayer(dt, entityDist) {
  const cam = gfx.camera;
  const mode = MODES[settings.mode];
  const keys = input.keys;

  player.crouching = Boolean(keys.ControlLeft || keys.ControlRight || player.crouchToggle || input.crouch);

  let fwd = 0, str = 0;
  if (keys.KeyW || keys.ArrowUp) fwd += 1;
  if (keys.KeyS || keys.ArrowDown) fwd -= 1;
  if (keys.KeyD || keys.ArrowRight) str += 1;
  if (keys.KeyA || keys.ArrowLeft) str -= 1;
  fwd += -input.moveY;
  str += input.moveX;

  const len = Math.hypot(fwd, str);
  if (len > 1) { fwd /= len; str /= len; }
  const moving = len > 0.08;

  // Stamina: running dry leaves you winded until a quarter of the bar is back
  const wantSprint = Boolean(keys.ShiftLeft || keys.ShiftRight || input.sprint);
  if (wantSprint && moving && !player.crouching && !player.exhausted && player.stamina > 3) {
    player.sprinting = true;
    player.stamina = Math.max(0, player.stamina - 22 * dt);
    if (player.stamina <= 0.5) {
      player.exhausted = true;
      player.sprinting = false;
      sound.playBreath();
      showToast('OUT OF BREATH — WALK TO RECOVER', 2.2);
    }
  } else {
    player.sprinting = false;
    player.stamina = Math.min(100, player.stamina + (moving ? 8.5 : 15) * dt);
    if (player.exhausted && player.stamina >= 25) player.exhausted = false;
  }

  const waterSlow = game.levelCfg.hasWater ? 0.91 : 1.0;
  const spd = (player.crouching ? 2.15 : (player.sprinting ? 6.7 : 4.05)) * waterSlow;

  const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
  const tvx = (-sinY * fwd + cosY * str) * spd;
  const tvz = (-cosY * fwd - sinY * str) * spd;
  const acc = Math.min(1, dt * 13);
  player.velX += (tvx - player.velX) * acc;
  player.velZ += (tvz - player.velZ) * acc;

  // Move in short sub-steps so a lag spike can never tunnel through a thin collider
  const px = player.pos.x, pz = player.pos.z;
  const totalX = player.velX * dt, totalZ = player.velZ * dt;
  const steps = Math.max(1, Math.ceil(Math.hypot(totalX, totalZ) / MAX_STEP));
  for (let i = 0; i < steps; i++) {
    player.pos.x += totalX / steps;
    player.pos.z += totalZ / steps;
    resolveCollisions();
  }

  const moved = Math.hypot(player.pos.x - px, player.pos.z - pz);
  game.distance += moved;
  player.noise = (!moving || moved < 0.002) ? 0 : (player.sprinting ? 1.0 : (player.crouching ? 0.08 : 0.42));

  // Eye height, head-bob and footsteps
  const cell = worldToCell(player.pos.x, player.pos.z);
  markExplored(cell.gx, cell.gz);
  const wantFloor = isPitCell(cell.gx, cell.gz) ? -0.14 : 0; // Level 0 sunken carpet basins
  player.floorOffset += (wantFloor - player.floorOffset) * Math.min(1, dt * 12);
  const wantEye = (player.crouching ? EYE_CROUCH : EYE_STAND) + player.floorOffset;
  player.eyeHeight += (wantEye - player.eyeHeight) * Math.min(1, dt * 10);

  const bobScale = settings.headBob ? 1 : 0;
  const hSpd = moved / Math.max(0.001, dt);
  let bobY = 0, bobX = 0;
  if (hSpd > 0.45) {
    const freq = player.sprinting ? 12.4 : (player.crouching ? 6.4 : 8.6);
    const amp = (player.sprinting ? 0.072 : (player.crouching ? 0.024 : 0.04)) * bobScale;
    player.bobPhase += dt * freq;
    const s = Math.sin(player.bobPhase);
    bobY = s * amp;
    bobX = Math.cos(player.bobPhase * 0.5) * amp * 0.6;
    if (player.lastBobSin > -0.75 && s <= -0.75) {
      sound.playFootstep(game.levelIdx, player.sprinting ? 'sprint' : (player.crouching ? 'crouch' : 'walk'));
    }
    player.lastBobSin = s;
  } else {
    player.bobPhase += dt * 1.6;
    bobY = Math.sin(player.bobPhase) * 0.012 * bobScale;
  }

  player.tilt += ((settings.headBob ? -str * 0.025 : 0) - player.tilt) * Math.min(1, dt * 8);
  if (settings.mode !== 'explore' && entity.state === 'HUNT' && entityDist < 15) {
    player.shake = Math.max(player.shake, (1 - entityDist / 15) * 0.14);
  }
  player.shake = Math.max(0, player.shake - dt * 0.85);
  const shake = settings.screenShake ? player.shake : 0;

  cam.position.set(
    player.pos.x + cosY * bobX + (Math.random() - 0.5) * shake * 0.2,
    player.eyeHeight + bobY + (Math.random() - 0.5) * shake * 0.2,
    player.pos.z - sinY * bobX
  );
  cam.rotation.order = 'YXZ';
  cam.rotation.y = player.yaw;
  cam.rotation.x = player.pitch;
  cam.rotation.z = player.tilt + (Math.random() - 0.5) * shake * 0.15;

  // Low sanity (<35%): subtle FOV sway (skipped when screen shake is disabled)
  const sanitySway = (settings.screenShake && player.sanity < 35)
    ? Math.sin(game.time * 2.6) * ((35 - player.sanity) / 35) * 4.5 : 0;
  const targetFov = settings.fov + sanitySway;
  if (Math.abs(cam.fov - targetFov) > 0.05) {
    cam.fov = targetFov;
    cam.updateProjectionMatrix();
  }

  updateFlashlight(dt, cam, sinY, cosY, mode);
  updateSanity(dt, entityDist, mode);
}

/** Remembers the cells around the player for the minimap. */
function markExplored(gx, gz) {
  const ex = game.explored;
  if (!ex) return;
  const n = game.gridSize;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = gx + dx, z = gz + dz;
      if (x >= 0 && z >= 0 && x < n && z < n) ex[z * n + x] = 1;
    }
  }
}

function updateFlashlight(dt, cam, sinY, cosY, mode) {
  const flashlight = gfx.flashlight;
  if (player.flashlightOn && player.battery > 0) {
    player.battery = Math.max(0, player.battery - mode.batteryDrain * dt);
    if (player.battery <= 0) {
      player.flashlightOn = false;
      sound.playFlashlight(false);
      showToast('FLASHLIGHT DEPLETED — FIND AA BATTERIES', 3.4);
    }
  }
  // Escalating low-battery warnings (reset once batteries are picked up)
  const lvl = player.battery <= 0 ? 4 : (player.battery <= 5 ? 3 : (player.battery <= 15 ? 2 : (player.battery <= 30 ? 1 : 0)));
  if (lvl > player.batteryWarned) {
    if (lvl === 1) showToast('BATTERY LOW (30%) — WATCH FOR AA BATTERIES', 2.8);
    else if (lvl === 2) showToast('BATTERY CRITICAL (15%) — THE BEAM WILL FLICKER', 3);
    player.batteryWarned = lvl;
  } else if (lvl < player.batteryWarned) {
    player.batteryWarned = lvl;
  }

  player.flashYaw += (player.yaw - player.flashYaw) * Math.min(1, dt * 11);
  player.flashPitch += (player.pitch - player.flashPitch) * Math.min(1, dt * 11);
  flashlight.position.set(cam.position.x + cosY * 0.2, cam.position.y - 0.15, cam.position.z - sinY * 0.2);
  gfx.flashlightTarget.position.set(
    flashlight.position.x - Math.sin(player.flashYaw) * Math.cos(player.flashPitch) * 12,
    flashlight.position.y + Math.sin(player.flashPitch) * 12,
    flashlight.position.z - Math.cos(player.flashYaw) * Math.cos(player.flashPitch) * 12
  );
  if (player.flashlightOn && player.battery > 0) {
    let beam = 2.85;
    if (player.battery < 20 && Math.random() < (0.14 + (20 - player.battery) * 0.025)) beam *= 0.18;
    flashlight.intensity = beam;
  } else {
    flashlight.intensity = 0;
  }
}

function updateSanity(dt, entityDist, mode) {
  if (settings.mode === 'explore') return;
  if (entityDist < 15) {
    player.sanity = Math.max(0, player.sanity - (1 - entityDist / 15) * (entity.state === 'HUNT' ? 14 : 6) * mode.drain * dt);
  } else if (!player.flashlightOn || game.lightsOut) {
    player.sanity = Math.max(10, player.sanity - 1.4 * mode.drain * dt);
  } else {
    player.sanity = Math.min(100, player.sanity + 1.6 * dt);
  }
  updateHallucination(dt);
}

/** Low sanity: a dark silhouette flickers into view at the edge of the screen. */
function updateHallucination(dt) {
  const shadow = gfx.shadow;
  if (!shadow) return;
  if (player.sanity >= 42) { shadow.visible = false; return; }
  if (game.hallucinationTimer > 0) {
    game.hallucinationTimer -= dt;
    if (game.hallucinationTimer <= 0) shadow.visible = false;
  } else if (Math.random() < dt * 0.16) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const angle = player.yaw + side * 0.68;
    const hx = player.pos.x - Math.sin(angle) * 7.2;
    const hz = player.pos.z - Math.cos(angle) * 7.2;
    const hc = worldToCell(hx, hz);
    if (isWalkable(hc.gx, hc.gz)) {
      shadow.position.set(hx, 0, hz);
      shadow.lookAt(player.pos.x, 0, player.pos.z);
      shadow.visible = true;
      game.hallucinationTimer = 0.28 + Math.random() * 0.25;
      sound.playSanityWhisper();
    }
  }
}
