// The stalker entity: procedural model, A* pathfinding, senses and state machine.

import { GRID_SIZE, SPAWN_GX, SPAWN_GZ } from './config.js';
import { settings, game, player, world, hooks } from './state.js';
import { cellToWorld, worldToCell, isCellWalkable, computeBfsDistances } from './maze.js';
import { resolveAgainstWalls } from './collision.js';
import { sound } from './audio.js';

const ENTITY_RADIUS = 0.32;
const NOTICE_TIME = 0.7;     // frozen "it has seen you" wind-up before the chase starts

export class BacteriaEntity {
  constructor() {
    this.group = new THREE.Group();
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.state = 'PATROL'; // PATROL | INVESTIGATE | NOTICE | HUNT | SEARCH
    this.path = [];
    this.pathRecalcTimer = 0;
    this.stateTimer = 0;
    this.lastKnownPlayerPos = new THREE.Vector3();
    this.animTime = 0;
    this.stepPhase = 0;
    this.losLostTimer = 0;
    this.shriekCooldown = 0;
    this.noticeTimer = 0;
    this.stuckTimer = 0;
    this.stuckX = 0;
    this.stuckZ = 0;
    this.active = false;
    this._steer = new THREE.Vector3();

    this._buildProceduralModel();
  }

  _buildProceduralModel() {
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x0c0b0a,
      roughness: 0.72,
      metalness: 0.25
    });
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0x161412,
      roughness: 0.5,
      metalness: 0.5
    });

    // Tangled asymmetrical rib/wire torso
    this.torso = new THREE.Group();
    this.torso.position.y = 1.85;
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.05, 6), darkMat);
    this.torso.add(spine);

    // Tangled twisted branches / wire loops around torso
    for (let i = 0; i < 9; i++) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.65 + Math.random() * 0.5, 5), wireMat);
      strut.position.set((Math.random() - 0.5) * 0.26, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.2);
      strut.rotation.set((Math.random() - 0.5) * 1.4, Math.random() * Math.PI, (Math.random() - 0.5) * 1.4);
      this.torso.add(strut);
    }
    this.group.add(this.torso);

    // Jagged uncanny head
    this.head = new THREE.Group();
    this.head.position.set(0.04, 2.68, 0.10);
    const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), darkMat);
    cranium.scale.set(0.85, 1.35, 1.05);
    this.head.add(cranium);
    // Elongated jagged crown tendrils
    for (let i = 0; i < 4; i++) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.36, 4), wireMat);
      horn.position.set((Math.random() - 0.5) * 0.14, 0.22, (Math.random() - 0.5) * 0.1);
      horn.rotation.set((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.7);
      this.head.add(horn);
    }
    // Glowing faint white/red pinprick eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd2cc });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeMat);
    eyeL.position.set(-0.065, 0.03, 0.19);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), eyeMat);
    eyeR.position.set(0.068, 0.05, 0.19);
    this.head.add(eyeL, eyeR);
    this.group.add(this.head);

    // Helper to build articulated spindly limb
    const makeLimb = (len1, len2, thick) => {
      const root = new THREE.Group();
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(thick, thick * 0.78, len1, 5), darkMat);
      upper.position.y = -len1 / 2;
      root.add(upper);

      const joint = new THREE.Group();
      joint.position.y = -len1;
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.76, thick * 0.45, len2, 5), darkMat);
      lower.position.y = -len2 / 2;
      joint.add(lower);
      root.add(joint);
      return { root, joint };
    };

    // Spindly Legs (tall, ~1.5m)
    this.legL = makeLimb(0.78, 0.82, 0.052);
    this.legL.root.position.set(-0.22, 1.48, 0);
    this.group.add(this.legL.root);

    this.legR = makeLimb(0.82, 0.80, 0.048);
    this.legR.root.position.set(0.24, 1.50, 0);
    this.group.add(this.legR.root);

    // Asymmetrical Extra-Long Arms with Clawed Wire Fingers
    this.armL = makeLimb(0.75, 0.92, 0.040);
    this.armL.root.position.set(-0.34, 2.32, 0.04);
    this.group.add(this.armL.root);

    this.armR = makeLimb(0.84, 0.98, 0.036);
    this.armR.root.position.set(0.36, 2.26, -0.02);
    this.group.add(this.armR.root);

    [this.armL.joint, this.armR.joint].forEach((wrist) => {
      for (let f = -1; f <= 1; f++) {
        const claw = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.004, 0.34, 4), wireMat);
        claw.position.set(f * 0.045, -1.06, 0.04);
        claw.rotation.x = 0.25;
        claw.rotation.z = f * 0.22;
        wrist.add(claw);
      }
    });
  }

  // Place the entity far from the spawn hall and start patrolling.
  spawnFarFromPlayer() {
    this.path = [];
    this.state = 'PATROL';
    if (settings.mode !== 'survival') {
      this.active = false;
      this.group.visible = false;
      return;
    }
    const bfs = computeBfsDistances(SPAWN_GX, SPAWN_GZ);
    const candidates = [];
    for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
      for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
        if (bfs[gz][gx] >= 16) candidates.push({ gx, gz });
      }
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || { gx: 1, gz: 1 };
    const w = cellToWorld(pick.gx, pick.gz);
    this.pos.set(w.x, 0, w.z);
    this.group.position.copy(this.pos);
    this.pathRecalcTimer = 0;
    this.losLostTimer = 0;
    this.shriekCooldown = 0;
    this.noticeTimer = 0;
    this.stuckTimer = 0;
    this.stuckX = this.pos.x;
    this.stuckZ = this.pos.z;
    this.active = true;
    this.group.visible = true;
    if (!this.group.parent) world.scene.add(this.group);
  }

  deactivate() {
    this.active = false;
    this.group.visible = false;
    this.state = 'PATROL';
    this.path = [];
  }

  // Alert the entity to a sound/event location (e.g. a flipped breaker).
  alertToLocation(worldVec, priority = false) {
    if (!this.active) return;
    if ((this.state === 'HUNT' || this.state === 'NOTICE') && !priority) return;
    this.lastKnownPlayerPos.copy(worldVec);
    if (this.state !== 'HUNT' && this.state !== 'NOTICE') {
      this.state = 'INVESTIGATE';
      this.stateTimer = 11;
      this._computePathTo(worldVec);
    }
  }

  // A* over the 4-connected maze grid. Leaves `this.path` empty when unreachable.
  _computePathTo(targetWorldPos) {
    const start = worldToCell(this.pos.x, this.pos.z);
    const goal = worldToCell(targetWorldPos.x, targetWorldPos.z);
    this.path = [];
    if (!isCellWalkable(goal.gx, goal.gz)) return;

    const key = (x, z) => z * GRID_SIZE + x;
    const startK = key(start.gx, start.gz);
    const goalK = key(goal.gx, goal.gz);

    const openSet = [startK];
    const cameFrom = new Int16Array(GRID_SIZE * GRID_SIZE).fill(-1);
    const gScore = new Float32Array(GRID_SIZE * GRID_SIZE).fill(Infinity);
    const fScore = new Float32Array(GRID_SIZE * GRID_SIZE).fill(Infinity);
    const closed = new Uint8Array(GRID_SIZE * GRID_SIZE);

    gScore[startK] = 0;
    fScore[startK] = Math.abs(goal.gx - start.gx) + Math.abs(goal.gz - start.gz);

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    while (openSet.length > 0) {
      let bestIdx = 0;
      for (let i = 1; i < openSet.length; i++) {
        if (fScore[openSet[i]] < fScore[openSet[bestIdx]]) bestIdx = i;
      }
      const current = openSet.splice(bestIdx, 1)[0];
      if (current === goalK) {
        const result = [];
        let cur = current;
        while (cur !== -1 && cur !== startK) {
          const wp = cellToWorld(cur % GRID_SIZE, Math.floor(cur / GRID_SIZE));
          result.push(new THREE.Vector3(wp.x, 0, wp.z));
          cur = cameFrom[cur];
        }
        result.reverse();
        this.path = result;
        return;
      }

      closed[current] = 1;
      const cx = current % GRID_SIZE;
      const cz = Math.floor(current / GRID_SIZE);

      for (const [dx, dz] of dirs) {
        const nx = cx + dx, nz = cz + dz;
        if (!isCellWalkable(nx, nz)) continue;
        const nk = key(nx, nz);
        if (closed[nk]) continue;
        const tentativeG = gScore[current] + 1;
        if (tentativeG < gScore[nk]) {
          cameFrom[nk] = current;
          gScore[nk] = tentativeG;
          fScore[nk] = tentativeG + Math.abs(goal.gx - nx) + Math.abs(goal.gz - nz);
          if (!openSet.includes(nk)) openSet.push(nk);
        }
      }
    }
  }

  _pickRandomPatrolPoint() {
    for (let tries = 0; tries < 40; tries++) {
      const gx = 1 + Math.floor(Math.random() * (GRID_SIZE - 2));
      const gz = 1 + Math.floor(Math.random() * (GRID_SIZE - 2));
      if (isCellWalkable(gx, gz)) {
        const p = cellToWorld(gx, gz);
        this._steer.set(p.x, 0, p.z);
        this._computePathTo(this._steer);
        if (this.path.length > 0) return;
      }
    }
  }

  // Marches a ray towards the player; walls, pillars and half-walls block it.
  hasLineOfSightToPlayer() {
    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) return true;

    const steps = Math.ceil(dist / 0.45);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = this.pos.x + dx * t;
      const sz = this.pos.z + dz * t;
      const c = worldToCell(sx, sz);
      if (!isCellWalkable(c.gx, c.gz)) return false;
      for (let p = 0; p < world.colliders.length; p++) {
        const b = world.colliders[p];
        if (sx >= b.minX && sx <= b.maxX && sz >= b.minZ && sz <= b.maxZ) return false;
      }
    }
    return true;
  }

  // Returns the distance to the player (999 when inactive).
  update(dt) {
    if (!this.active) return 999;

    const isNightmare = settings.difficulty === 'nightmare';
    const distToPlayer = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
    const dormant = game.graceTimer > 0;   // opening grace period: it wanders but cannot notice you

    this.shriekCooldown = Math.max(0, this.shriekCooldown - dt);
    this.pathRecalcTimer -= dt;

    // Vision range scales with player stealth (crouching + flashlight off)
    let visionRange = isNightmare ? 24 : 18.5;
    if (!player.flashlightOn) visionRange *= 0.58;
    if (player.crouching) visionRange *= 0.68;
    if (!player.flashlightOn && player.crouching) visionRange = isNightmare ? 7.5 : 5.5;

    const canSee = !dormant && distToPlayer <= visionRange && this.hasLineOfSightToPlayer();

    // Hearing: sprinting carries far, walking a little, crouching barely at all
    const hearRange = player.sprinting ? (isNightmare ? 18 : 14) : (player.noiseLevel > 0.35 ? 6.5 : 2.8);
    const canHear = !dormant && distToPlayer <= hearRange && player.noiseLevel > 0.15;

    // --- STATE TRANSITIONS ---
    if (this.state === 'NOTICE') {
      this.noticeTimer -= dt;
      this.lastKnownPlayerPos.set(player.pos.x, 0, player.pos.z);
      if (this.noticeTimer <= 0) {
        this.state = 'HUNT';
        this.pathRecalcTimer = 0;
      }
    } else if (canSee) {
      if (this.state !== 'HUNT') {
        this.state = 'NOTICE';
        this.noticeTimer = NOTICE_TIME;
        game.timesSpotted++;
        if (this.shriekCooldown <= 0) {
          sound.playEntityShriek(false);
          this.shriekCooldown = 9;
        }
        player.shake = Math.max(player.shake, 0.32);
        this.path = [];
      }
      this.lastKnownPlayerPos.set(player.pos.x, 0, player.pos.z);
      this.losLostTimer = 0;
    } else if (this.state === 'HUNT') {
      this.losLostTimer += dt;
      // The chase breaks sooner if the player crouches and kills the flashlight
      const giveUpTime = (!player.flashlightOn && player.crouching) ? 3.2 : (isNightmare ? 6.5 : 4.8);
      if (this.losLostTimer >= giveUpTime) {
        this.state = 'SEARCH';
        this.stateTimer = 5.0;
        this._computePathTo(this.lastKnownPlayerPos);
      }
    } else if (canHear) {
      this.lastKnownPlayerPos.set(player.pos.x, 0, player.pos.z);
      if (this.state !== 'INVESTIGATE') {
        this.state = 'INVESTIGATE';
        this.stateTimer = 8.5;
        sound.playEntityAlert();
        this._computePathTo(this.lastKnownPlayerPos);
      }
    }

    // --- MOVEMENT SPEED BY STATE ---
    let speed = isNightmare ? 3.55 : 2.9;
    if (this.state === 'INVESTIGATE') speed = isNightmare ? 4.35 : 3.7;
    else if (this.state === 'HUNT') speed = isNightmare ? 6.05 : 5.25;
    else if (this.state === 'SEARCH') speed = isNightmare ? 3.2 : 2.6;
    else if (this.state === 'NOTICE') speed = 0;

    // --- PATH UPDATES ---
    if (this.state === 'HUNT') {
      if (this.pathRecalcTimer <= 0) {
        this.pathRecalcTimer = 0.32;
        this._computePathTo(this.lastKnownPlayerPos);
      }
    } else if (this.state === 'INVESTIGATE' || this.state === 'SEARCH') {
      this.stateTimer -= dt;
      if (this.path.length === 0 || this.stateTimer <= 0) {
        this.state = 'PATROL';
        this._pickRandomPatrolPoint();
      }
    } else if (this.state === 'PATROL') {
      if (this.path.length === 0) this._pickRandomPatrolPoint();
    }

    // --- FOLLOW PATH / DIRECT STEER WHEN IN OPEN LINE OF SIGHT ---
    let targetPt = null;
    if (this.state === 'HUNT' && canSee && distToPlayer < 12) {
      targetPt = this._steer.set(player.pos.x, 0, player.pos.z);
    } else if (this.path.length > 0) {
      targetPt = this.path[0];
      if (Math.hypot(targetPt.x - this.pos.x, targetPt.z - this.pos.z) < 0.65) {
        this.path.shift();
        targetPt = this.path[0] || null;
      }
    }

    let moving = false;
    if (targetPt && speed > 0) {
      const dx = targetPt.x - this.pos.x;
      const dz = targetPt.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        moving = true;
        const step = Math.min(d, speed * dt);
        this.pos.x += (dx / d) * step;
        this.pos.z += (dz / d) * step;
        resolveAgainstWalls(this.pos, ENTITY_RADIUS);
        this._turnTowards(Math.atan2(dx, dz), dt);
      }
    } else if (this.state === 'NOTICE') {
      this._turnTowards(Math.atan2(player.pos.x - this.pos.x, player.pos.z - this.pos.z), dt);
    }

    // --- STUCK RECOVERY: if it is trying to move but barely progresses, re-plan ---
    this.stuckTimer += dt;
    if (this.stuckTimer >= 1.5) {
      const progressed = Math.hypot(this.pos.x - this.stuckX, this.pos.z - this.stuckZ);
      if (moving && progressed < 0.25) {
        if (this.state === 'HUNT' || this.state === 'INVESTIGATE' || this.state === 'SEARCH') {
          this._computePathTo(this.lastKnownPlayerPos);
        } else {
          this._pickRandomPatrolPoint();
        }
      }
      this.stuckTimer = 0;
      this.stuckX = this.pos.x;
      this.stuckZ = this.pos.z;
    }

    this.group.position.set(this.pos.x, 0, this.pos.z);
    this.group.rotation.y = this.yaw;
    this._animateBody(dt, moving ? speed : 0, distToPlayer);

    // --- CATCH CHECK ---
    if (!dormant && this.state !== 'NOTICE' && distToPlayer < 1.32 && this.hasLineOfSightToPlayer()) {
      hooks.jumpscare();
    }

    return distToPlayer;
  }

  _turnTowards(desiredYaw, dt) {
    let diff = desiredYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 8.5);
  }

  _animateBody(dt, speed, distToPlayer) {
    this.animTime += dt;
    const strideRate = speed > 0 ? (speed * 2.1) : 1.5;
    const prevSin = Math.sin(this.stepPhase);
    this.stepPhase += dt * strideRate;
    const curSin = Math.sin(this.stepPhase);

    // Footstep audio at stride zero-crossings
    if (speed > 0 && ((prevSin < 0 && curSin >= 0) || (prevSin > 0 && curSin <= 0))) {
      sound.playEntityStep(distToPlayer);
    }

    const aggressive = this.state === 'HUNT' || this.state === 'NOTICE';
    const amp = speed > 0 ? (this.state === 'HUNT' ? 0.68 : 0.45) : 0.04;
    const twitch = (Math.random() < (aggressive ? 0.28 : 0.08))
      ? (Math.random() - 0.5) * 0.42
      : 0;

    // Spindly jerky gait
    this.legL.root.rotation.x = curSin * amp;
    this.legL.joint.rotation.x = Math.max(0, -curSin * amp * 1.2);
    this.legR.root.rotation.x = -curSin * amp;
    this.legR.joint.rotation.x = Math.max(0, curSin * amp * 1.2);

    // Flailing elongated arms
    this.armL.root.rotation.x = -curSin * amp * 1.15 - (aggressive ? 0.75 : 0.15) + twitch;
    this.armL.joint.rotation.x = -0.45 - Math.abs(curSin) * 0.4;
    this.armR.root.rotation.x = curSin * amp * 1.15 - (aggressive ? 0.85 : 0.1) - twitch;
    this.armR.joint.rotation.x = -0.35 - Math.abs(curSin) * 0.5;

    // Unnatural twitching head & hunched torso sway
    this.torso.rotation.z = Math.sin(this.animTime * 3.8) * 0.09 + twitch * 0.4;
    this.torso.rotation.x = aggressive ? 0.24 : 0.08;
    this.head.rotation.z = Math.sin(this.animTime * 7.2) * 0.18 + twitch * 1.3;
    this.head.rotation.y = Math.cos(this.animTime * 5.1) * 0.16 + twitch;
  }
}

export const entity = new BacteriaEntity();
