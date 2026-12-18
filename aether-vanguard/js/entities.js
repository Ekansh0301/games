/* global THREE */
// Factories for everything that flies at the player. Each returns a plain entity object:
// { mesh, ...state, ownMaterials? }. Shared geometry/materials come from Assets.
import { BOUNDS } from './config.js';

const rand = (min, max) => min + Math.random() * (max - min);
const spread = (range) => (Math.random() - 0.5) * range;
const clamp = THREE.MathUtils.clamp;

export function createPlayerLaser(assets, origin, vel, isTriple) {
  const kit = isTriple ? assets.laser.triple : assets.laser.normal;
  const bolt = new THREE.Group();
  bolt.add(new THREE.Mesh(assets.laser.coreGeo, assets.laser.coreMat));
  bolt.add(new THREE.Mesh(assets.laser.glowGeo, kit.glowMat));
  const flare = new THREE.Sprite(kit.flareMat);
  flare.scale.set(1.5, 1.5, 1);
  bolt.add(flare);
  bolt.position.copy(origin);
  return { mesh: bolt, vel, life: 1.45, damage: isTriple ? 1.15 : 1 };
}

export function createAsteroid(assets, sector, shipPos) {
  const geo = assets.asteroidGeos[Math.floor(Math.random() * assets.asteroidGeos.length)];
  const isLarge = Math.random() < Math.min(0.45, 0.22 + sector * 0.04);
  const radius = isLarge ? rand(2.6, 4.7) : rand(1.25, 2.4);
  const material = assets.createAsteroidMaterial(isLarge);
  const mesh = new THREE.Mesh(geo, material);
  mesh.scale.setScalar(radius);

  // Bias some asteroids toward the player's lane so dodging and shooting both matter.
  const aimed = Math.random() < 0.38;
  const x = aimed
    ? clamp(shipPos.x + spread(14), -BOUNDS.x - 4, BOUNDS.x + 4)
    : spread(BOUNDS.x * 2.6);
  const y = aimed
    ? clamp(shipPos.y + spread(9), -BOUNDS.y - 2, BOUNDS.y + 2)
    : spread(BOUNDS.y * 2.5);
  mesh.position.set(x, y, -255 - Math.random() * 55);
  mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);

  return {
    mesh,
    ownMaterials: [material],
    material,
    radius: radius * 0.96,
    hp: isLarge ? 3 : 1,
    isLarge,
    vel: new THREE.Vector3(spread(4.5), spread(3), 14 + Math.random() * 16 + sector * 3.5),
    rotSpeed: new THREE.Vector3(spread(2.2), spread(2.2), spread(1.8)),
    hitFlash: 0,
    evaded: false,
    closeCalled: false
  };
}

export function createEnemy(assets, sector) {
  const e = assets.enemy;
  const material = assets.createEnemyMaterial();
  const group = new THREE.Group();

  const core = new THREE.Mesh(e.coreGeo, material);
  core.scale.set(1.1, 0.72, 1.85);
  group.add(core);
  const eye = new THREE.Mesh(e.eyeGeo, e.crimsonMat);
  eye.position.set(0, 0.1, 1.35);
  group.add(eye);

  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(e.wingGeo, material);
    wing.position.set(side * 1.55, 0, -0.15);
    wing.rotation.z = side * 0.32;
    wing.rotation.y = side * -0.25;
    group.add(wing);
    const edge = new THREE.Mesh(e.edgeGeo, e.crimsonMat);
    edge.position.set(side * 1.55, 0.05, 0.45);
    edge.rotation.z = side * 0.32;
    edge.rotation.y = side * -0.25;
    group.add(edge);
  });

  const glow = new THREE.Sprite(e.glowMat);
  glow.scale.set(3.4, 3.4, 1);
  group.add(glow);

  const startX = spread(BOUNDS.x * 1.7);
  const startY = spread(BOUNDS.y * 1.6);
  group.position.set(startX, startY, -240);

  return {
    mesh: group,
    ownMaterials: [material],
    material,
    radius: 2.25,
    hp: 2 + Math.floor((sector - 1) / 3),
    phase: Math.random() * Math.PI * 2,
    anchorX: startX,
    anchorY: startY,
    fireTimer: 0.9 + Math.random() * 0.8,
    hoverZ: -56 - Math.random() * 34,
    engagedTime: 0,
    hitFlash: 0
  };
}

export function createEnemyBolt(assets, origin, target, speed) {
  const e = assets.enemy;
  const bolt = new THREE.Group();
  bolt.add(new THREE.Mesh(e.boltGeo, e.boltMat));
  const halo = new THREE.Sprite(e.boltHaloMat);
  halo.scale.set(2.5, 2.5, 1);
  bolt.add(halo);
  bolt.position.copy(origin);
  const vel = target.clone().sub(bolt.position).normalize().multiplyScalar(speed);
  return { mesh: bolt, vel, radius: 0.72, life: 3.4 };
}

export function createWarpRing(assets) {
  const r = assets.warpRing;
  const group = new THREE.Group();
  group.add(new THREE.Mesh(r.torusGeo, r.torusMat));
  group.add(new THREE.Mesh(r.outerGeo, r.outerMat));
  group.add(new THREE.Mesh(r.portalGeo, r.portalMat));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const node = new THREE.Mesh(r.nodeGeo, r.nodeMat);
    node.position.set(Math.cos(a) * 5.4, Math.sin(a) * 5.4, 0);
    group.add(node);
  }
  group.position.set(spread(BOUNDS.x * 1.4), spread(BOUNDS.y * 1.35), -260);
  return { mesh: group, radius: 5.4, passed: false, rotSpeed: (Math.random() < 0.5 ? 1 : -1) * 1.4 };
}

export function createPowerup(assets, shield, forcedPos = null) {
  const type = shield < 65 && Math.random() < 0.6 ? 'shield' : (Math.random() < 0.5 ? 'shield' : 'triple');
  const kit = assets.powerup[type];
  const group = new THREE.Group();
  const core = new THREE.Mesh(kit.coreGeo, kit.coreMat);
  group.add(core);
  const r1 = new THREE.Mesh(kit.gyroGeo, kit.ringMat);
  const r2 = new THREE.Mesh(kit.gyroGeo, kit.ringMat);
  r2.rotation.x = Math.PI / 2;
  group.add(r1, r2);
  const halo = new THREE.Sprite(kit.haloMat);
  halo.scale.set(5.2, 5.2, 1);
  group.add(halo);

  if (forcedPos) group.position.copy(forcedPos);
  else group.position.set(spread(BOUNDS.x * 1.45), spread(BOUNDS.y * 1.35), -235);

  return { mesh: group, core, r1, r2, type, radius: 2.4 };
}
