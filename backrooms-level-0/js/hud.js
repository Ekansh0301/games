// Camcorder HUD: timecode, meters, EMF tracker, compass, minimap, threat
// indicator, captions, toasts and the interaction prompt.

import { GRID_SIZE, CELL_WALL, TOTAL_BREAKERS, TIMECODE_START_SEC } from './config.js';
import { settings, game, player, world, input } from './state.js';
import { worldToCell } from './maze.js';
import { entity } from './entity.js';
import { dom } from './dom.js';

// ---- cached DOM writers: skip no-op writes, the HUD updates every frame ----
const textCache = new WeakMap();
function setText(el, value) {
  if (textCache.get(el) !== value) {
    el.textContent = value;
    textCache.set(el, value);
  }
}
const styleCache = new WeakMap();
function setStyle(el, prop, value) {
  const key = prop + '|' + value;
  if (styleCache.get(el) !== key) {
    el.style[prop] = value;
    styleCache.set(el, key);
  }
}
const TAU = Math.PI * 2;

export function formatMMSS(sec) {
  const total = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// ---- toast ----
let toastTimer = 0;
export function showToast(msg, duration = 3.2) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('visible');
  toastTimer = duration;
}

// ---- captions (throttled per cue key) ----
let captionTimer = 0;
const captionLast = new Map();
export function showCaption(text, key = text, cooldown = 3) {
  if (!settings.captions) return;
  const now = performance.now() / 1000;
  if (now - (captionLast.get(key) ?? -999) < cooldown) return;
  captionLast.set(key, now);
  dom.captions.textContent = text;
  dom.captions.classList.remove('hidden');
  captionTimer = 2.6;
}

// ---- interaction prompt ----
export function setPrompt(info) {
  if (!info) {
    dom.crosshair.classList.remove('interactive');
    dom.prompt.classList.remove('visible');
    document.getElementById('mob-interact').classList.remove('usable');
    return;
  }
  dom.crosshair.classList.add('interactive');
  setText(dom.promptText, info.text);
  dom.prompt.classList.toggle('locked', !info.usable);
  dom.prompt.classList.toggle('touch', input.isTouch);
  dom.prompt.classList.add('visible');
  document.getElementById('mob-interact').classList.toggle('usable', info.usable);
}

// Show or hide HUD-only widgets according to settings.
export function applyHudSettings() {
  dom.minimap.classList.toggle('on', settings.minimap);
  if (!settings.captions) dom.captions.classList.add('hidden');
}

function updateTimecode() {
  const totalSec = Math.floor(TIMECODE_START_SEC + game.elapsed);
  const hh24 = Math.floor((totalSec / 3600) % 24);
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  const mm = Math.floor((totalSec / 60) % 60);
  const ss = totalSec % 60;
  setText(dom.timestamp,
    `1996-08-14 ${String(hh12).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')} ${hh24 >= 12 ? 'PM' : 'AM'}`);
}

// Bearing of a world point relative to where the player faces (positive = to the left).
function relativeBearing(target) {
  const dx = target.x - player.pos.x;
  const dz = target.z - player.pos.z;
  let rel = Math.atan2(-dx, -dz) - player.yaw;
  rel = ((rel + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return rel;
}

function updateObjective() {
  const powered = game.breakersPowered;
  const ready = powered >= TOTAL_BREAKERS;
  setText(dom.objective, ready ? 'EXIT UNLOCKED — FIND THE EXIT!' : `${powered} / ${TOTAL_BREAKERS} BREAKERS`);
  dom.objective.classList.toggle('exit-ready', ready);

  const scanKey = input.isTouch ? 'EMF SCAN' : '[Q] EMF SCAN';
  let hint = '';
  if (player.emfCooldown <= 0 && player.emfActiveTimer <= 0) {
    hint = ready ? `${scanKey} TO LOCATE THE EXIT` : `${scanKey} TO LOCATE THE NEXT BREAKER`;
  }
  setText(dom.hint, hint);
}

function updateCompass() {
  let target = null;
  let label = '';
  const always = settings.compass;
  if (player.emfActiveTimer > 0 && player.emfTargetPos) {
    target = player.emfTargetPos;
    label = player.emfLabel;
  } else if (always) {
    const ready = game.breakersPowered >= TOTAL_BREAKERS;
    const best = ready ? (world.exitDoor && world.exitDoor.worldPos) : nearestBreaker();
    if (best) {
      target = best;
      label = ready ? 'EXIT' : 'BREAKER';
    }
  }
  const show = Boolean(target) && !(settings.mode === 'survival' && entity.active && entityDistance() < 14);
  dom.compass.classList.toggle('hidden', !show);
  if (!show) return;

  const rel = relativeBearing(target);
  const pct = Math.max(3, Math.min(97, 50 - (rel / (Math.PI / 2)) * 50));
  setStyle(dom.compassMarker, 'left', `${pct.toFixed(1)}%`);
  setText(dom.compassMarker, Math.abs(rel) > Math.PI / 2 ? (rel > 0 ? '◀' : '▶') : '▼');
  const dist = Math.round(Math.hypot(target.x - player.pos.x, target.z - player.pos.z));
  setText(dom.compassLabel, `${label} ${dist}m`);
  dom.compass.classList.toggle('is-exit', label === 'EXIT');
}

function nearestBreaker() {
  let best = null;
  let bestD = Infinity;
  for (const item of world.interactables) {
    if (item.type === 'breaker' && !item.activated) {
      const d = item.worldPos.distanceToSquared(player.pos);
      if (d < bestD) { bestD = d; best = item.worldPos; }
    }
  }
  return best;
}

function entityDistance() {
  return Math.hypot(player.pos.x - entity.pos.x, player.pos.z - entity.pos.z);
}

// Escalating warning so the player is never killed without a telegraph.
function updateThreat(entityDist) {
  let cls = '';
  let text = '';
  if (settings.mode === 'survival' && entity.active) {
    if (entity.state === 'NOTICE' || entity.state === 'HUNT') {
      cls = 'alert';
      text = 'IT SEES YOU — BREAK LINE OF SIGHT';
    } else if (entity.state === 'INVESTIGATE' && entityDist < 26) {
      cls = 'warn';
      text = 'IT HEARD SOMETHING — STAY QUIET';
    } else if (entityDist < 20 && game.graceTimer <= 0) {
      cls = 'warn';
      text = 'STATIC RISING — SOMETHING IS NEAR';
    }
  }
  dom.threat.classList.toggle('alert', cls === 'alert');
  dom.threat.classList.toggle('warn', cls === 'warn');
  if (text) setText(dom.threat, text);
}

function updateEmf(entityDist) {
  const interference = settings.mode === 'survival' && entityDist < 14;
  if (interference) {
    dom.emfPanel.classList.remove('active');
    dom.emfPanel.classList.add('haywire');
    dom.emfArrow.style.transform = `rotate(${(Math.random() - 0.5) * 6.28}rad)`;
    setText(dom.emfReadout, 'EMF: ERR // 99.9mG');
    dom.emfBars.forEach((bar) => {
      const lit = Math.random() < 0.78;
      bar.classList.toggle('lit', lit);
      bar.classList.toggle('warn', lit);
    });
  } else if (player.emfActiveTimer > 0 && player.emfTargetPos) {
    dom.emfPanel.classList.remove('haywire');
    dom.emfPanel.classList.add('active');
    const dx = player.emfTargetPos.x - player.pos.x;
    const dz = player.emfTargetPos.z - player.pos.z;
    const dist = Math.round(Math.hypot(dx, dz));
    // Arrow rotates clockwise on screen; a target on the left needs a counter-clockwise turn
    dom.emfArrow.style.transform = `rotate(${-relativeBearing(player.emfTargetPos)}rad)`;
    setText(dom.emfReadout, `${player.emfLabel}: ${dist}m`);
    const level = Math.max(1, Math.min(5, Math.ceil((1 - Math.min(dist, 75) / 75) * 5)));
    dom.emfBars.forEach((bar, idx) => {
      bar.classList.toggle('lit', idx < level);
      bar.classList.toggle('warn', idx < level && level >= 4);
    });
  } else {
    dom.emfPanel.classList.remove('active', 'haywire');
    dom.emfArrow.style.transform = 'rotate(0deg)';
    dom.emfBars.forEach((bar) => bar.classList.remove('lit', 'warn'));
    setText(dom.emfReadout, player.emfCooldown > 0
      ? `EMF RECHARGE: ${Math.ceil(player.emfCooldown)}s`
      : (input.isTouch ? 'EMF READY' : 'EMF: [Q] SCAN'));
  }
}

// ---- minimap (explored cells only; no entity marker) ----
const MINI_CELL = 4;
let miniTimer = 0;
function drawMinimap(dt) {
  if (!settings.minimap || !world.explored) return;
  miniTimer -= dt;
  if (miniTimer > 0) return;
  miniTimer = 0.12;

  const c = dom.minimap;
  const ctx = c.getContext('2d');
  const px = GRID_SIZE * MINI_CELL;
  if (c.width !== px) { c.width = px; c.height = px; }
  ctx.clearRect(0, 0, px, px);
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      if (!world.explored[gz * GRID_SIZE + gx]) continue;
      ctx.fillStyle = world.grid[gz][gx] === CELL_WALL ? 'rgba(90,80,40,0.85)' : 'rgba(210,196,120,0.35)';
      ctx.fillRect(gx * MINI_CELL, gz * MINI_CELL, MINI_CELL, MINI_CELL);
    }
  }
  // Breakers and the exit show once their cell has been seen
  for (const item of world.interactables) {
    if (item.type !== 'breaker' && item.type !== 'exit') continue;
    const cell = worldToCell(item.worldPos.x, item.worldPos.z);
    if (!world.explored[cell.gz * GRID_SIZE + cell.gx]) continue;
    ctx.fillStyle = item.type === 'exit' ? '#6aff8c' : (item.activated ? '#6aff8c' : '#ff5148');
    ctx.fillRect(cell.gx * MINI_CELL - 1, cell.gz * MINI_CELL - 1, MINI_CELL + 2, MINI_CELL + 2);
  }
  // Player arrow
  const half = (GRID_SIZE * 4.2) / 2;
  const mx = ((player.pos.x + half) / 4.2) * MINI_CELL;
  const mz = ((player.pos.z + half) / 4.2) * MINI_CELL;
  ctx.save();
  ctx.translate(mx, mz);
  ctx.rotate(-player.yaw);
  ctx.fillStyle = '#fff3a6';
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(3.5, 4);
  ctx.lineTo(-3.5, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function updateHud(dt, entityDist) {
  updateTimecode();
  updateObjective();

  const bPct = Math.ceil(player.battery);
  setText(dom.battPct, `${bPct}%`);
  setStyle(dom.battFill, 'width', `${bPct}%`);
  setStyle(dom.battFill, 'backgroundColor', bPct < 20 ? '#ff4a42' : (bPct < 45 ? '#e6b84c' : '#e9df9e'));

  const stPct = Math.round(player.stamina);
  setStyle(dom.staminaBar, 'width', `${stPct}%`);
  setText(dom.staminaVal, `${stPct}%`);
  const saPct = Math.round(player.sanity);
  setStyle(dom.sanityBar, 'width', `${saPct}%`);
  setText(dom.sanityVal, `${saPct}%`);
  setStyle(dom.sanityBar, 'backgroundColor', saPct < 35 ? '#ff5952' : '#8fd4c1');

  if (player.isHidden) {
    setText(dom.stealth, '[CROUCHED // LIGHT OFF — HIDDEN]');
    setStyle(dom.stealth, 'color', '#86f09c');
  } else if (player.crouching) {
    setText(dom.stealth, '[CROUCHING — LOW NOISE]');
    setStyle(dom.stealth, 'color', '#d9cf89');
  } else if (player.sprinting) {
    setText(dom.stealth, '[SPRINTING — HIGH NOISE]');
    setStyle(dom.stealth, 'color', '#ff877a');
  } else {
    setText(dom.stealth, '');
  }

  updateEmf(entityDist);
  updateCompass();
  updateThreat(entityDist);
  drawMinimap(dt);

  dom.lockHint.classList.toggle('hidden', input.isTouch || input.locked);

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) dom.toast.classList.remove('visible');
  }
  if (captionTimer > 0) {
    captionTimer -= dt;
    if (captionTimer <= 0) dom.captions.classList.add('hidden');
  }
}
