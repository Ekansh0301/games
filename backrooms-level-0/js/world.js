// Builds the 3D level: architecture, lights, props and interactables.

import { GRID_SIZE, SPAWN_GX, SPAWN_GZ, CELL_SIZE, WALL_HEIGHT, CELL_WALL, CELL_FLOOR, QUALITY } from './config.js';
import { settings, game, world } from './state.js';
import { Textures } from './textures.js';
import { LORE_NOTES } from './lore.js';
import { cellToWorld, isCellWalkable, computeBfsDistances, generateMazeGrid, shuffle } from './maze.js';
import { createCircuitBreaker, createExitDoor, createLoreNote, createAlmondWater, createBatteryPack, createRetroDebris } from './props.js';

export function disposeWorld() {
  if (!world.group) return;
  world.scene.remove(world.group);
  world.group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m.dispose());
    }
    if (obj.isInstancedMesh) obj.dispose();
  });
  world.group = null;
  world.sparks.length = 0;
}

export function buildWorld() {
  disposeWorld();
  const bumpOn = QUALITY[settings.quality].bump;

  world.group = new THREE.Group();
  world.scene.add(world.group);

  world.colliders = [];
  world.monitors = [];
  world.fixtures = [];
  world.interactables = [];
  world.sparks = [];
  world.exitDoor = null;
  world.target = null;
  world.explored = new Uint8Array(GRID_SIZE * GRID_SIZE);
  game.breakersPowered = 0;

  const { pillarCells, halfWallCells } = generateMazeGrid();
  const worldSpan = GRID_SIZE * CELL_SIZE;

  // 1. Floor & Ceiling Planes
  const floorGeo = new THREE.PlaneGeometry(worldSpan, worldSpan);
  const floorMat = new THREE.MeshStandardMaterial({
    map: Textures.carpet,
    bumpMap: bumpOn ? Textures.carpetBump : null,
    bumpScale: 0.025,
    roughness: 0.94,
    metalness: 0.02
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  world.group.add(floorMesh);

  const ceilGeo = new THREE.PlaneGeometry(worldSpan, worldSpan);
  const ceilMat = new THREE.MeshStandardMaterial({
    map: Textures.ceiling,
    bumpMap: bumpOn ? Textures.ceiling : null,
    bumpScale: 0.03,
    roughness: 0.9,
    metalness: 0.05
  });
  const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
  ceilMesh.rotation.x = Math.PI / 2;
  ceilMesh.position.y = WALL_HEIGHT;
  world.group.add(ceilMesh);

  // 2. Instanced Wall Blocks (Only create wall blocks bordering at least 1 floor cell)
  const visibleWallCoords = [];
  const dirs4 = [[1,0],[-1,0],[0,1],[0,-1]];
  for (let gz = 0; gz < GRID_SIZE; gz++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      if (world.grid[gz][gx] === CELL_WALL) {
        let touchesFloor = false;
        for (const [dx, dz] of dirs4) {
          if (isCellWalkable(gx + dx, gz + dz)) {
            touchesFloor = true;
            break;
          }
        }
        if (touchesFloor) visibleWallCoords.push({ gx, gz });
      }
    }
  }

  const wallGeo = new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, CELL_SIZE);
  const wallMat = new THREE.MeshStandardMaterial({
    map: Textures.wallpaper,
    bumpMap: bumpOn ? Textures.wallpaperBump : null,
    bumpScale: 0.022,
    roughness: 0.86,
    metalness: 0.04
  });
  const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, visibleWallCoords.length);
  wallInst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  visibleWallCoords.forEach((wc, idx) => {
    const p = cellToWorld(wc.gx, wc.gz);
    dummy.position.set(p.x, WALL_HEIGHT / 2, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wallInst.setMatrixAt(idx, dummy.matrix);
  });
  wallInst.instanceMatrix.needsUpdate = true;
  world.group.add(wallInst);

  // 3. Open-Hall Pillars (with AABB collision boxes)
  if (pillarCells.length > 0) {
    const pSize = 0.92;
    const pillarGeo = new THREE.BoxGeometry(pSize, WALL_HEIGHT, pSize);
    const pillarInst = new THREE.InstancedMesh(pillarGeo, wallMat, pillarCells.length);
    pillarInst.frustumCulled = false;
    pillarCells.forEach((pc, idx) => {
      const p = cellToWorld(pc.gx, pc.gz);
      dummy.position.set(p.x, WALL_HEIGHT / 2, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(idx, dummy.matrix);
      world.colliders.push({
        minX: p.x - pSize * 0.5,
        maxX: p.x + pSize * 0.5,
        minZ: p.z - pSize * 0.5,
        maxZ: p.z + pSize * 0.5
      });
    });
    pillarInst.instanceMatrix.needsUpdate = true;
    world.group.add(pillarInst);
  }

  // 3b. Half-Wall Dividers (waist-high wallpaper partitions you can crouch behind!)
  if (halfWallCells.length > 0) {
    const hwMat = new THREE.MeshStandardMaterial({
      map: Textures.wallpaper,
      bumpMap: bumpOn ? Textures.wallpaperBump : null,
      bumpScale: 0.02,
      roughness: 0.86
    });
    halfWallCells.forEach((hw) => {
      const p = cellToWorld(hw.gx, hw.gz);
      const w = hw.rot === 0 ? 2.4 : 0.36;
      const d = hw.rot === 0 ? 0.36 : 2.4;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.32, d), hwMat);
      mesh.position.set(p.x, 0.66, p.z);
      world.group.add(mesh);
      world.colliders.push({
        minX: p.x - w * 0.5,
        maxX: p.x + w * 0.5,
        minZ: p.z - d * 0.5,
        maxZ: p.z + d * 0.5
      });
    });
  }

  // 3c. Eerie Sunken Carpet Pit Step-Down Borders
  if (world.pitCells.size > 0) {
    const pitTrimMat = new THREE.MeshStandardMaterial({ color: 0x3b2e19, roughness: 0.85 });
    const pitFloorMat = new THREE.MeshStandardMaterial({ color: 0x695b33, roughness: 0.96 });
    world.pitCells.forEach((keyStr) => {
      const [gx, gz] = keyStr.split(',').map(Number);
      const p = cellToWorld(gx, gz);
      const basin = new THREE.Mesh(new THREE.BoxGeometry(CELL_SIZE * 0.94, 0.04, CELL_SIZE * 0.94), pitFloorMat);
      basin.position.set(p.x, 0.02, p.z);
      world.group.add(basin);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(CELL_SIZE, 0.08, 0.14), pitTrimMat);
      frame.position.set(p.x, 0.04, p.z - CELL_SIZE * 0.48);
      world.group.add(frame);
    });
  }

  // 4. Recessed Ceiling Fluorescent Light Fixtures (Normal / Flickering / Dead)
  const isNightmare = settings.difficulty === 'nightmare';
  const litPositions = [];
  const deadPositions = [];
  const fixGeo = new THREE.PlaneGeometry(1.55, 0.78);
  const litMat = new THREE.MeshBasicMaterial({ map: Textures.lightPanel, color: 0xfff8d4 });
  const deadMat = new THREE.MeshStandardMaterial({ map: Textures.lightPanel, color: 0x3b382a, roughness: 0.9 });

  for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
    for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
      if (world.grid[gz][gx] !== CELL_FLOOR) continue;
      // Place lights in checkerboard/spaced rhythm for authentic office pattern
      if ((gx + gz) % 2 !== 0 && !(gx === SPAWN_GX && gz === SPAWN_GZ)) continue;

      const p = cellToWorld(gx, gz);
      const r = Math.random();
      const deadChance = isNightmare ? 0.36 : 0.24;
      const flickerChance = isNightmare ? 0.24 : 0.16;

      if (gx === SPAWN_GX && gz === SPAWN_GZ) {
        // Spawn cell always has a humming light
        litPositions.push({ x: p.x, z: p.z, rot: 0 });
        world.fixtures.push({ x: p.x, z: p.z, type: 'lit', intensity: 1.0, phase: Math.random() * 10 });
      } else if (r < deadChance) {
        deadPositions.push({ x: p.x, z: p.z, rot: (gx % 2) * (Math.PI / 2) });
      } else if (r < deadChance + flickerChance) {
        // Individual flickering mesh so its brightness visually strobes
        const fMat = new THREE.MeshBasicMaterial({ map: Textures.lightPanel, color: 0xfff8d4 });
        const fMesh = new THREE.Mesh(fixGeo, fMat);
        fMesh.rotation.x = Math.PI / 2;
        fMesh.rotation.z = (gx % 2) * (Math.PI / 2);
        fMesh.position.set(p.x, WALL_HEIGHT - 0.015, p.z);
        world.group.add(fMesh);
        world.fixtures.push({
          x: p.x, z: p.z, type: 'flicker', mesh: fMesh,
          intensity: 1.0, phase: Math.random() * 100, flickerTimer: Math.random() * 2
        });
      } else {
        litPositions.push({ x: p.x, z: p.z, rot: (gx % 2) * (Math.PI / 2) });
        world.fixtures.push({ x: p.x, z: p.z, type: 'lit', intensity: 1.0, phase: Math.random() * 10 });
      }
    }
  }

  if (litPositions.length > 0) {
    const litInst = new THREE.InstancedMesh(fixGeo, litMat, litPositions.length);
    litInst.frustumCulled = false;
    litPositions.forEach((lp, i) => {
      dummy.position.set(lp.x, WALL_HEIGHT - 0.015, lp.z);
      dummy.rotation.set(Math.PI / 2, 0, lp.rot);
      dummy.updateMatrix();
      litInst.setMatrixAt(i, dummy.matrix);
    });
    litInst.instanceMatrix.needsUpdate = true;
    world.group.add(litInst);
  }

  if (deadPositions.length > 0) {
    const deadInst = new THREE.InstancedMesh(fixGeo, deadMat, deadPositions.length);
    deadInst.frustumCulled = false;
    deadPositions.forEach((dp, i) => {
      dummy.position.set(dp.x, WALL_HEIGHT - 0.015, dp.z);
      dummy.rotation.set(Math.PI / 2, 0, dp.rot);
      dummy.updateMatrix();
      deadInst.setMatrixAt(i, dummy.matrix);
    });
    deadInst.instanceMatrix.needsUpdate = true;
    world.group.add(deadInst);
  }

  // 5. Gather Candidate Wall-Facing Anchor Spots for Breakers, Exit Door & Details
  const bfsDist = computeBfsDistances(SPAWN_GX, SPAWN_GZ);
  const wallMountSpots = [];
  const floorSpots = [];

  for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
    for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
      if (world.grid[gz][gx] !== CELL_FLOOR || bfsDist[gz][gx] < 0) continue;
      // Skip cells containing a pillar or half-wall
      const hasObstacle = pillarCells.some(pc => pc.gx === gx && pc.gz === gz) ||
                          halfWallCells.some(hw => hw.gx === gx && hw.gz === gz);
      if (!hasObstacle && bfsDist[gz][gx] >= 3) {
        floorSpots.push({ gx, gz, dist: bfsDist[gz][gx] });
      }
      // Check neighboring walls to mount flat objects facing into (gx, gz)
      const wallDirs = [
        { dx: 0, dz: -1, rotY: 0 },           // Wall North -> faces +Z
        { dx: 0, dz: 1,  rotY: Math.PI },     // Wall South -> faces -Z
        { dx: -1, dz: 0, rotY: Math.PI / 2 }, // Wall West  -> faces +X
        { dx: 1, dz: 0,  rotY: -Math.PI / 2 } // Wall East  -> faces -X
      ];
      for (const wd of wallDirs) {
        const wx = gx + wd.dx;
        const wz = gz + wd.dz;
        if (world.grid[wz] && world.grid[wz][wx] === CELL_WALL) {
          const fc = cellToWorld(gx, gz);
          const mountX = fc.x + wd.dx * (CELL_SIZE * 0.5 - 0.05);
          const mountZ = fc.z + wd.dz * (CELL_SIZE * 0.5 - 0.05);
          wallMountSpots.push({
            gx, gz, wx, wz,
            x: mountX, z: mountZ,
            rotY: wd.rotY,
            dist: bfsDist[gz][gx],
            used: false
          });
        }
      }
    }
  }

  // Helper to pick a well-spaced wall spot
  const usedCells = new Set([`${SPAWN_GX},${SPAWN_GZ}`]);
  const pickWallSpot = (filterFn) => {
    const candidates = wallMountSpots.filter(s => !s.used && !usedCells.has(`${s.gx},${s.gz}`) && filterFn(s));
    if (candidates.length === 0) return null;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    pick.used = true;
    usedCells.add(`${pick.gx},${pick.gz}`);
    return pick;
  };

  // 6. Place Emergency Exit Door (far from spawn)
  wallMountSpots.sort((a, b) => b.dist - a.dist);
  const exitSpot = wallMountSpots.find(s => !s.used && s.dist >= 18) || wallMountSpots[0];
  exitSpot.used = true;
  usedCells.add(`${exitSpot.gx},${exitSpot.gz}`);
  createExitDoor(exitSpot);

  // 7. Place 5 Circuit Breakers (1 in each quadrant NW, NE, SW, SE + 1 deep perimeter)
  const quadrants = [
    (s) => s.gx < SPAWN_GX && s.gz < SPAWN_GZ && s.dist >= 8,
    (s) => s.gx >= SPAWN_GX && s.gz < SPAWN_GZ && s.dist >= 8,
    (s) => s.gx < SPAWN_GX && s.gz >= SPAWN_GZ && s.dist >= 8,
    (s) => s.gx >= SPAWN_GX && s.gz >= SPAWN_GZ && s.dist >= 8,
    (s) => s.dist >= 14
  ];
  quadrants.forEach((qFn, idx) => {
    let spot = pickWallSpot(qFn);
    if (!spot) spot = pickWallSpot(s => s.dist >= 6);
    if (spot) createCircuitBreaker(spot, idx + 1);
  });

  // 8. Place Environmental Details: Cryptic Graffiti, Wall Vents & Electrical Outlets
  Textures.graffiti.forEach((gTex) => {
    const spot = pickWallSpot(s => s.dist >= 3);
    if (!spot) return;
    const gMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 1.05),
      new THREE.MeshBasicMaterial({ map: gTex, transparent: true, opacity: 0.85, depthWrite: false })
    );
    gMesh.position.set(spot.x, 1.65 + (Math.random() - 0.5) * 0.25, spot.z);
    gMesh.rotation.y = spot.rotY;
    world.group.add(gMesh);
  });

  // Wall vents & damp floor puddles
  const ventMat = new THREE.MeshStandardMaterial({ map: Textures.vent, roughness: 0.7 });
  const ventGeo = new THREE.PlaneGeometry(0.62, 0.42);
  for (let i = 0; i < 18; i++) {
    const spot = pickWallSpot(s => s.dist >= 2);
    if (!spot) break;
    const vm = new THREE.Mesh(ventGeo, ventMat);
    vm.position.set(spot.x, 2.95, spot.z);
    vm.rotation.y = spot.rotY;
    world.group.add(vm);
  }

  // Subtle glossy wet carpet puddles
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x302916,
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: 0.42
  });
  for (let i = 0; i < 20 && floorSpots.length > 0; i++) {
    const fs = floorSpots[Math.floor(Math.random() * floorSpots.length)];
    const p = cellToWorld(fs.gx, fs.gz);
    const pm = new THREE.Mesh(new THREE.CircleGeometry(0.65 + Math.random() * 0.75, 12), puddleMat);
    pm.rotation.x = -Math.PI / 2;
    pm.position.set(p.x + (Math.random() - 0.5) * 1.4, 0.012, p.z + (Math.random() - 0.5) * 1.4);
    world.group.add(pm);
  }

  // 9. Place Almond Water Bottles, Flashlight Batteries, Lore Notes & Retro Office Debris
  const shuffledFloors = shuffle(floorSpots.slice());
  let fIdx = 0;
  const almondCount = isNightmare ? 6 : 8;
  const batteryCount = isNightmare ? 7 : 10;

  for (let i = 0; i < almondCount && fIdx < shuffledFloors.length; i++, fIdx++) {
    const fs = shuffledFloors[fIdx];
    if (usedCells.has(`${fs.gx},${fs.gz}`)) { i--; continue; }
    usedCells.add(`${fs.gx},${fs.gz}`);
    createAlmondWater(cellToWorld(fs.gx, fs.gz));
  }

  for (let i = 0; i < batteryCount && fIdx < shuffledFloors.length; i++, fIdx++) {
    const fs = shuffledFloors[fIdx];
    if (usedCells.has(`${fs.gx},${fs.gz}`)) { i--; continue; }
    usedCells.add(`${fs.gx},${fs.gz}`);
    createBatteryPack(cellToWorld(fs.gx, fs.gz));
  }

  // Place 6 Scattered Polaroid / Lore Notes
  for (let i = 0; i < LORE_NOTES.length && fIdx < shuffledFloors.length; i++, fIdx++) {
    const fs = shuffledFloors[fIdx];
    if (usedCells.has(`${fs.gx},${fs.gz}`)) { i--; continue; }
    usedCells.add(`${fs.gx},${fs.gz}`);
    createLoreNote(cellToWorld(fs.gx, fs.gz), LORE_NOTES[i]);
  }

  // Place Retro Office Debris: Fallen Ceiling Tiles, Overturned Metal Chairs, Flickering CRT Monitors
  for (let i = 0; i < 16 && fIdx < shuffledFloors.length; i++, fIdx++) {
    const fs = shuffledFloors[fIdx];
    if (usedCells.has(`${fs.gx},${fs.gz}`)) continue;
    usedCells.add(`${fs.gx},${fs.gz}`);
    createRetroDebris(cellToWorld(fs.gx, fs.gz), i);
  }
}
