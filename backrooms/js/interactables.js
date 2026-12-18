// Builders for everything the player can interact with (exit, objectives, pickups, notes)
// plus the per-frame target picking and idle animation of those objects.
import { THREE } from './three.js';
import { game, gfx } from './state.js';
import { TexBank } from './textures.js';

export function buildExitObject(spot, cfg) {
  const g = new THREE.Group();
  g.position.set(spot.x, 0, spot.z);
  g.rotation.y = spot.rotY;

  if (cfg.index === 3) {
    // Level 37: Final Reality Rift Portal Frame + Swirling Energy Core
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b6872, metalness: 0.7, roughness: 0.25 });
    const archL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.9, 0.34), frameMat); archL.position.set(-0.92, 1.45, 0.14);
    const archR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.9, 0.34), frameMat); archR.position.set(0.92, 1.45, 0.14);
    const archT = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 0.34), frameMat); archT.position.set(0, 2.85, 0.14);
    g.add(archL, archR, archT);

    const riftMat = new THREE.MeshBasicMaterial({ color: 0x1a3842, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    game.riftPortal = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 2.6), riftMat);
    game.riftPortal.position.set(0, 1.42, 0.14);
    g.add(game.riftPortal);
  } else {
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 2.55, 0.14),
      new THREE.MeshStandardMaterial({ map: TexBank.exitDoor, roughness: 0.55, metalness: 0.4 })
    );
    door.position.set(0, 1.28, 0.07);
    g.add(door);
  }

  const signMat = new THREE.MeshBasicMaterial({ map: TexBank.signLocked });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.14), signMat);
  sign.position.set(0, 2.88, 0.12);
  g.add(sign);

  const beacon = new THREE.PointLight(0xff3024, 0.95, 9, 1.6);
  beacon.position.set(0, 2.75, 0.6);
  g.add(beacon);

  gfx.world.add(g);

  game.exitObj = {
    type: 'exit',
    worldPos: new THREE.Vector3(spot.x, 1.45, spot.z),
    mesh: g,
    unlocked: false,
    signMat,
    beacon
  };
  game.interactables.push(game.exitObj);
}

export function buildWallObjective(spot, objType, num) {
  const g = new THREE.Group();
  const mountY = objType === 'drain' ? 1.05 : 1.45;
  g.position.set(spot.x, mountY, spot.z);
  g.rotation.y = spot.rotY;

  let animPart = null;
  let ledMat = new THREE.MeshBasicMaterial({ color: 0xff3026 });
  let label = '';

  if (objType === 'breaker') {
    label = `[E] FLIP CIRCUIT BREAKER #${num}`;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.7, 0.16), new THREE.MeshStandardMaterial({ color: 0x3b3f3d, roughness: 0.6, metalness: 0.45 }));
    box.position.z = 0.08; g.add(box);
    animPart = new THREE.Group(); animPart.position.set(0, -0.05, 0.17);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), new THREE.MeshStandardMaterial({ color: 0xa2a8a4, metalness: 0.7 }));
    arm.position.y = 0.11;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: 0xcc3830 }));
    grip.position.y = 0.22;
    animPart.add(arm, grip); animPart.rotation.x = 0.55; g.add(animPart);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), ledMat);
    led.position.set(0, 0.24, 0.18); g.add(led);
  } else if (objType === 'valve') {
    label = `[E] TURN PRESSURE VALVE #${num}`;
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x4b423c, metalness: 0.6 }));
    mount.rotation.x = Math.PI / 2; mount.position.z = 0.12; g.add(mount);
    animPart = new THREE.Group(); animPart.position.z = 0.24;
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd92c24, roughness: 0.4, metalness: 0.35 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 8, 18), redMat);
    const sp1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.035), redMat);
    const sp2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.46, 0.035), redMat);
    animPart.add(rim, sp1, sp2); g.add(animPart);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), ledMat);
    led.position.set(0, 0.36, 0.1); g.add(led);
  } else {
    // Level 37 Submerged Drainage Switch
    label = `[E] ACTIVATE DRAINAGE SWITCH #${num}`;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.16), new THREE.MeshStandardMaterial({ color: 0xd4b632, roughness: 0.4, metalness: 0.35 }));
    panel.position.z = 0.08; g.add(panel);
    animPart = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x262e30 }));
    animPart.rotation.x = Math.PI / 2; animPart.position.set(0, -0.05, 0.18); g.add(animPart);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), ledMat);
    led.position.set(0, 0.2, 0.18); g.add(led);
  }

  const glow = new THREE.PointLight(0xff3828, 0.72, 6.0, 1.7);
  glow.position.set(0, 0.22, 0.42);
  g.add(glow);
  gfx.world.add(g);

  game.interactables.push({
    type: 'objective',
    objType,
    label,
    mesh: g,
    worldPos: new THREE.Vector3(spot.x, mountY, spot.z),
    done: false,
    animPart,
    ledMat,
    glow
  });
}

export function buildFuseCrate(pos, num) {
  const g = new THREE.Group();
  g.position.set(pos.x, 0, pos.z);

  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), new THREE.MeshStandardMaterial({ map: TexBank.crate, roughness: 0.85 }));
  crate.position.y = 0.425;
  g.add(crate);
  game.colliders.push({ minX: pos.x - 0.48, maxX: pos.x + 0.48, minZ: pos.z - 0.48, maxZ: pos.z + 0.48, lowCover: true });

  // Glowing cyan-yellow Power Fuse Cell resting on top
  const fuseMesh = new THREE.Group();
  fuseMesh.position.y = 1.02;
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.34, 12),
    new THREE.MeshBasicMaterial({ color: 0x62f7ff })
  );
  const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0x3b4044, metalness: 0.8 }));
  cap1.position.y = 0.16;
  const cap2 = cap1.clone(); cap2.position.y = -0.16;
  fuseMesh.add(core, cap1, cap2);
  g.add(fuseMesh);

  const glow = new THREE.PointLight(0x52f2ff, 0.95, 6.5, 1.6);
  glow.position.set(0, 1.25, 0);
  g.add(glow);
  gfx.world.add(g);

  game.interactables.push({
    type: 'objective',
    objType: 'fuse',
    label: `[E] TAKE POWER FUSE CELL #${num}`,
    mesh: g,
    fuseMesh,
    glow,
    worldPos: new THREE.Vector3(pos.x, 1.02, pos.z),
    done: false
  });
}

/** Level 0 office debris: fallen ceiling tiles, overturned chairs and flickering CRT monitors. */
export function buildRetroDebris(pos, variant) {
  const ox = (Math.random() - 0.5) * 1.5;
  const oz = (Math.random() - 0.5) * 1.5;
  const type = variant % 3;

  if (type === 0) {
    const tile = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.03, 0.95),
      new THREE.MeshStandardMaterial({ map: TexBank.l0Tile, roughness: 0.95 })
    );
    tile.position.set(pos.x + ox, 0.02, pos.z + oz);
    tile.rotation.set((Math.random() - 0.5) * 0.08, Math.random() * Math.PI, (Math.random() - 0.5) * 0.08);
    gfx.world.add(tile);
  } else if (type === 1) {
    const chair = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x595e5c, roughness: 0.5, metalness: 0.65 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.44), metalMat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.04), metalMat);
    back.position.set(0, 0.2, -0.2);
    chair.add(seat, back);
    const legGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6);
    for (const lx of [-0.19, 0.19]) {
      for (const lz of [-0.19, 0.19]) {
        const leg = new THREE.Mesh(legGeo, metalMat);
        leg.position.set(lx, -0.22, lz);
        chair.add(leg);
      }
    }
    chair.position.set(pos.x + ox, 0.22, pos.z + oz);
    chair.rotation.set(Math.PI * 0.46, Math.random() * Math.PI * 2, 0.18);
    gfx.world.add(chair);
  } else {
    const group = new THREE.Group();
    group.position.set(pos.x + ox, 0, pos.z + oz);
    group.rotation.y = Math.random() * Math.PI * 2;
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.48, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x735b3c, roughness: 0.92 })
    );
    crate.position.y = 0.24;
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.38, 0.40),
      new THREE.MeshStandardMaterial({ color: 0xbab399, roughness: 0.75 })
    );
    shell.position.y = 0.67;
    const screenMat = new THREE.MeshBasicMaterial({ color: 0x8fb8b2 });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.25), screenMat);
    screen.position.set(0, 0.68, 0.203);
    group.add(crate, shell, screen);
    gfx.world.add(group);
    game.monitors.push(screenMat);
  }
}

/** Electrical spark burst when an objective is activated. */
const sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.04);
export function spawnSparks(pos) {
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xffe484 }));
    m.position.copy(pos);
    gfx.world.add(m);
    game.sparks.push({
      mesh: m,
      vel: new THREE.Vector3((Math.random() - 0.5) * 3.5, 0.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5),
      life: 0.45 + Math.random() * 0.35
    });
  }
}

export function buildAlmondWater(pos, baseY) {
  const g = new THREE.Group();
  const ox = (Math.random() - 0.5) * 1.1, oz = (Math.random() - 0.5) * 1.1;
  g.position.set(pos.x + ox, baseY, pos.z + oz);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.09, 0.30, 12),
    new THREE.MeshStandardMaterial({ color: 0xdaf0ed, emissive: 0x1c484e, emissiveIntensity: 0.5, roughness: 0.28 })
  );
  body.position.y = 0.15;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.12, 12), new THREE.MeshBasicMaterial({ color: 0x4bb2c9 }));
  band.position.y = 0.15;
  g.add(body, band);
  gfx.world.add(g);

  game.interactables.push({
    type: 'almond',
    bob: { mesh: g, baseY, phase: Math.random() * 6.28, spin: 0.9 },
    label: '[E] DRINK ALMOND WATER (+SANITY & STAMINA)',
    mesh: g,
    worldPos: new THREE.Vector3(pos.x + ox, baseY + 0.2, pos.z + oz),
    done: false
  });
}

export function buildBatteryPack(pos, baseY) {
  const g = new THREE.Group();
  const ox = (Math.random() - 0.5) * 1.2, oz = (Math.random() - 0.5) * 1.2;
  g.position.set(pos.x + ox, baseY + 0.05, pos.z + oz);
  g.rotation.y = Math.random() * Math.PI;
  for (const zOff of [-0.05, 0.05]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0x1c1c1e, metalness: 0.5 }));
    b.rotation.z = Math.PI / 2; b.position.z = zOff; g.add(b);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.06, 10), new THREE.MeshStandardMaterial({ color: 0xe29238, emissive: 0x6b3a08, emissiveIntensity: 0.7 }));
    top.rotation.z = Math.PI / 2; top.position.set(0.06, 0, zOff); g.add(top);
  }
  gfx.world.add(g);

  game.interactables.push({
    type: 'battery',
    bob: { mesh: g, baseY: baseY + 0.05, phase: Math.random() * 6.28, spin: 1.2 },
    label: '[E] PICK UP AA BATTERIES (+45% FLASHLIGHT)',
    mesh: g,
    worldPos: new THREE.Vector3(pos.x + ox, baseY + 0.12, pos.z + oz),
    done: false
  });
}

export function buildLoreNote(pos, noteData, baseY) {
  const g = new THREE.Group();
  g.position.set(pos.x, baseY, pos.z);
  g.rotation.y = Math.random() * Math.PI * 2;
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.30, 0.38),
    new THREE.MeshStandardMaterial({ color: 0xebe3c5, emissive: 0x453e26, emissiveIntensity: 0.5, side: THREE.DoubleSide })
  );
  paper.rotation.x = -Math.PI / 2;
  g.add(paper);
  gfx.world.add(g);

  game.interactables.push({
    type: 'note',
    bob: { mesh: g, baseY, phase: Math.random() * 6.28, spin: 0 },
    label: `[E] READ NOTE: ${noteData.title}`,
    mesh: g,
    worldPos: new THREE.Vector3(pos.x, baseY + 0.16, pos.z),
    noteData,
    done: false
  });
}

// ---- per-frame helpers ----------------------------------------------------------------
const camDir = new THREE.Vector3();
const toItem = new THREE.Vector3();

/** Picks the interactable the camera is looking at (within reach) and stores it in game.target. */
export function updateInteractTarget() {
  const cam = gfx.camera;
  cam.getWorldDirection(camDir);
  let best = null, bestDot = 0.72;
  for (let i = 0; i < game.interactables.length; i++) {
    const it = game.interactables[i];
    if (it.done) continue;
    toItem.subVectors(it.worldPos, cam.position);
    const d = toItem.length();
    if (d > (it.type === 'exit' ? 3.4 : 2.95) || d < 0.0001) continue;
    const dot = camDir.dot(toItem.divideScalar(d));
    if (dot > bestDot) { bestDot = dot; best = it; }
  }
  game.target = best;
}

/** Gentle bob/spin on pickups so they catch the eye in the dark, spinning fuse cells, pulsing beacon. */
export function animateInteractables(time) {
  for (let i = 0; i < game.interactables.length; i++) {
    const it = game.interactables[i];
    if (it.done) continue;
    if (it.bob) {
      const b = it.bob;
      b.mesh.position.y = b.baseY + Math.sin(time * 2 + b.phase) * 0.035;
      if (b.spin) b.mesh.rotation.y = time * b.spin + b.phase;
    }
    if (it.fuseMesh) it.fuseMesh.rotation.y = time * 1.6;
  }
  const exit = game.exitObj;
  if (exit && exit.unlocked) exit.beacon.intensity = 1.7 + Math.sin(time * 5) * 0.5;
}
