// Builders for interactable objects and decorative debris.

import { world } from './state.js';
import { Textures } from './textures.js';

export function createCircuitBreaker(spot, number) {
  const group = new THREE.Group();
  group.position.set(spot.x, 1.45, spot.z);
  group.rotation.y = spot.rotY;

  // Metal breaker box body
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.72, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x3b3f3d, roughness: 0.65, metalness: 0.45 })
  );
  box.position.z = 0.08;
  group.add(box);

  // Inner panel plate
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.56, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x222524, roughness: 0.8 })
  );
  plate.position.z = 0.165;
  group.add(plate);

  // Lever pivot & handle
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0, -0.05, 0.18);
  const leverArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.24, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x9fa6a2, metalness: 0.7, roughness: 0.3 })
  );
  leverArm.position.y = 0.10;
  const leverGrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.06, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xc93b32, roughness: 0.5 })
  );
  leverGrip.position.y = 0.22;
  leverPivot.add(leverArm, leverGrip);
  leverPivot.rotation.x = 0.55; // Off position (tilted up/out)
  group.add(leverPivot);

  // Indicator Light Bulb (Red -> Green when flipped)
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2820 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), ledMat);
  led.position.set(0, 0.23, 0.19);
  group.add(led);

  // Soft indicator halo (a sprite: no extra dynamic lights in the scene)
  const glowMat = new THREE.SpriteMaterial({ map: Textures.glow, color: 0xff3020, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(0.9, 0.9, 1);
  glow.position.set(0, 0.23, 0.3);
  group.add(glow);

  world.group.add(group);

  world.interactables.push({
    type: 'breaker',
    id: `breaker-${number}`,
    label: `FLIP CIRCUIT BREAKER #${number}`,
    mesh: group,
    worldPos: new THREE.Vector3(spot.x, 1.45, spot.z),
    activated: false,
    leverPivot,
    ledMat,
    glowMat
  });
}

export function createExitDoor(spot) {
  const group = new THREE.Group();
  group.position.set(spot.x, 0, spot.z);
  group.rotation.y = spot.rotY;

  // Heavy Steel Door Mesh
  const doorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 2.55, 0.12),
    new THREE.MeshStandardMaterial({ map: Textures.exitDoor, roughness: 0.6, metalness: 0.35 })
  );
  doorMesh.position.set(0, 1.28, 0.06);
  group.add(doorMesh);

  // Overhead Illuminated EXIT Sign
  const signMat = new THREE.MeshBasicMaterial({ map: Textures.exitSignLocked });
  const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.14), signMat);
  signMesh.position.set(0, 2.86, 0.09);
  group.add(signMesh);

  const beaconMat = new THREE.SpriteMaterial({ map: Textures.glow, color: 0xff2a20, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  const beacon = new THREE.Sprite(beaconMat);
  beacon.scale.set(2.6, 1.6, 1);
  beacon.position.set(0, 2.86, 0.4);
  group.add(beacon);

  world.group.add(group);

  world.exitDoor = {
    type: 'exit',
    label: 'EMERGENCY EXIT',
    mesh: group,
    worldPos: new THREE.Vector3(spot.x, 1.4, spot.z),
    unlocked: false,
    signMat,
    beaconMat
  };
  world.interactables.push(world.exitDoor);
}

export function createLoreNote(pos, noteData) {
  const group = new THREE.Group();
  const ox = (Math.random() - 0.5) * 1.1;
  const oz = (Math.random() - 0.5) * 1.1;
  group.position.set(pos.x + ox, 0.018, pos.z + oz);
  group.rotation.y = Math.random() * Math.PI * 2;

  // Aged paper sheet / Polaroid frame
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.36),
    new THREE.MeshStandardMaterial({
      color: 0xe6dec0,
      emissive: 0x3b3522,
      emissiveIntensity: 0.45,
      roughness: 0.85,
      side: THREE.DoubleSide
    })
  );
  sheet.rotation.x = -Math.PI / 2;
  group.add(sheet);

  // Dark ink lines detail
  const inkBar = new THREE.Mesh(
    new THREE.PlaneGeometry(0.20, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x3a3529 })
  );
  inkBar.rotation.x = -Math.PI / 2;
  inkBar.position.set(0, 0.002, -0.04);
  group.add(inkBar);

  world.group.add(group);

  world.interactables.push({
    type: 'note',
    label: `READ ${noteData.title.split('—')[0].trim()}`,
    mesh: group,
    worldPos: new THREE.Vector3(pos.x + ox, 0.15, pos.z + oz),
    noteData
  });
}

export function createAlmondWater(pos) {
  const group = new THREE.Group();
  const ox = (Math.random() - 0.5) * 1.3;
  const oz = (Math.random() - 0.5) * 1.3;
  group.position.set(pos.x + ox, 0, pos.z + oz);

  // Optional small cardboard crate underneath (50% chance)
  let baseY = 0;
  if (Math.random() < 0.5) {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.42, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x7a6242, roughness: 0.92 })
    );
    crate.position.y = 0.21;
    crate.rotation.y = Math.random() * Math.PI;
    group.add(crate);
    baseY = 0.42;
  }

  // Bottle Body (iconic pale blue/cream Almond Water can/bottle)
  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.09, 0.30, 12),
    new THREE.MeshStandardMaterial({
      color: 0xd8ebe8,
      emissive: 0x1c3d42,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.25
    })
  );
  bottle.position.y = baseY + 0.15;
  group.add(bottle);

  // Label Band
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.13, 12),
    new THREE.MeshBasicMaterial({ color: 0x4ca6ba })
  );
  label.position.y = baseY + 0.15;
  group.add(label);

  // Bottle Cap
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.055, 0.05, 10),
    new THREE.MeshStandardMaterial({ color: 0x265c6b, roughness: 0.4 })
  );
  cap.position.y = baseY + 0.32;
  group.add(cap);

  world.group.add(group);

  world.interactables.push({
    type: 'almond',
    label: 'DRINK ALMOND WATER (+STAMINA / +SANITY)',
    mesh: group,
    worldPos: new THREE.Vector3(pos.x + ox, baseY + 0.22, pos.z + oz),
    collected: false
  });
}

export function createBatteryPack(pos) {
  const group = new THREE.Group();
  const ox = (Math.random() - 0.5) * 1.4;
  const oz = (Math.random() - 0.5) * 1.4;
  group.position.set(pos.x + ox, 0.05, pos.z + oz);
  group.rotation.y = Math.random() * Math.PI;

  // Pair of AA/D batteries lying on floor
  for (let b = -1; b <= 1; b += 2) {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.4, metalness: 0.5 })
    );
    body.rotation.z = Math.PI / 2;
    body.position.set(0, 0, b * 0.055);
    group.add(body);

    const copperTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.043, 0.043, 0.06, 10),
      new THREE.MeshStandardMaterial({
        color: 0xd98a36,
        emissive: 0x5c340a,
        emissiveIntensity: 0.65,
        roughness: 0.28,
        metalness: 0.75
      })
    );
    copperTop.rotation.z = Math.PI / 2;
    copperTop.position.set(0.06, 0, b * 0.055);
    group.add(copperTop);
  }

  world.group.add(group);

  world.interactables.push({
    type: 'battery',
    label: 'TAKE FLASHLIGHT BATTERIES (+45% CHARGE)',
    mesh: group,
    worldPos: new THREE.Vector3(pos.x + ox, 0.12, pos.z + oz),
    collected: false
  });
}

// Retro Office Debris: Fallen ceiling tiles, overturned chairs & flickering CRT monitors
export function createRetroDebris(pos, variant) {
  const ox = (Math.random() - 0.5) * 1.5;
  const oz = (Math.random() - 0.5) * 1.5;
  const type = variant % 3;

  if (type === 0) {
    // Fallen cracked acoustic ceiling tile on the damp carpet
    const tile = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.03, 0.95),
      new THREE.MeshStandardMaterial({ map: Textures.singleCeilingTile, roughness: 0.95 })
    );
    tile.position.set(pos.x + ox, 0.02, pos.z + oz);
    tile.rotation.set((Math.random() - 0.5) * 0.08, Math.random() * Math.PI, (Math.random() - 0.5) * 0.08);
    world.group.add(tile);
  } else if (type === 1) {
    // Overturned retro metal folding chair
    const chair = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x595e5c, roughness: 0.5, metalness: 0.65 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.44), metalMat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.04), metalMat);
    back.position.set(0, 0.2, -0.2);
    chair.add(seat, back);
    for (const lx of [-0.19, 0.19]) {
      for (const lz of [-0.19, 0.19]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6), metalMat);
        leg.position.set(lx, -0.22, lz);
        chair.add(leg);
      }
    }
    chair.position.set(pos.x + ox, 0.22, pos.z + oz);
    chair.rotation.set(Math.PI * 0.46, Math.random() * Math.PI * 2, 0.18);
    world.group.add(chair);
  } else {
    // Abandoned beige 1990s CRT monitor on a cardboard crate emitting static glow
    const group = new THREE.Group();
    group.position.set(pos.x + ox, 0, pos.z + oz);
    group.rotation.y = Math.random() * Math.PI * 2;

    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.48, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x735b3c, roughness: 0.92 })
    );
    crate.position.y = 0.24;
    group.add(crate);

    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.38, 0.40),
      new THREE.MeshStandardMaterial({ color: 0xbab399, roughness: 0.75 })
    );
    shell.position.y = 0.67;
    group.add(shell);

    const screenMat = new THREE.MeshBasicMaterial({ color: 0x8fb8b2 });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.25), screenMat);
    screen.position.set(0, 0.68, 0.203);
    group.add(screen);

    world.group.add(group);
    world.monitors.push(screenMat);
  }
}

// Electrical spark burst when flipping a breaker
let sparkGeo = null;
let sparkMat = null;

export function spawnBreakerSparks(pos) {
  if (!sparkGeo) {
    sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.04);
    sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe484 });
  }
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(sparkGeo, sparkMat);
    m.position.copy(pos);
    world.group.add(m);
    world.sparks.push({
      mesh: m,
      vel: new THREE.Vector3((Math.random() - 0.5) * 3.5, 0.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5),
      life: 0.45 + Math.random() * 0.35
    });
  }
}
