/* global THREE */
// Game state machine and per-frame simulation.
import {
  BOUNDS, SECTOR_SECONDS, MAX_DT, SHIP, COMBO, TRIPLE_SHOT_SECONDS, ROLL, QUALITY
} from './config.js';
import { releaseEntity } from './assets.js';
import { animateEngines } from './player.js';
import {
  createPlayerLaser, createAsteroid, createEnemy, createEnemyBolt, createWarpRing, createPowerup
} from './entities.js';
import { Input } from './input.js';
import {
  saveSettings, saveRecords, defaultSettings, isTutorialDone, markTutorialDone
} from './storage.js';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

const COLOR_NORMAL = 0x00f0ff;
const COLOR_LOCKED = 0xff4d6d;
const COLOR_HIT = 0xffffff;

export class Game {
  constructor({ world, assets, ship, effects, audio, ui, settings, records }) {
    this.world = world;
    this.scene = world.scene;
    this.camera = world.camera;
    this.assets = assets;
    this.ship = ship;
    this.effects = effects;
    this.audio = audio;
    this.ui = ui;
    this.settings = settings;
    this.records = records;

    this.state = 'MENU'; // MENU | PLAYING | PAUSED | GAMEOVER
    this.run = this._newRun();
    this.clock = 0;
    this.lastFrame = performance.now();
    this.overlayTimer = 0;

    this.shipPos = new THREE.Vector3();
    this.shipVel = new THREE.Vector3();
    this.shipRot = { pitch: 0, yaw: 0, roll: 0 };
    this.shield = SHIP.maxShield;
    this.boost = SHIP.maxBoost;
    this.isBoosting = false;
    this.fireCooldown = 0;
    this.tripleTimer = 0;
    this.invulnTimer = 0;
    this.shieldFlash = 0;
    this.hitMarker = 0;
    this.warnTimer = 0;
    this.cameraShake = 0;
    this.orbit = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 };
    this.roll = { active: false, timer: 0, dir: 1, cooldown: 0 };
    this.spawn = { asteroid: 0, enemy: 0, ring: 0, powerup: 0 };

    this.lasers = [];
    this.enemyBolts = [];
    this.asteroids = [];
    this.enemies = [];
    this.rings = [];
    this.powerups = [];

    this.hintIndex = 0;
    this.hintsActive = false;

    // Reusable scratch objects: the frame loop never allocates vectors.
    this._axis = { x: 0, y: 0 };
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._hud = {
      score: 0, best: 0, sector: 1, combo: 1, comboPct: 0, shieldPct: 100, boostPct: 100,
      rollCooling: false, tripleLeftPct: 0
    };

    const byId = (id) => document.getElementById(id);
    this.input = new Input(
      {
        joystickZone: byId('joystick-zone'),
        joystickKnob: byId('joystick-knob'),
        btnFire: byId('btn-touch-fire'),
        btnBoost: byId('btn-touch-boost'),
        btnRoll: byId('btn-touch-roll')
      },
      {
        isPlaying: () => this.state === 'PLAYING',
        onGesture: () => this.audio.unlock(),
        onEscape: () => this.handleEscape(),
        onMute: () => this.toggleMute(),
        onFullscreen: () => this.toggleFullscreen(),
        onConfirm: () => this.handleConfirm(),
        onRoll: (dir) => this.triggerBarrelRoll(dir),
        onLook: (dx, dy) => this._look(dx, dy)
      }
    );

    this._loop = this._loop.bind(this);
    window.addEventListener('resize', () => this.world.resize());
    document.addEventListener('fullscreenchange', () => this.world.resize());
    document.addEventListener('visibilitychange', () => this._onVisibility());
    world.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.pause();
    });

    this.applySettings();
    this.ui.setRecords(this.records);
    this.ui.updateHud(this._hudSnapshot());
  }

  start() {
    this.lastFrame = performance.now();
    requestAnimationFrame(this._loop);
  }

  _newRun() {
    return {
      score: 0, combo: 1, comboTimer: 0, maxCombo: 1, sector: 1, time: 0,
      kills: 0, rings: 0, shots: 0, hits: 0, closeCalls: 0
    };
  }

  // ---------------------------------------------------------------------------
  // Settings and platform
  // ---------------------------------------------------------------------------
  applySettings() {
    const s = this.settings;
    this.audio.setVolumes(s);
    this.world.setQuality(s.quality);
    this.effects.density = QUALITY[s.quality].particles;
    this.ui.renderSettings(s);
  }

  changeSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    if (key === 'quality') {
      this.world.setQuality(value);
      this.effects.density = QUALITY[value].particles;
      document.documentElement.dataset.quality = value;
    } else if (key === 'reduceMotion') {
      document.documentElement.classList.toggle('reduce-motion', value);
    } else if (key === 'master' || key === 'music' || key === 'sfx') {
      this.audio.setVolumes(this.settings);
    }
  }

  resetSettings() {
    Object.assign(this.settings, defaultSettings());
    saveSettings(this.settings);
    this.applySettings();
  }

  toggleMute() {
    this.audio.unlock();
    this.settings.muted = !this.settings.muted;
    saveSettings(this.settings);
    this.audio.setVolumes(this.settings);
    this.ui.setMuted(this.settings.muted);
  }

  toggleFullscreen() {
    const doc = document;
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
        const p = exit && exit.call(doc);
        if (p && p.catch) p.catch(() => {});
      } else {
        const el = doc.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        const p = req && req.call(el);
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {
      /* fullscreen not permitted here */
    }
  }

  _onVisibility() {
    if (document.hidden) {
      if (this.state === 'PLAYING') this.pause();
      this.audio.suspend();
    } else {
      this.audio.resume();
      this.lastFrame = performance.now();
    }
  }

  _look(dx, dy) {
    if (this.state !== 'PLAYING' && this.state !== 'MENU') return;
    const k = this.settings.sensitivity;
    this.orbit.targetYaw = clamp(this.orbit.targetYaw - dx * 0.0055 * k, -1.1, 1.1);
    this.orbit.targetPitch = clamp(this.orbit.targetPitch + dy * 0.0045 * k, -0.55, 0.65);
  }

  handleEscape() {
    if (this.ui.panelOpen) this.ui.closePanel();
    else if (this.state === 'PLAYING') this.pause();
    else if (this.state === 'PAUSED') this.resume();
  }

  handleConfirm() {
    if (this.ui.panelOpen) return;
    if (this.state === 'MENU' || this.state === 'GAMEOVER') this.startRun();
    else if (this.state === 'PAUSED') this.resume();
  }

  // ---------------------------------------------------------------------------
  // State transitions
  // ---------------------------------------------------------------------------
  startRun() {
    this.audio.unlock();
    clearTimeout(this.overlayTimer);
    this._clearWorld();
    this.run = this._newRun();

    this.shipPos.set(0, 0, 0);
    this.shipVel.set(0, 0, 0);
    this.shipRot.pitch = this.shipRot.yaw = this.shipRot.roll = 0;
    this.ship.group.position.copy(this.shipPos);
    this.ship.group.rotation.set(0, 0, 0);
    this.ship.group.visible = true;
    this.ship.shield.material.opacity = 0;

    this.shield = SHIP.maxShield;
    this.boost = SHIP.maxBoost;
    this.isBoosting = false;
    this.fireCooldown = 0;
    this.tripleTimer = 0;
    this.invulnTimer = 1.2;
    this.shieldFlash = 0;
    this.hitMarker = 0;
    this.warnTimer = 0;
    this.cameraShake = 0;
    this.orbit.targetYaw = this.orbit.targetPitch = 0;
    this.roll.active = false;
    this.roll.cooldown = 0;
    this.spawn.asteroid = 0.45;
    this.spawn.enemy = 5.0;
    this.spawn.ring = 3.4;
    this.spawn.powerup = 10.5;
    this.camera.fov = 64;
    this.camera.updateProjectionMatrix();

    this.input.reset();
    this.input.used.move = this.input.used.fire = this.input.used.roll = this.input.used.boost = false;
    this.hintIndex = 0;
    this.hintsActive = !isTutorialDone();

    this.state = 'PLAYING';
    this.world.reticle.visible = true;
    this.audio.duckMusic(false);
    this.audio.setIntensity(0);

    this.ui.showOverlay(null);
    this.ui.showHud(true);
    this.ui.setTouch(this.input.touchEnabled);
    this.ui.banner(1);
    this.audio.playSectorUp();
    this.ui.updateHud(this._hudSnapshot());
  }

  pause() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.audio.stopBoostLoop();
    this.audio.duckMusic(true);
    this.input.reset();
    this.ui.setTouch(false);
    this.ui.setAlert(false);
    this.ui.showOverlay('pause');
  }

  resume() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.audio.duckMusic(false);
    this.ui.showOverlay(null);
    this.ui.setTouch(this.input.touchEnabled);
    this.lastFrame = performance.now();
  }

  toMenu() {
    clearTimeout(this.overlayTimer);
    this._clearWorld();
    this.state = 'MENU';
    this.input.reset();
    this.world.reticle.visible = false;
    this.ship.group.visible = true;
    this.audio.duckMusic(false);
    this.audio.setIntensity(0);
    this.ui.showHud(false);
    this.ui.setTouch(false);
    this.ui.setRecords(this.records);
    this.ui.showOverlay('start');
  }

  gameOver() {
    this.state = 'GAMEOVER';
    this.audio.stopBoostLoop();
    this.audio.playExplosion(1.6);
    this.input.reset();
    this.isBoosting = false;

    this.effects.explode(this.shipPos, 0x00f0ff, 1.8, 36);
    this.effects.explode(this.shipPos, 0xff7b00, 1.5, 28);
    this.ship.group.visible = false;
    this.world.reticle.visible = false;
    this._addShake(1.4, 1.4);

    const run = this.run;
    const finalScore = Math.floor(run.score);
    const isRecord = finalScore > this.records.bestScore;
    const rec = this.records;
    rec.bestScore = Math.max(rec.bestScore, finalScore);
    rec.bestTime = Math.max(rec.bestTime, Math.floor(run.time));
    rec.bestSector = Math.max(rec.bestSector, run.sector);
    rec.bestCombo = Math.max(rec.bestCombo, run.maxCombo);
    rec.runs++;
    saveRecords(rec);
    if (run.time > 25) markTutorialDone();

    const report = {
      score: finalScore,
      best: rec.bestScore,
      sector: run.sector,
      time: run.time,
      kills: run.kills,
      accuracy: run.shots > 0 ? Math.round((run.hits / run.shots) * 100) : 0,
      rings: run.rings,
      maxCombo: run.maxCombo,
      isRecord
    };

    this.ui.showHud(false);
    this.ui.setTouch(false);
    this.ui.setAlert(false);
    this.ui.setFx('boost', 0);
    this.ui.hideHint();
    this.overlayTimer = setTimeout(() => {
      if (this.state === 'GAMEOVER') this.ui.showGameOver(report);
    }, 680);
  }

  _clearWorld() {
    const sweep = (list) => {
      for (const e of list) releaseEntity(this.scene, e);
      list.length = 0;
    };
    sweep(this.lasers);
    sweep(this.enemyBolts);
    sweep(this.asteroids);
    sweep(this.enemies);
    sweep(this.rings);
    sweep(this.powerups);
    this.effects.clear();
    this.audio.stopBoostLoop();
    this.ui.clearPopups();
    this.ui.hideBanner();
    this.ui.hideHint();
    this.ui.setAlert(false);
    this.ui.setFx('boost', 0);
  }

  // ---------------------------------------------------------------------------
  // Frame loop
  // ---------------------------------------------------------------------------
  _loop(now) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(Math.max((now - this.lastFrame) / 1000, 0), MAX_DT);
    this.lastFrame = now;
    this.clock += dt;

    if (this.state === 'MENU') {
      this._updateMenuShowcase(dt);
    } else if (this.state === 'PLAYING') {
      this._updateGameplay(dt);
    } else if (this.state === 'GAMEOVER') {
      this.effects.update(dt);
      this.world.update(dt, 45, false, this.shipPos.x, this.shipPos.y);
      this._updateCamera(dt, false);
    }
    this.world.render();
  }

  _updateMenuShowcase(dt) {
    const t = this.clock;
    const g = this.ship.group;
    g.position.set(Math.sin(t * 0.9) * 1.1, Math.cos(t * 1.3) * 0.55 - 0.6, 0);
    g.rotation.set(Math.sin(t * 1.1) * 0.08, Math.sin(t * 0.55) * 0.15, Math.sin(t * 0.9) * -0.18);
    animateEngines(this.ship, false, t);
    this.world.update(dt, 62, false, 0, 0);

    const o = this.orbit;
    o.yaw = lerp(o.yaw, o.targetYaw, dt * 5);
    o.pitch = lerp(o.pitch, o.targetPitch, dt * 5);
    const angle = Math.sin(t * 0.25) * 0.42 + o.yaw;
    this.camera.position.set(
      Math.sin(angle) * 11.2,
      2.9 + o.pitch * 5 + Math.sin(t * 0.6) * 0.4,
      Math.cos(angle) * 11.2
    );
    this.camera.lookAt(0, -0.3, -2.5);
  }

  _updateGameplay(dt) {
    const run = this.run;
    const input = this.input;
    run.time += dt;

    // Sector progression: bonus points and a small repair each time the corridor speeds up.
    const sector = 1 + Math.floor(run.time / SECTOR_SECONDS);
    if (sector > run.sector) {
      run.sector = sector;
      const bonus = 250 * sector;
      run.score += bonus;
      this.shield = Math.min(SHIP.maxShield, this.shield + 15);
      this.ui.banner(sector);
      this._popup(this.shipPos, `SECTOR BONUS +${bonus}`, '#ffb800');
      this.audio.playSectorUp();
      this.audio.setIntensity((sector - 1) / 5);
    }

    // Turbo boost
    if (input.boosting && this.boost > 4) {
      if (!this.isBoosting) {
        this.isBoosting = true;
        this.audio.startBoostLoop();
      }
      this.boost = Math.max(0, this.boost - dt * 36);
      if (this.boost <= 0.5) {
        this.isBoosting = false;
        this.audio.stopBoostLoop();
      }
    } else {
      if (this.isBoosting) {
        this.isBoosting = false;
        this.audio.stopBoostLoop();
      }
      this.boost = Math.min(SHIP.maxBoost, this.boost + dt * 16.5);
    }
    this.ui.setFx('boost', this.isBoosting && !this.settings.reduceMotion ? 1 : 0);

    const baseSpeed = 88 + (run.sector - 1) * 14;
    const speed = this.isBoosting ? baseSpeed * 1.72 : baseSpeed;
    run.score += (this.isBoosting ? 24 : 11) * dt;

    // Steering
    input.readAxis(this._axis);
    const moveX = this._axis.x;
    const moveY = this.settings.invertY ? -this._axis.y : this._axis.y;
    const accel = this.isBoosting ? 132 : 108;
    const damping = 5.4;
    this.shipVel.x += (moveX * accel - this.shipVel.x * damping) * dt;
    this.shipVel.y += (moveY * accel - this.shipVel.y * damping) * dt;
    this.shipPos.x += this.shipVel.x * dt;
    this.shipPos.y += this.shipVel.y * dt;

    if (Math.abs(this.shipPos.x) > BOUNDS.x) {
      this.shipPos.x = Math.sign(this.shipPos.x) * BOUNDS.x;
      this.shipVel.x *= -0.15;
    }
    if (Math.abs(this.shipPos.y) > BOUNDS.y) {
      this.shipPos.y = Math.sign(this.shipPos.y) * BOUNDS.y;
      this.shipVel.y *= -0.15;
    }

    const rot = this.shipRot;
    const k = dt * 8.5;
    rot.pitch = lerp(rot.pitch, clamp(this.shipVel.y * 0.015, -0.42, 0.42), k);
    rot.yaw = lerp(rot.yaw, clamp(-this.shipVel.x * 0.011, -0.32, 0.32), k);
    rot.roll = lerp(rot.roll, clamp(-this.shipVel.x * 0.028, -0.78, 0.78), k);

    let rollExtra = 0;
    if (this.roll.active) {
      this.roll.timer += dt;
      const p = Math.min(1, this.roll.timer / ROLL.duration);
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      rollExtra = eased * Math.PI * 2 * this.roll.dir;
      if (p >= 1) this.roll.active = false;
    }

    this.ship.group.position.copy(this.shipPos);
    this.ship.group.rotation.set(rot.pitch, rot.yaw, rot.roll + rollExtra);

    // Timers
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.roll.cooldown > 0) this.roll.cooldown -= dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.hitMarker > 0) this.hitMarker -= dt;
    if (this.tripleTimer > 0) this.tripleTimer = Math.max(0, this.tripleTimer - dt);
    if (run.combo > 1) {
      run.comboTimer -= dt;
      if (run.comboTimer <= 0) {
        run.combo = 1;
        run.comboTimer = 0;
      }
    }

    const shieldMat = this.ship.shield.material;
    if (this.shieldFlash > 0) {
      this.shieldFlash -= dt;
      shieldMat.opacity = Math.max(0, (this.shieldFlash / 0.48) * 0.55);
      shieldMat.color.setHex(this.roll.active ? 0x00f0ff : 0x10ff9c);
      this.ship.shield.rotation.y += dt * 3.5;
    } else {
      shieldMat.opacity = 0;
    }

    if (input.firing) this._firePlayerLaser();

    // Low-hull warning
    const critical = this.shield <= SHIP.maxShield * 0.28;
    this.ui.setAlert(critical);
    if (critical) {
      this.warnTimer -= dt;
      if (this.warnTimer <= 0) {
        this.audio.playWarning();
        this.warnTimer = 1.4;
      }
    }

    animateEngines(this.ship, this.isBoosting, this.clock);
    this.world.update(dt, speed, this.isBoosting, this.shipPos.x, this.shipPos.y);
    this._updateReticle(dt);
    this._updateCamera(dt, this.isBoosting);
    this._updateSpawners(dt);

    this._updateLasers(dt);
    this._updateAsteroids(dt, speed);
    this._updateEnemies(dt, speed);
    this._updateEnemyBolts(dt);
    this._updateRings(dt, speed);
    this._updatePowerups(dt, speed);
    this.effects.update(dt);

    this._updateHints();
    this.ui.updateHud(this._hudSnapshot());
  }

  _hudSnapshot() {
    const h = this._hud;
    const run = this.run;
    h.score = run.score;
    h.best = this.records.bestScore;
    h.sector = run.sector;
    h.combo = run.combo;
    h.comboPct = (run.comboTimer / COMBO.duration) * 100;
    h.shieldPct = Math.ceil((this.shield / SHIP.maxShield) * 100);
    h.boostPct = Math.round((this.boost / SHIP.maxBoost) * 100);
    h.rollCooling = this.roll.cooldown > 0;
    h.tripleLeftPct = this.tripleTimer > 0 ? (this.tripleTimer / TRIPLE_SHOT_SECONDS) * 100 : 0;
    return h;
  }

  // ---------------------------------------------------------------------------
  // Tutorial hints (first runs only)
  // ---------------------------------------------------------------------------
  _updateHints() {
    if (!this.hintsActive) return;
    const touch = this.input.touchEnabled;
    const used = this.input.used;
    const t = this.run.time;
    const steps = [
      { at: 0.8, skip: used.move, text: touch ? 'Drag the left stick to steer' : 'Steer with WASD or the arrow keys' },
      { at: 5, skip: used.fire, text: touch ? 'Hold FIRE to shoot asteroids and drones' : 'Hold SPACE or the mouse button to fire' },
      { at: 10, skip: this.run.rings > 0, text: 'Fly through glowing warp rings for combo, boost and repairs' },
      { at: 16, skip: used.roll, text: touch ? 'Tap ROLL to dodge: invulnerable and deflects enemy bolts' : 'Press Q or E to barrel roll: invulnerable, and it deflects enemy bolts' },
      { at: 22, skip: used.boost, text: touch ? 'Hold BOOST for a turbo burst' : 'Hold SHIFT for a turbo burst' }
    ];
    const step = steps[this.hintIndex];
    if (!step) {
      this.hintsActive = false;
      markTutorialDone();
      return;
    }
    if (t >= step.at) {
      if (!step.skip) this.ui.hint(step.text);
      this.hintIndex++;
    }
  }

  // ---------------------------------------------------------------------------
  // Weapons and actions
  // ---------------------------------------------------------------------------
  _firePlayerLaser() {
    if (this.fireCooldown > 0) return;
    const triple = this.tripleTimer > 0;
    this.fireCooldown = triple ? 0.14 : 0.165;
    this.audio.playLaser(triple);

    const aimVx = -this.shipRot.yaw * 46;
    const aimVy = this.shipRot.pitch * 46;
    const count = triple ? 3 : 2;
    const xs = triple ? [-1.85, 0, 1.85] : [-1.85, 1.85];
    const vxs = triple ? [-5.5, 0, 5.5] : [0, 0];
    this.run.shots += count;

    for (let i = 0; i < count; i++) {
      this._v1.set(xs[i], i === 1 && triple ? -0.1 : -0.15, -1.7).applyEuler(this.ship.group.rotation);
      this._v2.copy(this.shipPos).add(this._v1);
      const vel = new THREE.Vector3(aimVx + vxs[i], aimVy, -235);
      const laser = createPlayerLaser(this.assets, this._v2, vel, triple);
      this.scene.add(laser.mesh);
      this.lasers.push(laser);
    }
  }

  triggerBarrelRoll(direction = 1) {
    if (this.state !== 'PLAYING' || this.roll.active || this.roll.cooldown > 0) return;
    this.roll.active = true;
    this.roll.timer = 0;
    this.roll.dir = direction;
    this.roll.cooldown = ROLL.cooldown;
    this.invulnTimer = Math.max(this.invulnTimer, 0.56);
    this.shieldFlash = 0.48;
    this.shipVel.x += -direction * 22;
    this.input.used.roll = true;
    this.audio.playRoll();
  }

  _applyDamage(amount) {
    if (this.invulnTimer > 0 || this.state !== 'PLAYING') return;
    this.shield = Math.max(0, this.shield - amount);
    this.invulnTimer = 0.72;
    this.shieldFlash = 0.45;
    this._addShake(0.65, 1.2);
    this.run.combo = 1;
    this.run.comboTimer = 0;
    this.ui.flash('damage', 260);
    this.audio.playHit();
    if (this.shield <= 0) this.gameOver();
  }

  _addShake(amount, cap) {
    if (!this.settings.screenShake || this.settings.reduceMotion) return;
    this.cameraShake = Math.min(cap, this.cameraShake + amount);
  }

  _bumpCombo() {
    const run = this.run;
    run.combo = Math.min(COMBO.max, run.combo + 1);
    run.maxCombo = Math.max(run.maxCombo, run.combo);
    run.comboTimer = COMBO.duration;
    this.ui.pulseCombo();
  }

  _addScore(base, worldPos = null, prefix = '') {
    const gained = Math.round(base * this.run.combo);
    this.run.score += gained;
    if (worldPos) {
      this._popup(worldPos, prefix ? `${prefix} +${gained}` : `+${gained}`, this.run.combo >= 3 ? '#ff2e93' : '#00f0ff');
    }
  }

  _popup(worldPos, text, color) {
    const v = this._v1.copy(worldPos).project(this.camera);
    if (v.z > 1) return;
    this.ui.popup(
      (v.x * 0.5 + 0.5) * window.innerWidth,
      (-v.y * 0.5 + 0.5) * window.innerHeight,
      text,
      color
    );
  }

  _confirmHit() {
    this.run.hits++;
    this.hitMarker = 0.1;
    this.audio.playTick();
  }

  // ---------------------------------------------------------------------------
  // Camera and reticle
  // ---------------------------------------------------------------------------
  _updateReticle(dt) {
    const reticle = this.world.reticle;
    const near = reticle.near;
    const far = reticle.far;
    const aimXNear = this.shipPos.x - this.shipRot.yaw * 7.5;
    const aimYNear = this.shipPos.y + this.shipRot.pitch * 7.5;
    const aimXFar = this.shipPos.x - this.shipRot.yaw * 17;
    const aimYFar = this.shipPos.y + this.shipRot.pitch * 17;

    near.position.x = lerp(near.position.x, aimXNear, dt * 16);
    near.position.y = lerp(near.position.y, aimYNear, dt * 16);
    far.position.x = lerp(far.position.x, aimXFar, dt * 14);
    far.position.y = lerp(far.position.y, aimYFar, dt * 14);
    near.rotation.z += dt * 0.9;
    far.rotation.z -= dt * 0.65;

    let locked = false;
    for (const e of this.enemies) {
      const p = e.mesh.position;
      if (p.z < -8 && Math.hypot(p.x - aimXFar, p.y - aimYFar) < 5.5) {
        locked = true;
        break;
      }
    }
    if (!locked) {
      for (const a of this.asteroids) {
        const p = a.mesh.position;
        if (p.z < -10 && p.z > -150 && Math.hypot(p.x - aimXFar, p.y - aimYFar) < a.radius + 2.8) {
          locked = true;
          break;
        }
      }
    }
    const color = this.hitMarker > 0 ? COLOR_HIT : (locked ? COLOR_LOCKED : COLOR_NORMAL);
    near.userData.mat.color.setHex(color);
    far.userData.mat.color.setHex(color);
  }

  _updateCamera(dt, boosting) {
    const o = this.orbit;
    const calm = this.settings.reduceMotion;
    if (!this.input.dragging && this.state === 'PLAYING') {
      o.targetYaw = lerp(o.targetYaw, 0, dt * 2.2);
      o.targetPitch = lerp(o.targetPitch, 0, dt * 2.2);
    }
    o.yaw = lerp(o.yaw, o.targetYaw, dt * 7);
    o.pitch = lerp(o.pitch, o.targetPitch, dt * 7);

    const dist = boosting ? 12.6 : 11.2;
    const cam = this.camera;
    cam.position.x = lerp(cam.position.x, this.shipPos.x * 0.78 + Math.sin(o.yaw) * dist, dt * 6.5);
    cam.position.y = lerp(cam.position.y, this.shipPos.y * 0.72 + 3.15 + o.pitch * 5.2, dt * 6.5);
    cam.position.z = lerp(cam.position.z, Math.cos(o.yaw) * dist, dt * 6.5);

    if (this.cameraShake > 0.005) {
      cam.position.x += (Math.random() - 0.5) * this.cameraShake * 1.4;
      cam.position.y += (Math.random() - 0.5) * this.cameraShake * 1.4;
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8);
    }

    const targetFov = boosting && !calm ? 82 : 64;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = lerp(cam.fov, targetFov, dt * 6.5);
      cam.updateProjectionMatrix();
    }

    cam.lookAt(this.shipPos.x * 0.9, this.shipPos.y * 0.85 + 0.5, -38);
    if (!calm) cam.rotation.z += this.shipRot.roll * 0.16;
  }

  // ---------------------------------------------------------------------------
  // Spawning
  // ---------------------------------------------------------------------------
  _updateSpawners(dt) {
    const sector = this.run.sector;
    const boostMul = this.isBoosting ? 1.35 : 1;

    this.spawn.asteroid -= dt * boostMul;
    if (this.spawn.asteroid <= 0) {
      const a = createAsteroid(this.assets, sector, this.shipPos);
      this.scene.add(a.mesh);
      this.asteroids.push(a);
      this.spawn.asteroid = Math.max(0.24, 0.74 - sector * 0.07) + Math.random() * 0.32;
    }

    this.spawn.enemy -= dt;
    if (this.spawn.enemy <= 0) {
      if (this.enemies.length < Math.min(5, 1 + Math.floor(sector * 0.75))) {
        const e = createEnemy(this.assets, sector);
        this.scene.add(e.mesh);
        this.enemies.push(e);
      }
      this.spawn.enemy = Math.max(2.1, 5.4 - sector * 0.45) + Math.random() * 1.5;
    }

    this.spawn.ring -= dt * boostMul;
    if (this.spawn.ring <= 0) {
      const r = createWarpRing(this.assets);
      this.scene.add(r.mesh);
      this.rings.push(r);
      this.spawn.ring = 4.6 + Math.random() * 2.4;
    }

    this.spawn.powerup -= dt;
    if (this.spawn.powerup <= 0) {
      this._spawnPowerup();
      this.spawn.powerup = 13 + Math.random() * 5;
    }
  }

  _spawnPowerup(pos = null) {
    const p = createPowerup(this.assets, this.shield, pos);
    this.scene.add(p.mesh);
    this.powerups.push(p);
  }

  _fireEnemyBolt(enemy) {
    const origin = this._v2.copy(enemy.mesh.position);
    origin.z += 2;
    // Lead the player slightly.
    const target = this._v1.set(
      this.shipPos.x + this.shipVel.x * 0.25,
      this.shipPos.y + this.shipVel.y * 0.25,
      this.shipPos.z
    );
    const bolt = createEnemyBolt(this.assets, origin, target, 96 + this.run.sector * 8);
    this.scene.add(bolt.mesh);
    this.enemyBolts.push(bolt);
    this.audio.playEnemyLaser();
  }

  // ---------------------------------------------------------------------------
  // Entity updates
  // ---------------------------------------------------------------------------
  _remove(list, index) {
    releaseEntity(this.scene, list[index]);
    list.splice(index, 1);
  }

  _updateLasers(dt) {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const laser = this.lasers[i];
      const pos = laser.mesh.position;
      pos.addScaledVector(laser.vel, dt);
      laser.life -= dt;
      let hit = false;

      for (let j = this.enemies.length - 1; j >= 0; j--) {
        const e = this.enemies[j];
        if (pos.distanceTo(e.mesh.position) < e.radius + 1.55) {
          e.hp -= laser.damage;
          e.hitFlash = 0.12;
          hit = true;
          this._confirmHit();
          this.effects.explode(pos, 0xff4d6d, 0.45, 7);
          if (e.hp <= 0) {
            this.run.kills++;
            this._bumpCombo();
            this._addScore(250, e.mesh.position, 'DRONE');
            this.effects.explode(e.mesh.position, 0xff2e63, 1.35, 26);
            this.audio.playExplosion(1.2);
            this._addShake(0.25, 0.65);
            if (Math.random() < 0.22) this._spawnPowerup(e.mesh.position);
            this._remove(this.enemies, j);
          }
          break;
        }
      }

      if (!hit) {
        for (let j = this.asteroids.length - 1; j >= 0; j--) {
          const a = this.asteroids[j];
          if (pos.distanceTo(a.mesh.position) < a.radius + 1.35) {
            a.hp -= laser.damage;
            a.hitFlash = 0.12;
            hit = true;
            this._confirmHit();
            this.effects.explode(pos, 0xffae42, 0.4, 6);
            if (a.hp <= 0) {
              this.run.kills++;
              this._addScore(a.isLarge ? 150 : 80, a.mesh.position);
              this.effects.explode(a.mesh.position, 0xff8c2b, a.isLarge ? 1.25 : 0.8, a.isLarge ? 24 : 14);
              this.audio.playExplosion(a.isLarge ? 1 : 0.72);
              if (a.isLarge) this._addShake(0.18, 0.55);
              this._remove(this.asteroids, j);
            }
            break;
          }
        }
      }

      if (hit || laser.life <= 0) this._remove(this.lasers, i);
    }
  }

  _updateAsteroids(dt, speed) {
    const ship = this.shipPos;
    for (let i = this.asteroids.length - 1; i >= 0; i--) {
      const a = this.asteroids[i];
      const p = a.mesh.position;
      const prevZ = p.z;
      p.x += a.vel.x * dt;
      p.y += a.vel.y * dt;
      p.z += (a.vel.z + speed * 0.92) * dt;
      a.mesh.rotation.x += a.rotSpeed.x * dt;
      a.mesh.rotation.y += a.rotSpeed.y * dt;
      a.mesh.rotation.z += a.rotSpeed.z * dt;

      const mat = a.material;
      if (a.hitFlash > 0) {
        a.hitFlash -= dt;
        mat.emissive.setHex(0xff7722);
        mat.emissiveIntensity = 1.2;
      } else {
        mat.emissive.setHex(a.isLarge ? 0x26120a : 0x0a0d18);
        mat.emissiveIntensity = 0.35;
      }

      if (Math.abs(p.z - ship.z) < a.radius + 2.2 && p.distanceTo(ship) < a.radius + SHIP.radius) {
        if (this.roll.active) {
          if (!a.evaded) {
            a.evaded = true;
            this._popup(ship, 'EVADED!', '#00f0ff');
          }
        } else {
          this._applyDamage(a.isLarge ? 28 : 18);
          if (this.state !== 'PLAYING') return;
          this.effects.explode(p, 0xff6b35, 1.1, 18);
          this._remove(this.asteroids, i);
          continue;
        }
      }

      // Close call: skimmed past the ship without touching it.
      if (!a.closeCalled && prevZ < ship.z && p.z >= ship.z) {
        a.closeCalled = true;
        const gap = Math.hypot(p.x - ship.x, p.y - ship.y) - a.radius - SHIP.radius;
        if (gap > 0 && gap < 3 && !a.evaded) {
          this.run.closeCalls++;
          this.run.score += 40;
          this.boost = Math.min(SHIP.maxBoost, this.boost + 8);
          this._popup(ship, 'CLOSE CALL +40', '#ffb800');
          this.audio.playCloseCall();
        }
      }

      if (p.z > 28) this._remove(this.asteroids, i);
    }
  }

  _updateEnemies(dt, speed) {
    const ship = this.shipPos;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const p = e.mesh.position;
      e.engagedTime += dt;
      e.phase += dt * 2.1;

      // Approach, weave and track the player, then peel past after 7.5s.
      if (e.engagedTime < 7.5 && p.z < e.hoverZ) p.z += (speed * 0.95 + 32) * dt;
      else if (e.engagedTime < 7.5) p.z += 12 * dt;
      else p.z += (speed * 1.15 + 35) * dt;

      const weaveX = lerp(e.anchorX, ship.x, 0.35) + Math.sin(e.phase) * 7.5;
      const weaveY = lerp(e.anchorY, ship.y, 0.35) + Math.cos(e.phase * 1.3) * 4.2;
      p.x = lerp(p.x, weaveX, dt * 2.2);
      p.y = lerp(p.y, weaveY, dt * 2.2);
      e.mesh.lookAt(ship.x, ship.y, ship.z + 6);

      const mat = e.material;
      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 1.4;
      } else {
        mat.emissive.setHex(0x240410);
        mat.emissiveIntensity = 0.35;
      }

      if (p.z < -20 && p.z > -165) {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          this._fireEnemyBolt(e);
          e.fireTimer = Math.max(0.85, 2.05 - this.run.sector * 0.14) + Math.random() * 0.5;
        }
      }

      if (p.distanceTo(ship) < e.radius + 2 && !this.roll.active) {
        this._applyDamage(26);
        if (this.state !== 'PLAYING') return;
        this.effects.explode(p, 0xff2e63, 1.3, 22);
        this._remove(this.enemies, i);
        continue;
      }

      if (p.z > 28) this._remove(this.enemies, i);
    }
  }

  _updateEnemyBolts(dt) {
    for (let i = this.enemyBolts.length - 1; i >= 0; i--) {
      const bolt = this.enemyBolts[i];
      const p = bolt.mesh.position;
      p.addScaledVector(bolt.vel, dt);
      bolt.life -= dt;

      if (p.distanceTo(this.shipPos) < bolt.radius + SHIP.radius) {
        if (this.roll.active) {
          this._popup(this.shipPos, 'DEFLECTED! +50', '#00f0ff');
          this.run.score += 50;
        } else {
          this._applyDamage(14);
        }
        if (this.state !== 'PLAYING') return;
        this.effects.explode(p, 0xff3b5c, 0.5, 8);
        this._remove(this.enemyBolts, i);
        continue;
      }
      if (bolt.life <= 0 || p.z > 25) this._remove(this.enemyBolts, i);
    }
  }

  _updateRings(dt, speed) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      const p = ring.mesh.position;
      const prevZ = p.z;
      p.z += speed * 0.96 * dt;
      ring.mesh.rotation.z += ring.rotSpeed * dt;

      if (!ring.passed && prevZ <= 1.2 && p.z >= -1.2) {
        const dist = Math.hypot(this.shipPos.x - p.x, this.shipPos.y - p.y);
        if (dist < ring.radius + 1) {
          ring.passed = true;
          this.run.rings++;
          this._bumpCombo();
          this._addScore(200, p, `WARP RING x${this.run.combo}`);
          this.boost = Math.min(SHIP.maxBoost, this.boost + 34);
          this.shield = Math.min(SHIP.maxShield, this.shield + 6);
          this.audio.playRing(this.run.combo);
          this.effects.explode(p, 0x00f5ff, 1.45, 16);
          this.ui.flash('shield', 220);
        }
      }
      if (p.z > 26) this._remove(this.rings, i);
    }
  }

  _updatePowerups(dt, speed) {
    const ship = this.shipPos;
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      const p = pu.mesh.position;
      p.z += speed * 0.82 * dt;
      pu.core.rotation.y += dt * 2.6;
      pu.core.rotation.x += dt * 1.4;
      pu.r1.rotation.z += dt * 2.2;
      pu.r2.rotation.y -= dt * 2.4;

      // Gentle magnet assist when a pickup drifts close to the flight line.
      const lateral = Math.hypot(ship.x - p.x, ship.y - p.y);
      if (p.z > -45 && p.z < 4 && lateral < 14) {
        const pull = 1 - Math.exp(-dt * 2.2);
        p.x += (ship.x - p.x) * pull;
        p.y += (ship.y - p.y) * pull;
      }

      if (p.distanceTo(ship) < pu.radius + 2.2) {
        this.audio.playPowerup();
        if (pu.type === 'shield') {
          this.shield = Math.min(SHIP.maxShield, this.shield + 35);
          this.shieldFlash = 0.5;
          this.ui.flash('shield', 280);
          this._popup(p, '+35 SHIELD', '#10ff9c');
          this.effects.explode(p, 0x10ff9c, 1, 14);
        } else {
          this.tripleTimer = TRIPLE_SHOT_SECONDS;
          this._popup(p, 'TRIPLE LASER!', '#ffb800');
          this.effects.explode(p, 0xffb800, 1, 14);
        }
        this._addScore(100);
        this._remove(this.powerups, i);
        continue;
      }
      if (p.z > 24) this._remove(this.powerups, i);
    }
  }
}
