// Level-unique entities with grid-BFS pathfinding, sight/hearing detection and a small state
// machine: PATROL -> INVESTIGATE -> (NOTICE ->) HUNT -> SEARCH. NOTICE is a short frozen
// wind-up that gives the player a heartbeat to react (enabled per level via cfg.noticeTime).
import { THREE } from './three.js';
import { MODES } from './config.js';
import { game, gfx, player } from './state.js';
import { settings } from './storage.js';
import { sound } from './audio.js';
import { cellToWorld, worldToCell, isWalkable, computeBfsDistances, findPath } from './grid.js';
import { disposeTree } from './level-builder.js';

export class EntityAI {
  constructor() {
    this.root = null;
    this.parts = {};
    this.x = 0;
    this.z = 0;
    this.yaw = 0;
    this.state = 'PATROL'; // PATROL | INVESTIGATE | NOTICE | HUNT | SEARCH
    this.path = [];
    this.pathTimer = 0;
    this.stateTimer = 0;
    this.lastSeenX = 0;
    this.lastSeenZ = 0;
    this.losLostTimer = 0;
    this.animTime = 0;
    this.stepPhase = 0;
    this.shriekCd = 0;
    this.noticeTimer = 0;
    this.noticeTime = 0; // per level: frozen wind-up before a chase starts
    this.stuckTimer = 0;
    this.stuckX = 0;
    this.stuckZ = 0;
    this.grace = 0;      // seconds of dormancy after spawning (fair start)
    this.active = false;
    this.caught = false; // set when the entity reaches the player; game.js reacts
    this.entityType = 'bacteria';
  }

  /** Removes the model and releases its geometry / materials. Safe to call repeatedly. */
  despawn() {
    if (this.root) {
      if (this.root.parent) this.root.parent.remove(this.root);
      disposeTree(this.root);
    }
    this.root = null;
    this.parts = {};
    this.active = false;
    this.caught = false;
  }

  spawnForLevel(cfg) {
    this.despawn();
    if (settings.mode === 'explore') return;

    this.entityType = cfg.entityType;
    this.root = this._buildModel(cfg.entityType);
    gfx.world.add(this.root);

    // Spawn well away from the player's start so a fresh level is always fair
    const n = game.gridSize;
    const bfs = game.spawnDist || computeBfsDistances(game.spawnGx, game.spawnGz);
    let cands = [];
    for (let minD = cfg.entityMinDist; minD >= 4 && cands.length === 0; minD -= 2) {
      for (let gz = 1; gz < n - 1; gz++) {
        for (let gx = 1; gx < n - 1; gx++) {
          if (bfs[gz][gx] >= minD) cands.push({ gx, gz });
        }
      }
    }
    // The spawn bay itself is always reachable, so this fallback can never be an enclosed cell
    const pick = cands.length ? cands[Math.floor(Math.random() * cands.length)] : { gx: game.spawnGx, gz: game.spawnGz };
    const wp = cellToWorld(pick.gx, pick.gz);
    this.x = wp.x; this.z = wp.z;
    this.root.position.set(this.x, 0, this.z);
    this.state = 'PATROL';
    this.path = [];
    this.pathTimer = 0;
    this.losLostTimer = 0;
    this.shriekCd = 0;
    this.grace = cfg.grace[settings.mode] || 0;
    this.noticeTime = cfg.noticeTime || 0;
    this.noticeTimer = 0;
    this.stuckTimer = 0;
    this.stuckX = this.x;
    this.stuckZ = this.z;
    this.caught = false;
    this.active = true;
  }

  distanceToPlayer() {
    return this.active ? Math.hypot(player.pos.x - this.x, player.pos.z - this.z) : 999;
  }

  /** World yaw (player convention) of the direction from the player to the entity. */
  bearingYaw() {
    return Math.atan2(-(this.x - player.pos.x), -(this.z - player.pos.z));
  }

  _buildModel(type) {
    const g = new THREE.Group();
    this.parts = {};

    const makeLimb = (len1, len2, r, mat) => {
      const root = new THREE.Group();
      const u = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.78, len1, 6), mat);
      u.position.y = -len1 / 2; root.add(u);
      const j = new THREE.Group(); j.position.y = -len1;
      const l = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.45, len2, 6), mat);
      l.position.y = -len2 / 2; j.add(l);
      root.add(j);
      return { root, joint: j };
    };

    if (type === 'bacteria') {
      // Level 0: Tall spindly black wire silhouette with twitching limbs & pinprick eyes
      const mat = new THREE.MeshStandardMaterial({ color: 0x090808, roughness: 0.75 });
      const torso = new THREE.Group(); torso.position.y = 1.85;
      torso.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.05, 6), mat));
      for (let i = 0; i < 7; i++) {
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.72, 5), mat);
        s.position.set((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.65, (Math.random() - 0.5) * 0.18);
        s.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
        torso.add(s);
      }
      const head = new THREE.Group(); head.position.set(0.03, 2.66, 0.08);
      const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 0), mat); skull.scale.set(0.85, 1.35, 1);
      head.add(skull);
      const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd0cc });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), eyeM); eL.position.set(-0.06, 0.04, 0.18);
      const eR = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), eyeM); eR.position.set(0.07, 0.05, 0.18);
      head.add(eL, eR);
      const legL = makeLimb(0.78, 0.8, 0.05, mat); legL.root.position.set(-0.21, 1.48, 0);
      const legR = makeLimb(0.8, 0.78, 0.05, mat); legR.root.position.set(0.21, 1.48, 0);
      const armL = makeLimb(0.74, 0.9, 0.038, mat); armL.root.position.set(-0.34, 2.3, 0);
      const armR = makeLimb(0.8, 0.94, 0.036, mat); armR.root.position.set(0.34, 2.26, 0);
      g.add(torso, head, legL.root, legR.root, armL.root, armR.root);
      this.parts = { torso, head, legL, legR, armL, armR };
    } else if (type === 'stalker') {
      // Level 1: Tall pale humanoid silhouette with elongated arms & dark hollow eyes
      const paleMat = new THREE.MeshStandardMaterial({ color: 0xc8c4b8, roughness: 0.82 });
      const voidMat = new THREE.MeshBasicMaterial({ color: 0x050506 });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 1.15, 8), paleMat);
      torso.position.y = 1.92;
      const head = new THREE.Group(); head.position.set(0, 2.75, 0.05);
      const cr = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), paleMat); cr.scale.set(0.86, 1.25, 0.94);
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), voidMat); eL.position.set(-0.07, 0.03, 0.17);
      const eR = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), voidMat); eR.position.set(0.07, 0.03, 0.17);
      const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), voidMat); mouth.scale.set(0.8, 1.6, 0.5); mouth.position.set(0, -0.1, 0.17);
      head.add(cr, eL, eR, mouth);
      const legL = makeLimb(0.82, 0.82, 0.075, paleMat); legL.root.position.set(-0.18, 1.5, 0);
      const legR = makeLimb(0.82, 0.82, 0.075, paleMat); legR.root.position.set(0.18, 1.5, 0);
      const armL = makeLimb(0.88, 0.96, 0.055, paleMat); armL.root.position.set(-0.32, 2.38, 0);
      const armR = makeLimb(0.88, 0.96, 0.055, paleMat); armR.root.position.set(0.32, 2.38, 0);
      g.add(torso, head, legL.root, legR.root, armL.root, armR.root);
      this.parts = { torso, head, legL, legR, armL, armR };
    } else if (type === 'smiler') {
      // Level 2: Pitch-black shadow mass with chilling glowing white curved smile & wide glowing eyes
      const darkMat = new THREE.MeshBasicMaterial({ color: 0x030304 });
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 12), darkMat);
      body.scale.set(0.9, 1.75, 0.75);
      body.position.y = 1.65;
      g.add(body);

      const face = new THREE.Group();
      face.position.set(0, 1.98, 0.44);
      // Wide chilling glowing white eyes
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), glowMat); eL.scale.set(1, 1.25, 0.4); eL.position.set(-0.19, 0.18, 0);
      const eR = eL.clone(); eR.position.x = 0.19;
      face.add(eL, eR);
      // Curved glowing jagged grin built from luminous tooth arcs
      for (let i = -4; i <= 4; i++) {
        const t = i / 4;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.095 - Math.abs(t) * 0.04, 0.04), glowMat);
        tooth.position.set(t * 0.34, -0.14 + t * t * 0.15, 0);
        tooth.rotation.z = t * 0.45;
        face.add(tooth);
      }
      const aura = new THREE.PointLight(0xffffff, 0.45, 4.5, 2.0);
      aura.position.set(0, 0, 0.35);
      face.add(aura);
      g.add(face);
      this.parts = { face, body };
    } else {
      // Level 37: Hydrolitis Lurker (translucent dark-cyan rippled aquatic entity + water rings)
      const aqMat = new THREE.MeshStandardMaterial({
        color: 0x0a4a57, emissive: 0x062d36, emissiveIntensity: 0.7,
        transparent: true, opacity: 0.74, roughness: 0.12, metalness: 0.3
      });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 1.9, 10), aqMat);
      torso.position.y = 1.25;
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 1), aqMat);
      head.position.y = 2.35;
      const eyeM = new THREE.MeshBasicMaterial({ color: 0x76ffff });
      const eL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), eyeM); eL.position.set(-0.09, 2.38, 0.24);
      const eR = eL.clone(); eR.position.x = 0.09;
      const ring1 = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), new THREE.MeshBasicMaterial({ color: 0x9ef9ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
      ring1.rotation.x = -Math.PI / 2; ring1.position.y = 0.24;
      const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.08, 24), new THREE.MeshBasicMaterial({ color: 0x76e8f2, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.245;
      g.add(torso, head, eL, eR, ring1, ring2);
      this.parts = { torso, head, ring1, ring2 };
    }
    return g;
  }

  alertTo(x, z, priority = false) {
    if (!this.active || this.grace > 0) return;
    if ((this.state === 'HUNT' || this.state === 'NOTICE') && !priority) return;
    this.lastSeenX = x; this.lastSeenZ = z;
    if (this.state !== 'HUNT' && this.state !== 'NOTICE') {
      this.state = 'INVESTIGATE';
      this.stateTimer = 10;
      this._planTo(x, z);
    }
  }

  _planTo(x, z) {
    const p = findPath(this.x, this.z, x, z);
    if (p) this.path = p;
  }

  _pickPatrol() {
    const n = game.gridSize;
    for (let i = 0; i < 36; i++) {
      const gx = 1 + Math.floor(Math.random() * (n - 2));
      const gz = 1 + Math.floor(Math.random() * (n - 2));
      if (isWalkable(gx, gz)) {
        const w = cellToWorld(gx, gz);
        const p = findPath(this.x, this.z, w.x, w.z);
        if (p) { this.path = p; return; }
      }
    }
    this.path = [];
  }

  hasLineOfSight() {
    const dx = player.pos.x - this.x;
    const dz = player.pos.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) return true;
    const steps = Math.ceil(dist / 0.45);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = this.x + dx * t;
      const sz = this.z + dz * t;
      const c = worldToCell(sx, sz);
      if (!isWalkable(c.gx, c.gz)) return false;
      for (let k = 0; k < game.colliders.length; k++) {
        const b = game.colliders[k];
        if (b.lowCover && !player.crouching) continue; // you can see over low cover unless crouched
        if (sx >= b.minX && sx <= b.maxX && sz >= b.minZ && sz <= b.maxZ) return false;
      }
    }
    return true;
  }

  /** @returns {number} distance to the player */
  update(dt) {
    if (!this.active || !this.root) return 999;

    const mode = MODES[settings.mode];
    const isNightmare = settings.mode === 'nightmare';
    const dist = Math.hypot(player.pos.x - this.x, player.pos.z - this.z);
    this.shriekCd = Math.max(0, this.shriekCd - dt);
    this.pathTimer -= dt;
    const dormant = this.grace > 0;
    if (dormant) this.grace -= dt;

    // Detection: sight range shrinks with flashlight off / crouching
    let visRange = mode.sightRange;
    if (!player.flashlightOn) visRange *= 0.56;
    if (player.crouching) visRange *= 0.68;
    if (!player.flashlightOn && player.crouching) visRange = isNightmare ? 6.8 : 4.8;

    const canSee = !dormant && dist <= visRange && this.hasLineOfSight();
    const hearRange = player.sprinting ? mode.hearSprint : (player.noise > 0.3 ? 6.0 : 2.5);
    const canHear = !dormant && dist <= hearRange && player.noise > 0.14;

    if (this.state === 'NOTICE') {
      // Frozen wind-up: it tracks you with its gaze, then the chase starts
      this.noticeTimer -= dt;
      this.lastSeenX = player.pos.x; this.lastSeenZ = player.pos.z;
      if (this.noticeTimer <= 0) { this.state = 'HUNT'; this.pathTimer = 0; }
    } else if (canSee) {
      if (this.state !== 'HUNT') {
        game.timesSpotted++;
        if (this.noticeTime > 0) {
          this.state = 'NOTICE';
          this.noticeTimer = this.noticeTime;
          this.path = [];
        } else {
          this.state = 'HUNT';
        }
        if (this.shriekCd <= 0) {
          sound.playShriek(false);
          this.shriekCd = 8.5;
          player.shake = Math.max(player.shake, 0.28);
        }
      }
      this.lastSeenX = player.pos.x; this.lastSeenZ = player.pos.z;
      this.losLostTimer = 0;
    } else if (this.state === 'HUNT') {
      this.losLostTimer += dt;
      const giveUp = (!player.flashlightOn && player.crouching) ? 2.8 : mode.giveUp;
      if (this.losLostTimer >= giveUp) {
        this.state = 'SEARCH';
        this.stateTimer = 4.6;
        this._planTo(this.lastSeenX, this.lastSeenZ);
      }
    } else if (canHear) {
      this.lastSeenX = player.pos.x; this.lastSeenZ = player.pos.z;
      if (this.state !== 'INVESTIGATE') {
        this.state = 'INVESTIGATE';
        this.stateTimer = 8.0;
        this._planTo(this.lastSeenX, this.lastSeenZ);
      }
    }

    // Speed (Level 1 blackout makes The Stalker faster)
    const loBoost = (game.levelIdx === 1 && game.lightsOut) ? 1.32 : 1.0;
    let speed = 2.85;
    if (this.state === 'INVESTIGATE') speed = 3.6;
    else if (this.state === 'HUNT') speed = 5.1;
    else if (this.state === 'SEARCH') speed = 2.6;
    else if (this.state === 'NOTICE') speed = 0;
    speed *= mode.speedMul * loBoost;

    if (this.state === 'HUNT') {
      if (this.pathTimer <= 0) {
        this.pathTimer = 0.34;
        this._planTo(this.lastSeenX, this.lastSeenZ);
      }
    } else if (this.state === 'INVESTIGATE' || this.state === 'SEARCH') {
      this.stateTimer -= dt;
      if (this.path.length === 0 || this.stateTimer <= 0) {
        this.state = 'PATROL';
        this._pickPatrol();
      }
    } else if (this.path.length === 0) {
      this._pickPatrol();
    }

    let tx = 0, tz = 0, hasTarget = false;
    if (this.state === 'HUNT' && canSee && dist < 11) {
      tx = player.pos.x; tz = player.pos.z; hasTarget = true;
    } else if (this.path.length > 0) {
      let node = this.path[0];
      if (Math.hypot(node.x - this.x, node.z - this.z) < 0.65) {
        this.path.shift();
        node = this.path[0];
      }
      if (node) { tx = node.x; tz = node.z; hasTarget = true; }
    }

    let moving = false;
    if (hasTarget && speed > 0) {
      const dx = tx - this.x, dz = tz - this.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        moving = true;
        const step = Math.min(d, speed * dt);
        this.x += (dx / d) * step;
        this.z += (dz / d) * step;
        this._turnTowards(Math.atan2(dx, dz), dt);
      }
    } else if (this.state === 'NOTICE') {
      this._turnTowards(Math.atan2(player.pos.x - this.x, player.pos.z - this.z), dt);
    }

    // Stuck recovery: trying to move but barely progressing means the path is bad, so re-plan
    this.stuckTimer += dt;
    if (this.stuckTimer >= 1.5) {
      if (moving && Math.hypot(this.x - this.stuckX, this.z - this.stuckZ) < 0.25) {
        if (this.state === 'PATROL') this._pickPatrol();
        else this._planTo(this.lastSeenX, this.lastSeenZ);
      }
      this.stuckTimer = 0;
      this.stuckX = this.x;
      this.stuckZ = this.z;
    }

    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;
    this.animate(dt, moving ? speed : 0, dist);

    if (!dormant && this.state !== 'NOTICE' && dist < 1.32 && this.hasLineOfSight()) this.caught = true;
    return dist;
  }

  _turnTowards(wantYaw, dt) {
    let diff = wantYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, dt * 8.5);
  }

  animate(dt, speed, dist) {
    this.animTime += dt;
    const prevSin = Math.sin(this.stepPhase);
    this.stepPhase += dt * (speed > 0 ? speed * 2.0 : 1.4);
    const curSin = Math.sin(this.stepPhase);
    if (speed > 0 && this.entityType !== 'lurker' && ((prevSin < 0 && curSin >= 0) || (prevSin > 0 && curSin <= 0))) {
      sound.playEntityStep(dist);
    }

    const p = this.parts;
    if (this.entityType === 'bacteria' || this.entityType === 'stalker') {
      const aggressive = this.state === 'HUNT' || this.state === 'NOTICE';
      const amp = speed > 0 ? (this.state === 'HUNT' ? 0.65 : 0.42) : 0.05;
      const tw = (this.entityType === 'bacteria' && Math.random() < (aggressive ? 0.28 : 0.16)) ? (Math.random() - 0.5) * 0.4 : 0;
      p.legL.root.rotation.x = curSin * amp;
      p.legR.root.rotation.x = -curSin * amp;
      p.armL.root.rotation.x = -curSin * amp * 1.1 - (aggressive ? 0.85 : 0.15) + tw;
      p.armR.root.rotation.x = curSin * amp * 1.1 - (aggressive ? 0.85 : 0.15) - tw;
      p.head.rotation.z = Math.sin(this.animTime * 6) * 0.14 + tw;
    } else if (this.entityType === 'smiler') {
      p.face.position.y = 1.98 + Math.sin(this.animTime * 4.2) * 0.09;
      p.face.rotation.z = Math.sin(this.animTime * 2.5) * 0.08;
      p.body.scale.x = 0.9 + Math.sin(this.animTime * 7) * 0.06;
    } else if (this.entityType === 'lurker') {
      p.torso.position.y = 1.25 + Math.sin(this.animTime * 3.0) * 0.12;
      p.head.position.y = 2.35 + Math.sin(this.animTime * 3.0) * 0.12;
      const s1 = 1 + ((this.animTime * 0.9) % 1) * 1.15;
      const s2 = 1 + (((this.animTime * 0.9) + 0.5) % 1) * 1.15;
      p.ring1.scale.set(s1, s1, 1);
      p.ring1.material.opacity = Math.max(0, 0.65 * (2.15 - s1));
      p.ring2.scale.set(s2, s2, 1);
      p.ring2.material.opacity = Math.max(0, 0.55 * (2.15 - s2));
    }
  }
}

export const entity = new EntityAI();
