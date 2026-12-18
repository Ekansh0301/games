// Builds (and disposes) the 3D world for a level: architecture, lights, objectives, props.
import { THREE } from './three.js';
import { CELL_SIZE, CELL, LEVELS, MODES, QUALITY } from './config.js';
import { game, gfx } from './state.js';
import { settings } from './storage.js';
import { TexBank } from './textures.js';
import { cellToWorld, isWalkable, isPitCell, computeBfsDistances, generateLevelGrid, shuffle } from './grid.js';
import {
  buildExitObject, buildWallObjective, buildFuseCrate, buildRetroDebris,
  buildAlmondWater, buildBatteryPack, buildLoreNote
} from './interactables.js';

const dummy = new THREE.Object3D();

/**
 * Releases the GPU resources of an object tree (geometries, materials, instance buffers).
 * Cached TexBank textures are shared between levels, so textures are never disposed here.
 */
export function disposeTree(root) {
  root.traverse((obj) => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => { if (m && typeof m.dispose === 'function') m.dispose(); });
    }
  });
}

/** Removes the current world and releases its GPU memory. */
export function clearWorld() {
  if (gfx.world) {
    gfx.scene.remove(gfx.world);
    disposeTree(gfx.world);
    gfx.world = null;
  }
  game.colliders = [];
  game.monitors = [];
  game.sparks = [];
  game.explored = null;
  game.pitCells = new Set();
  game.ceilingLights.forEach((cl) => { cl.slot = null; });
  game.ceilingLights = [];
  game.interactables = [];
  game.particles = [];
  game.steamVents = [];
  game.waterMesh = null;
  game.riftPortal = null;
  game.exitObj = null;
  game.objectivesDone = 0;
  game.objectivesTotal = 0;
  game.target = null;
}

export function buildLevel(levelIdx) {
  clearWorld();

  game.levelIdx = levelIdx;
  game.levelCfg = LEVELS[levelIdx];
  const cfg = game.levelCfg;
  const wallH = cfg.wallHeight;
  const mode = MODES[settings.mode];
  const isNightmare = settings.mode === 'nightmare';

  gfx.scene.background = new THREE.Color(cfg.fogColor);
  gfx.scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity * mode.fogMul);
  gfx.hemi.color.setHex(cfg.hemiSky);
  gfx.hemi.groundColor.setHex(cfg.hemiGround);
  gfx.hemi.intensity = cfg.hemiIntensity * (isNightmare ? 0.72 : 1.0);

  game.lightsOut = false;
  game.lightsOutTimer = 38;

  gfx.world = new THREE.Group();
  gfx.scene.add(gfx.world);
  const world = gfx.world;

  const { pillarCells, halfWallCells } = generateLevelGrid(levelIdx);
  const grid = game.grid;
  const N = game.gridSize;
  const SX = game.spawnGx, SZ = game.spawnGz;
  const span = N * CELL_SIZE;
  game.explored = new Uint8Array(N * N);
  const bumpOn = QUALITY[settings.quality].bump && levelIdx === 0;

  const wallTex = [TexBank.l0Wall, TexBank.l1Wall, TexBank.l2Wall, TexBank.l37Wall][levelIdx];
  const floorTex = [TexBank.l0Floor, TexBank.l1Floor, TexBank.l2Floor, TexBank.l37Floor][levelIdx];
  const ceilTex = [TexBank.l0Ceil, TexBank.l1Ceil, TexBank.l1Ceil, TexBank.l37Floor][levelIdx];
  const wallRough = levelIdx === 3 ? 0.22 : 0.86;
  const floorRough = levelIdx === 3 ? 0.2 : (levelIdx === 2 ? 0.55 : 0.92);

  // Floor / ceiling / water textures tile once per grid cell (the grid size differs per level)
  floorTex.repeat.set(levelIdx === 2 ? N * 2 : N, levelIdx === 2 ? N * 2 : N);
  ceilTex.repeat.set(N, N);
  if (TexBank.l0FloorBump) TexBank.l0FloorBump.repeat.set(N, N);
  if (levelIdx === 3) TexBank.water.repeat.set(N * 1.5, N * 1.5);

  // 1. Floor & ceiling
  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(span, span),
    new THREE.MeshStandardMaterial({
      map: floorTex,
      bumpMap: bumpOn ? TexBank.l0FloorBump : null,
      bumpScale: 0.025,
      roughness: floorRough,
      metalness: levelIdx === 2 ? 0.45 : 0.05
    })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  world.add(floorMesh);

  const ceilMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(span, span),
    new THREE.MeshStandardMaterial({
      map: ceilTex,
      bumpMap: bumpOn ? TexBank.l0Ceil : null,
      bumpScale: 0.03,
      roughness: levelIdx === 3 ? 0.35 : 0.9
    })
  );
  ceilMesh.rotation.x = Math.PI / 2;
  ceilMesh.position.y = wallH;
  world.add(ceilMesh);

  if (cfg.hasWater) {
    game.waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(span, span),
      new THREE.MeshStandardMaterial({ map: TexBank.water, color: 0x5be8f5, transparent: true, opacity: 0.54, roughness: 0.1, metalness: 0.25 })
    );
    game.waterMesh.rotation.x = -Math.PI / 2;
    game.waterMesh.position.y = 0.22;
    world.add(game.waterMesh);
  }

  // 2. Instanced walls (only those bordering walkable cells)
  const wallCoords = [];
  const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let gz = 0; gz < N; gz++) {
    for (let gx = 0; gx < N; gx++) {
      if (grid[gz][gx] !== CELL.WALL) continue;
      for (let d = 0; d < 4; d++) {
        if (isWalkable(gx + dirs4[d][0], gz + dirs4[d][1])) { wallCoords.push({ gx, gz }); break; }
      }
    }
  }

  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    bumpMap: bumpOn ? TexBank.l0WallBump : null,
    bumpScale: 0.022,
    roughness: wallRough,
    metalness: levelIdx === 3 ? 0.12 : 0.04
  });
  const wallInst = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL_SIZE, wallH, CELL_SIZE), wallMat, wallCoords.length);
  wallInst.frustumCulled = false;
  wallCoords.forEach((wc, idx) => {
    const p = cellToWorld(wc.gx, wc.gz);
    dummy.position.set(p.x, wallH / 2, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    wallInst.setMatrixAt(idx, dummy.matrix);
  });
  wallInst.instanceMatrix.needsUpdate = true;
  world.add(wallInst);

  // 3. Pillars, half-walls and level-specific architecture
  const pillarSize = levelIdx === 1 ? 1.18 : 0.92;
  if (pillarCells.length > 0) {
    const pInst = new THREE.InstancedMesh(new THREE.BoxGeometry(pillarSize, wallH, pillarSize), wallMat, pillarCells.length);
    pInst.frustumCulled = false;
    pillarCells.forEach((pc, i) => {
      const p = cellToWorld(pc.gx, pc.gz);
      dummy.position.set(p.x, wallH / 2, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pInst.setMatrixAt(i, dummy.matrix);
      game.colliders.push({
        minX: p.x - pillarSize / 2, maxX: p.x + pillarSize / 2,
        minZ: p.z - pillarSize / 2, maxZ: p.z + pillarSize / 2,
        lowCover: false
      });
      if (levelIdx === 3) {
        const archBeam = new THREE.Mesh(new THREE.BoxGeometry(CELL_SIZE * 1.6, 0.48, 0.72), wallMat);
        archBeam.position.set(p.x, wallH - 0.36, p.z);
        world.add(archBeam);
      }
    });
    pInst.instanceMatrix.needsUpdate = true;
    world.add(pInst);
  }

  halfWallCells.forEach((hw) => {
    const p = cellToWorld(hw.gx, hw.gz);
    const w = hw.rot === 0 ? 2.4 : 0.36;
    const d = hw.rot === 0 ? 0.36 : 2.4;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.32, d), wallMat);
    mesh.position.set(p.x, 0.66, p.z);
    world.add(mesh);
    game.colliders.push({ minX: p.x - w / 2, maxX: p.x + w / 2, minZ: p.z - d / 2, maxZ: p.z + d / 2, lowCover: true });
  });

  // Sunken carpet basins (Level 0): a darker slab and a trim strip per pit cell
  if (game.pitCells.size > 0) {
    const pitTrimMat = new THREE.MeshStandardMaterial({ color: 0x3b2e19, roughness: 0.85 });
    const pitFloorMat = new THREE.MeshStandardMaterial({ color: 0x695b33, roughness: 0.96 });
    const basinGeo = new THREE.BoxGeometry(CELL_SIZE * 0.94, 0.04, CELL_SIZE * 0.94);
    const frameGeo = new THREE.BoxGeometry(CELL_SIZE, 0.08, 0.14);
    game.pitCells.forEach((key) => {
      const [gx, gz] = key.split(',').map(Number);
      const p = cellToWorld(gx, gz);
      const basin = new THREE.Mesh(basinGeo, pitFloorMat);
      basin.position.set(p.x, 0.02, p.z);
      const frame = new THREE.Mesh(frameGeo, pitTrimMat);
      frame.position.set(p.x, 0.04, p.z - CELL_SIZE * 0.48);
      world.add(basin, frame);
    });
  }

  if (levelIdx === 1) {
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x2f3337, roughness: 0.7, metalness: 0.5 });
    for (let gz = 2; gz < N - 2; gz += 3) {
      const p = cellToWorld(SX, gz);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 0.9, 0.32, 0.28), beamMat);
      beam.position.set(0, wallH - 0.18, p.z);
      world.add(beam);
    }
  }

  // 4. Ceiling lights, bulkheads and skylights
  const fixGeo = levelIdx === 2
    ? new THREE.BoxGeometry(0.45, 0.16, 0.28)
    : (levelIdx === 3 ? new THREE.PlaneGeometry(2.4, 2.4) : new THREE.PlaneGeometry(1.5, 0.72));
  const litColor = levelIdx === 2 ? 0xff5a2a : (levelIdx === 3 ? 0xd4fcff : (levelIdx === 1 ? 0xffe0a8 : 0xfff8d4));
  const litMat = new THREE.MeshBasicMaterial({ map: levelIdx === 0 ? TexBank.lightPanel : null, color: litColor });
  const deadMat = new THREE.MeshStandardMaterial({ color: 0x2b2922, roughness: 0.9 });
  const litPos = [];
  const deadPos = [];
  const deadChance = levelIdx === 3 && !isNightmare ? 0.15 : mode.deadLights;
  const flickChance = levelIdx === 2 ? 0.32 : (levelIdx === 3 ? 0.04 : 0.2);

  for (let gz = 1; gz < N - 1; gz++) {
    for (let gx = 1; gx < N - 1; gx++) {
      if (grid[gz][gx] !== CELL.FLOOR) continue;
      const isSpawn = gx === SX && gz === SZ;
      if ((gx + gz) % 2 !== 0 && !isSpawn) continue;
      const p = cellToWorld(gx, gz);
      const r = Math.random();
      const base = { x: p.x, z: p.z, y: wallH - 0.35, intensity: 1.0, timer: 0, slot: null };
      if (isSpawn) {
        litPos.push({ x: p.x, z: p.z, rot: 0 });
        game.ceilingLights.push({ ...base, type: 'lit' });
      } else if (r < deadChance) {
        deadPos.push({ x: p.x, z: p.z, rot: (gx % 2) * (Math.PI / 2) });
      } else if (r < deadChance + flickChance) {
        const fm = new THREE.Mesh(fixGeo, new THREE.MeshBasicMaterial({ map: levelIdx === 0 ? TexBank.lightPanel : null, color: litColor }));
        if (levelIdx !== 2) fm.rotation.x = Math.PI / 2;
        fm.position.set(p.x, wallH - 0.04, p.z);
        world.add(fm);
        game.ceilingLights.push({ ...base, type: 'flicker', mesh: fm, baseColor: new THREE.Color(litColor), timer: Math.random() * 1.5 });
      } else {
        litPos.push({ x: p.x, z: p.z, rot: (gx % 2) * (Math.PI / 2) });
        game.ceilingLights.push({ ...base, type: 'lit' });
      }
    }
  }

  const addFixtures = (positions, material) => {
    if (positions.length === 0) return;
    const inst = new THREE.InstancedMesh(fixGeo, material, positions.length);
    inst.frustumCulled = false;
    positions.forEach((fp, i) => {
      dummy.position.set(fp.x, wallH - 0.04, fp.z);
      dummy.rotation.set(levelIdx === 2 ? 0 : Math.PI / 2, 0, fp.rot);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    world.add(inst);
  };
  addFixtures(litPos, litMat);
  addFixtures(deadPos, deadMat);

  // 5. Candidate wall-mount and floor spots, measured from the spawn bay
  const bfs = computeBfsDistances(SX, SZ);
  game.spawnDist = bfs;
  const wallSpots = [];
  const floorSpots = [];
  const wallDirs = [
    { dx: 0, dz: -1, rotY: 0 }, { dx: 0, dz: 1, rotY: Math.PI },
    { dx: -1, dz: 0, rotY: Math.PI / 2 }, { dx: 1, dz: 0, rotY: -Math.PI / 2 }
  ];
  const obstacleAt = (gx, gz) => pillarCells.some((c) => c.gx === gx && c.gz === gz) || halfWallCells.some((c) => c.gx === gx && c.gz === gz);

  for (let gz = 1; gz < N - 1; gz++) {
    for (let gx = 1; gx < N - 1; gx++) {
      if (grid[gz][gx] !== CELL.FLOOR || bfs[gz][gx] < 0) continue;
      if (!obstacleAt(gx, gz) && !isPitCell(gx, gz) && bfs[gz][gx] >= 2) floorSpots.push({ gx, gz, dist: bfs[gz][gx] });
      for (const wd of wallDirs) {
        const wx = gx + wd.dx, wz = gz + wd.dz;
        if (grid[wz] && grid[wz][wx] === CELL.WALL) {
          const fc = cellToWorld(gx, gz);
          wallSpots.push({
            gx, gz,
            x: fc.x + wd.dx * (CELL_SIZE * 0.5 - 0.05),
            z: fc.z + wd.dz * (CELL_SIZE * 0.5 - 0.05),
            rotY: wd.rotY,
            dist: bfs[gz][gx],
            used: false
          });
        }
      }
    }
  }

  const usedCells = new Set([`${SX},${SZ}`]);
  const pickWallSpot = (fn) => {
    const list = wallSpots.filter((s) => !s.used && !usedCells.has(`${s.gx},${s.gz}`) && fn(s));
    if (list.length === 0) return null;
    const pick = list[Math.floor(Math.random() * list.length)];
    pick.used = true;
    usedCells.add(`${pick.gx},${pick.gz}`);
    return pick;
  };

  // Level 2: rusted pipes along corridor walls and steam vents
  if (levelIdx === 2) {
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x5c3622, roughness: 0.65, metalness: 0.65 });
    const pipeGeo = new THREE.CylinderGeometry(0.11, 0.11, CELL_SIZE, 8);
    const pipeSpots = shuffle(wallSpots.filter((s) => s.dist >= 1));
    for (let i = 0; i < pipeSpots.length && i < 42; i++) {
      const s = pipeSpots[i];
      const pm = new THREE.Mesh(pipeGeo, pipeMat);
      pm.position.set(s.x, 2.35 + (i % 2) * 0.35, s.z);
      pm.rotation.z = Math.PI / 2;
      if (Math.abs(s.rotY) > 0.5 && Math.abs(s.rotY) < 2.5) pm.rotation.y = Math.PI / 2;
      world.add(pm);
      if (game.steamVents.length < 10 && Math.random() < 0.25) {
        game.steamVents.push({ x: s.x, y: 2.35, z: s.z, timer: Math.random() * 2 });
      }
    }
  }

  // 6. Exit, as far from spawn as possible
  wallSpots.sort((a, b) => b.dist - a.dist);
  const exitSpot = wallSpots.find((s) => !s.used && s.dist >= cfg.exitMinDist) || wallSpots[0];
  exitSpot.used = true;
  usedCells.add(`${exitSpot.gx},${exitSpot.gz}`);
  buildExitObject(exitSpot, cfg);

  // 7. Objectives (counted as they are really placed, so the level can never be unwinnable)
  // One objective per quadrant; any extra ones (Level 0's fifth breaker) go deep into the maze
  const minD = cfg.objMinDist;
  const quads = [
    (s) => s.gx < SX && s.gz < SZ && s.dist >= minD,
    (s) => s.gx >= SX && s.gz < SZ && s.dist >= minD,
    (s) => s.gx < SX && s.gz >= SZ && s.dist >= minD,
    (s) => s.gx >= SX && s.gz >= SZ && s.dist >= minD
  ];
  const quadFor = (i) => (i < 4 ? quads[i] : (s) => s.dist >= Math.round(minD * 1.75));

  const shuffledFloors = shuffle(floorSpots.slice());
  let floorIdx = 0;
  const nextFloorSpot = (minDist = 3) => {
    while (floorIdx < shuffledFloors.length) {
      const fs = shuffledFloors[floorIdx++];
      if (fs.dist >= minDist && !usedCells.has(`${fs.gx},${fs.gz}`)) {
        usedCells.add(`${fs.gx},${fs.gz}`);
        return fs;
      }
    }
    return null;
  };

  let placed = 0;
  if (cfg.objType === 'fuse') {
    for (let i = 0; i < cfg.objCount; i++) {
      // minDist fallbacks re-scan the shuffled list from the start
      let fs = nextFloorSpot(6);
      if (!fs) { floorIdx = 0; fs = nextFloorSpot(2); }
      if (fs) { buildFuseCrate(cellToWorld(fs.gx, fs.gz), placed + 1); placed++; }
    }
  } else {
    for (let i = 0; i < cfg.objCount; i++) {
      const spot = pickWallSpot(quadFor(i)) || pickWallSpot((s) => s.dist >= Math.min(minD, 6)) || pickWallSpot((s) => s.dist >= 1);
      if (spot) { buildWallObjective(spot, cfg.objType, placed + 1); placed++; }
    }
  }
  game.objectivesTotal = Math.max(1, placed);
  game.objectivesDone = 0;

  // 8. Environmental props
  if (levelIdx === 0) {
    // Cryptic graffiti, wall vents and glossy damp puddles on the carpet
    TexBank.graffiti.forEach((gTex) => {
      const sp = pickWallSpot((s) => s.dist >= 3);
      if (!sp) return;
      const gm = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 1.05),
        new THREE.MeshBasicMaterial({ map: gTex, transparent: true, opacity: 0.85, depthWrite: false })
      );
      gm.position.set(sp.x, 1.65 + (Math.random() - 0.5) * 0.25, sp.z);
      gm.rotation.y = sp.rotY;
      world.add(gm);
    });
    const ventMat = new THREE.MeshStandardMaterial({ map: TexBank.vent, roughness: 0.7 });
    const ventGeo = new THREE.PlaneGeometry(0.62, 0.42);
    for (let i = 0; i < 18; i++) {
      const sp = pickWallSpot((s) => s.dist >= 2);
      if (!sp) break;
      const vm = new THREE.Mesh(ventGeo, ventMat);
      vm.position.set(sp.x, 2.95, sp.z);
      vm.rotation.y = sp.rotY;
      world.add(vm);
    }
    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x302916, roughness: 0.14, metalness: 0.35, transparent: true, opacity: 0.42 });
    for (let i = 0; i < 20 && floorSpots.length > 0; i++) {
      const fs = floorSpots[Math.floor(Math.random() * floorSpots.length)];
      const p = cellToWorld(fs.gx, fs.gz);
      const pm = new THREE.Mesh(new THREE.CircleGeometry(0.65 + Math.random() * 0.75, 12), puddleMat);
      pm.rotation.x = -Math.PI / 2;
      pm.position.set(p.x + (Math.random() - 0.5) * 1.4, 0.012, p.z + (Math.random() - 0.5) * 1.4);
      world.add(pm);
    }
  } else if (levelIdx === 1) {
    const crateMat = new THREE.MeshStandardMaterial({ map: TexBank.crate, roughness: 0.88 });
    const oilMat = new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.08, metalness: 0.7 });
    for (let i = 0; i < 12; i++) {
      const fs = nextFloorSpot(2);
      if (!fs) break;
      const p = cellToWorld(fs.gx, fs.gz);
      if (i % 2 === 0) {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 1.1), crateMat);
        crate.position.set(p.x, 0.525, p.z);
        world.add(crate);
        game.colliders.push({ minX: p.x - 0.55, maxX: p.x + 0.55, minZ: p.z - 0.55, maxZ: p.z + 0.55, lowCover: true });
      } else {
        const oil = new THREE.Mesh(new THREE.CircleGeometry(0.95, 12), oilMat);
        oil.rotation.x = -Math.PI / 2;
        oil.position.set(p.x, 0.015, p.z);
        world.add(oil);
      }
    }
  }

  // 9. Shared pickups and lore notes
  const almondCount = Math.round(mode.almond * cfg.pickupMul);
  const batteryCount = Math.round(mode.battery * cfg.pickupMul);
  for (let i = 0; i < almondCount; i++) {
    const fs = nextFloorSpot(2);
    if (fs) buildAlmondWater(cellToWorld(fs.gx, fs.gz), cfg.hasWater ? 0.25 : 0);
  }
  for (let i = 0; i < batteryCount; i++) {
    const fs = nextFloorSpot(2);
    if (fs) buildBatteryPack(cellToWorld(fs.gx, fs.gz), cfg.hasWater ? 0.24 : 0);
  }
  cfg.notes.forEach((noteData) => {
    const fs = nextFloorSpot(2);
    if (fs) buildLoreNote(cellToWorld(fs.gx, fs.gz), noteData, cfg.hasWater ? 0.26 : 0.02);
  });

  // 10. Level 0 office debris goes last so it can never crowd out pickups or notes
  if (levelIdx === 0) {
    for (let i = 0; i < 16; i++) {
      const fs = nextFloorSpot(2);
      if (!fs) break;
      buildRetroDebris(cellToWorld(fs.gx, fs.gz), i);
    }
  }
}
