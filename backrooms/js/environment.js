// Per-frame environment: pooled ceiling point lights (with smooth hand-over), flicker,
// Level 0 CRT monitors and breaker sparks, Level 1 blackouts, Level 2 steam, Level 37 water and portal.
import { THREE } from './three.js';
import { MAX_POOL_LIGHTS, QUALITY } from './config.js';
import { game, gfx } from './state.js';
import { settings } from './storage.js';
import { sound } from './audio.js';
import { showToast, dom } from './hud.js';
import { TexBank } from './textures.js';

const slots = [];            // {light, owner, fade, lastI}
let activeSlotCount = MAX_POOL_LIGHTS;
const nearBuf = [];
const LIGHT_RADIUS_SQ = 25 * 25;
const steamGeo = new THREE.SphereGeometry(0.16, 6, 6);

export function initLightPool() {
  slots.forEach((s) => gfx.scene.remove(s.light));
  slots.length = 0;
  for (let i = 0; i < MAX_POOL_LIGHTS; i++) {
    const light = new THREE.PointLight(0xfff2c2, 0, 15, 1.5);
    gfx.scene.add(light);
    slots.push({ light, owner: null, fade: 0, lastI: 1 });
  }
  setLightQuality(settings.quality);
}

/** Quality tier -> number of pooled lights. Hidden lights leave the shader entirely. */
export function setLightQuality(quality) {
  activeSlotCount = QUALITY[quality].lights;
  slots.forEach((s, i) => {
    const on = i < activeSlotCount;
    if (s.light.visible !== on) s.light.visible = on;
    if (!on) { if (s.owner) s.owner.slot = null; s.owner = null; s.fade = 0; s.light.intensity = 0; }
  });
}

function updateFlicker(dt) {
  for (let i = 0; i < game.ceilingLights.length; i++) {
    const cl = game.ceilingLights[i];
    if (cl.type !== 'flicker') continue;
    cl.timer -= dt;
    if (cl.timer <= 0) {
      if (Math.random() < 0.36) { cl.intensity = 0.08 + Math.random() * 0.2; cl.timer = 0.04 + Math.random() * 0.14; }
      else { cl.intensity = 0.85 + Math.random() * 0.25; cl.timer = 0.07 + Math.random() * 0.48; }
    }
    const mul = game.lightsOut ? 0.05 : cl.intensity;
    cl.mesh.material.color.setRGB(cl.baseColor.r * mul, cl.baseColor.g * mul, cl.baseColor.b * mul);
  }
}

/**
 * Keeps the nearest N ceiling lights lit. A slot only hands over to a new light after its
 * previous light faded out, so nothing pops when the nearest set changes.
 */
function updateLightPool(dt, ref) {
  const cfg = game.levelCfg;
  const baseI = cfg.lightIntensity * (settings.mode === 'nightmare' ? 0.72 : 1.0);

  nearBuf.length = 0;
  for (let i = 0; i < game.ceilingLights.length; i++) {
    const cl = game.ceilingLights[i];
    const dSq = (cl.x - ref.x) ** 2 + (cl.z - ref.z) ** 2;
    if (dSq < LIGHT_RADIUS_SQ) { cl.dSq = dSq; nearBuf.push(cl); }
  }
  nearBuf.sort((a, b) => a.dSq - b.dSq);
  const wantCount = Math.min(activeSlotCount, nearBuf.length);

  // release owners that dropped out of the nearest set
  for (let s = 0; s < activeSlotCount; s++) {
    const slot = slots[s];
    if (!slot.owner) continue;
    const rank = nearBuf.indexOf(slot.owner);
    if (rank < 0 || rank >= wantCount) { slot.owner.slot = null; slot.owner = null; }
  }
  // give free slots (fully faded) to newly wanted lights
  for (let i = 0; i < wantCount; i++) {
    const cl = nearBuf[i];
    if (cl.slot) continue;
    for (let s = 0; s < activeSlotCount; s++) {
      const slot = slots[s];
      if (!slot.owner && slot.fade < 0.02) {
        slot.owner = cl; cl.slot = slot; slot.fade = 0;
        slot.light.position.set(cl.x, cl.y, cl.z);
        slot.light.color.setHex(cfg.lightColor);
        break;
      }
    }
  }
  const k = Math.min(1, dt * 9);
  for (let s = 0; s < activeSlotCount; s++) {
    const slot = slots[s];
    const target = slot.owner && !game.lightsOut ? 1 : 0;
    slot.fade += (target - slot.fade) * k;
    if (slot.owner) slot.lastI = slot.owner.intensity;
    slot.light.intensity = slot.fade < 0.01 ? 0 : baseI * slot.lastI * slot.fade;
  }
}

/** Level 1: every ~40 s the lights die for 12 s; ambient light fades with them. */
export function updateLightsOut(dt) {
  if (!game.levelCfg.hasLightsOut) return;
  game.lightsOutTimer -= dt;
  if (game.lightsOutTimer <= 0) {
    game.lightsOut = !game.lightsOut;
    game.lightsOutTimer = game.lightsOut ? 12.0 : 40.0;
    sound.playLightsOutThump(game.lightsOut);
    dom.lightsOut.style.display = game.lightsOut ? 'block' : 'none';
    showToast(game.lightsOut ? 'POWER FAILURE — LIGHTS OUT! THE STALKER IS FASTER!' : 'AUXILIARY WAREHOUSE LIGHTS RESTORED', 3.4);
  }
}

export function updateEnvironment(dt, refPos) {
  const cfg = game.levelCfg;
  const isNightmare = settings.mode === 'nightmare';

  updateFlicker(dt);

  // Abandoned CRT monitors (Level 0) hum with static
  for (let i = 0; i < game.monitors.length; i++) {
    const b = 0.45 + Math.random() * 0.45;
    game.monitors[i].color.setRGB(b * 0.72, b * 0.92, b * 0.88);
  }

  // Breaker / valve sparks
  for (let i = game.sparks.length - 1; i >= 0; i--) {
    const sp = game.sparks[i];
    sp.life -= dt;
    sp.vel.y -= 9.8 * dt;
    sp.mesh.position.addScaledVector(sp.vel, dt);
    if (sp.life <= 0) {
      if (sp.mesh.parent) sp.mesh.parent.remove(sp.mesh);
      sp.mesh.material.dispose(); // geometry is the shared sparkGeo
      game.sparks.splice(i, 1);
    }
  }

  if (cfg.hasLightsOut) {
    const targetHemi = game.lightsOut ? 0.025 : cfg.hemiIntensity * (isNightmare ? 0.72 : 1.0);
    gfx.hemi.intensity += (targetHemi - gfx.hemi.intensity) * Math.min(1, dt * 8);
  }

  updateLightPool(dt, refPos);

  // Level 2 steam vents
  if (game.levelIdx === 2 && game.steamVents.length > 0) {
    for (let i = 0; i < game.steamVents.length; i++) {
      const sv = game.steamVents[i];
      sv.timer -= dt;
      if (sv.timer > 0) continue;
      sv.timer = 0.22 + Math.random() * 0.35;
      if (Math.hypot(sv.x - refPos.x, sv.z - refPos.z) < 20 && game.particles.length < 40) {
        const pm = new THREE.Mesh(steamGeo, new THREE.MeshBasicMaterial({ color: 0xe6ecee, transparent: true, opacity: 0.42 }));
        pm.position.set(sv.x, sv.y, sv.z);
        gfx.world.add(pm);
        game.particles.push({
          mesh: pm,
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.7, -0.55 - Math.random() * 0.4, (Math.random() - 0.5) * 0.7),
          life: 1.1
        });
      }
    }
  }
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.scale.multiplyScalar(1 + dt * 1.4);
    p.mesh.material.opacity = Math.max(0, p.life * 0.35);
    if (p.life <= 0) {
      gfx.world.remove(p.mesh);
      p.mesh.material.dispose(); // geometry is the shared steamGeo
      game.particles.splice(i, 1);
    }
  }

  if (game.waterMesh) {
    TexBank.water.offset.x = (TexBank.water.offset.x + dt * 0.035) % 1;
    TexBank.water.offset.y = (TexBank.water.offset.y + dt * 0.022) % 1;
    game.waterMesh.position.y = 0.21 + Math.sin(game.time * 2.1) * 0.015;
  }
  if (game.riftPortal && game.exitObj && game.exitObj.unlocked) {
    const pulse = 0.85 + Math.sin(game.time * 6.5) * 0.15;
    game.riftPortal.material.color.setRGB(0.55 * pulse, 1.0 * pulse, 1.0 * pulse);
  }
}
