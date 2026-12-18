// Pooled dynamic ceiling lights, fluorescent flicker, CRT glow and sparks.

import { WALL_HEIGHT, QUALITY } from './config.js';
import { settings, world } from './state.js';

// (Re)create the pool of dynamic point lights for the current quality tier.
// Changing the light count changes shader programs, so materials are flagged.
export function initLightPool() {
  world.lightPool.forEach((l) => world.scene.remove(l));
  world.lightPool = [];
  for (let i = 0; i < QUALITY[settings.quality].lights; i++) {
    const pl = new THREE.PointLight(0xfff1be, 0, 14.5, 1.55);
    world.scene.add(pl);
    world.lightPool.push(pl);
  }
  world.scene.traverse((obj) => {
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => { m.needsUpdate = true; });
    }
  });
}

const nearest = [];

// Returns { lightPresence, flickerSpike } used to modulate the audio hum.
export function updateCeilingLights(dt, refPos) {
  let flickerSpike = 0;
  const baseIntensity = settings.difficulty === 'nightmare' ? 0.72 : 1.02;

  for (let i = 0; i < world.monitors.length; i++) {
    const b = 0.45 + Math.random() * 0.45;
    world.monitors[i].color.setRGB(b * 0.72, b * 0.92, b * 0.88);
  }

  for (let i = 0; i < world.fixtures.length; i++) {
    const cf = world.fixtures[i];
    if (cf.type !== 'flicker') continue;
    cf.flickerTimer -= dt;
    if (cf.flickerTimer <= 0) {
      if (Math.random() < 0.35) {
        cf.intensity = 0.08 + Math.random() * 0.25;
        cf.flickerTimer = 0.04 + Math.random() * 0.14;
      } else {
        cf.intensity = 0.85 + Math.random() * 0.25;
        cf.flickerTimer = 0.06 + Math.random() * 0.48;
      }
    }
    if (cf.mesh) {
      const v = Math.min(1, cf.intensity);
      cf.mesh.material.color.setRGB(v, v * 0.96, v * 0.82);
    }
  }

  // Hand the nearest fixtures to the dynamic light pool
  nearest.length = 0;
  for (let i = 0; i < world.fixtures.length; i++) {
    const cf = world.fixtures[i];
    const dSq = (cf.x - refPos.x) ** 2 + (cf.z - refPos.z) ** 2;
    if (dSq < 26 * 26) nearest.push({ cf, dSq });
  }
  nearest.sort((a, b) => a.dSq - b.dSq);

  let lightPresence = 0;
  for (let i = 0; i < world.lightPool.length; i++) {
    const pl = world.lightPool[i];
    if (i < nearest.length) {
      const { cf, dSq } = nearest[i];
      pl.position.set(cf.x, WALL_HEIGHT - 0.38, cf.z);
      pl.intensity = baseIntensity * cf.intensity;
      if (dSq < 64) {
        lightPresence = Math.max(lightPresence, cf.intensity * (1 - Math.sqrt(dSq) / 8));
        if (cf.type === 'flicker' && cf.intensity < 0.5) flickerSpike = 1.0;
      }
    } else {
      pl.intensity = 0;
    }
  }

  for (let i = world.sparks.length - 1; i >= 0; i--) {
    const s = world.sparks[i];
    s.life -= dt;
    s.vel.y -= 9.8 * dt;
    s.mesh.position.addScaledVector(s.vel, dt);
    if (s.life <= 0) {
      if (world.group) world.group.remove(s.mesh);
      world.sparks.splice(i, 1);
    }
  }

  return { lightPresence, flickerSpike };
}
