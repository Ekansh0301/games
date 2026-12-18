// Game state and rules: modes, camera azimuth, walking, switches, hints,
// scoring and persistence. Rendering lives in renderer.js, DOM in ui.js.

import {
  CANONICAL_ANGLES, LOCK_TOLERANCE_DEG, MAX_FRAME_DT, QUALITY_PRESETS,
  SNAP_WINDOW_DEG, SWITCH_ANIM_SECONDS
} from './config.js';
import { DIRS, angleDelta, normAngle, project } from './geometry.js';
import { Emitter } from './emitter.js';
import { Effects } from './effects.js';
import { persistSave } from './storage.js';
import { createCampaignLevels } from './level/campaign.js';
import { generateEndlessLevel, generateRiftLevel, getCurrentRiftSlot } from './level/generator.js';
import { buildLevelGraph, solveLevel } from './level/solver.js';

const KEY_ROTATE_DEG_PER_SEC = 80;
const BACKDROP_LEVEL = 2;
const VICTORY_DELAY_SECONDS = 1.05;
const INTRO_SWING_DEG = 48;

export class Game {
  constructor(save, audio) {
    this.save = save;
    this.audio = audio;
    this.events = new Emitter();
    this.effects = new Effects();

    this.campaignLevels = createCampaignLevels();
    this.endlessSalt = (Math.floor(Date.now() / 60000) % 997) + 1;

    // 'menu' | 'playing' | 'paused' | 'complete'
    this.phase = 'menu';
    this.mode = 'campaign';
    this.campaignIndex = 0;
    this.endlessDepth = 1;
    this.riftSlot = getCurrentRiftSlot();

    this.level = null;
    this.graph = null;
    this.tileById = new Map();
    this.groupOffsets = new Map();
    this.groupAnims = [];
    this.activeSwitches = new Set();
    this.triggeredSwitches = new Set();
    this.activeOpticalIds = new Set();
    this.center = { x: 0, y: 0, z: 0 };
    this.extent = { u: 3, v: 3 };

    this.azimuth = 14;
    this.targetAzimuth = 14;
    this.autoRotating = false;
    this.keys = { left: false, right: false };
    this.rotationTravel = 0;
    this.shakeTimer = 0;
    this.shakePower = 0;
    this.elapsed = 0;

    this.currentTileId = null;
    this.walkerPos = { x: 0, y: 0, z: 0 };
    this.walkerFacing = 0;
    this.walkQueue = [];
    this.walking = false;
    this.walkStepIdx = 0;
    this.walkT = 0;
    this.lastHalfStep = -1;
    this.capeFlutter = 0;

    this.steps = 0;
    this.seams = 0;
    this.levelTime = 0;
    this.started = false;
    this.hintsUsed = 0;
    this.levelWon = false;
    this.victoryGlow = 0;
    this.victoryTimer = 0;
    this.pendingTapId = null;
    this.pendingResult = null;

    this.hoverTileId = null;
    this.hintTileId = null;
    this.hintAngle = null;
    this.hintTimer = 0;
    this.lastUnreachableToast = -Infinity;

    this.appliedQuality = null;
    this.applySettings();
  }

  /* ------------------------------ settings ------------------------------ */

  get settings() {
    return this.save.settings;
  }

  get reducedMotion() {
    return this.settings.reducedMotion;
  }

  get quality() {
    return QUALITY_PRESETS[this.settings.quality] || QUALITY_PRESETS.high;
  }

  applySettings() {
    const s = this.settings;
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx, muted: s.muted });
    if (this.appliedQuality !== s.quality) {
      this.appliedQuality = s.quality;
      this.effects.configure(this.quality);
    }
    this.events.emit('settings');
  }

  persist() {
    persistSave(this.save);
  }

  /* ------------------------------- flow --------------------------------- */

  /** First campaign level without a clear, or the last level when all are done. */
  suggestedCampaignIndex() {
    const idx = this.campaignLevels.findIndex((_, i) => !this.save.campaign[i]);
    return idx === -1 ? this.campaignLevels.length - 1 : idx;
  }

  startCampaign(index) {
    this.mode = 'campaign';
    this.campaignIndex = Math.max(0, Math.min(this.campaignLevels.length - 1, index));
    this.beginLevel(this.campaignLevels[this.campaignIndex]);
  }

  startEndless(depth = this.save.endless.depth) {
    this.mode = 'endless';
    this.endlessDepth = Math.max(1, depth);
    this.beginLevel(generateEndlessLevel(this.endlessDepth, this.endlessSalt));
  }

  startRift() {
    this.mode = 'rift';
    this.riftSlot = getCurrentRiftSlot();
    this.beginLevel(generateRiftLevel(this.riftSlot));
  }

  beginLevel(level) {
    this.loadLevel(level, true);
    this.phase = 'playing';
    this.events.emit('phase', this.phase);
  }

  restart() {
    if (!this.level) return;
    this.loadLevel(this.level, true);
    this.phase = 'playing';
    this.events.emit('phase', this.phase);
  }

  /** Move on after a victory. */
  advance() {
    if (this.mode === 'campaign') {
      if (this.campaignIndex < this.campaignLevels.length - 1) this.startCampaign(this.campaignIndex + 1);
      else this.startEndless();
    } else if (this.mode === 'endless') {
      this.startEndless(this.endlessDepth + 1);
    } else {
      this.startEndless();
    }
  }

  goToMenu() {
    this.loadLevel(this.campaignLevels[BACKDROP_LEVEL], false);
    this.phase = 'menu';
    this.events.emit('phase', this.phase);
  }

  pause() {
    if (this.phase !== 'playing') return false;
    this.phase = 'paused';
    this.keys.left = this.keys.right = false;
    this.events.emit('phase', this.phase);
    return true;
  }

  resume() {
    if (this.phase !== 'paused') return false;
    this.phase = 'playing';
    this.events.emit('phase', this.phase);
    return true;
  }

  /* ----------------------------- level loading -------------------------- */

  loadLevel(level, intro) {
    this.level = level;
    this.graph = buildLevelGraph(level);
    this.tileById = new Map(level.tiles.map((t) => [t.id, t]));
    this.groupOffsets = new Map();
    this.groupAnims = [];
    this.activeSwitches = new Set();
    this.triggeredSwitches = new Set();
    this.activeOpticalIds = new Set();

    for (const t of level.tiles) {
      if (!this.groupOffsets.has(t.group)) this.groupOffsets.set(t.group, { x: 0, y: 0, z: 0 });
    }
    for (const sw of level.switches) {
      const [rx, ry, rz] = sw.restOffset;
      this.groupOffsets.set(sw.targetGroup, { x: rx, y: ry, z: rz });
    }

    this.currentTileId = level.startId;
    this.walking = false;
    this.walkQueue = [];
    this.walkStepIdx = 0;
    this.walkT = 0;
    this.steps = 0;
    this.seams = 0;
    this.levelTime = 0;
    this.started = false;
    this.hintsUsed = 0;
    this.levelWon = false;
    this.victoryGlow = 0;
    this.victoryTimer = 0;
    this.capeFlutter = 0;
    this.shakeTimer = 0;
    this.pendingTapId = null;
    this.hoverTileId = null;
    this.hintTileId = null;
    this.hintAngle = null;
    this.hintTimer = 0;
    this.rotationTravel = 0;
    this.keys.left = this.keys.right = false;
    this.effects.clearTransient();

    this.snapWalkerToTile(this.currentTileId);
    this.computeBounds();

    const start = normAngle(level.startAngle);
    this.targetAzimuth = start;
    if (intro && !this.reducedMotion) {
      this.azimuth = normAngle(start - INTRO_SWING_DEG);
      this.autoRotating = true;
    } else {
      this.azimuth = start;
      this.autoRotating = false;
    }

    this.evaluateOpticalSeams(true);
    this.events.emit('levelLoaded', level);
  }

  /** World-space bounding box centre and the largest projected extent over all view angles. */
  computeBounds() {
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (const t of this.level.tiles) {
      minX = Math.min(minX, t.x); maxX = Math.max(maxX, t.x);
      minY = Math.min(minY, t.y - 1); maxY = Math.max(maxY, t.y + 1);
      minZ = Math.min(minZ, t.z); maxZ = Math.max(maxZ, t.z);
    }
    this.center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };

    const p = { u: 0, v: 0, depth: 0 };
    let maxU = 3;
    let maxV = 3;
    for (let deg = 0; deg < 360; deg += 45) {
      const r = (deg * Math.PI) / 180;
      const c = Math.cos(r);
      const s = Math.sin(r);
      for (const t of this.level.tiles) {
        project(t.x - this.center.x, t.y - this.center.y, t.z - this.center.z, c, s, p);
        maxU = Math.max(maxU, Math.abs(p.u) + 1.65);
        maxV = Math.max(maxV, Math.abs(p.v) + 2.45);
      }
    }
    this.extent = { u: maxU, v: maxV };
  }

  /* --------------------------- tile coordinates ------------------------- */

  tileWorldPos(tile) {
    const off = this.groupOffsets.get(tile.group);
    return off
      ? { x: tile.x + off.x, y: tile.y + off.y, z: tile.z + off.z }
      : { x: tile.x, y: tile.y, z: tile.z };
  }

  walkCenter(tile) {
    const p = this.tileWorldPos(tile);
    return { x: p.x, y: p.y + (tile.type === 'stair' ? 0.5 : 0), z: p.z };
  }

  tileBoundaryPos(tile, dir) {
    const p = this.tileWorldPos(tile);
    const d = DIRS[dir];
    let y = p.y;
    if (tile.type === 'stair') {
      if (dir === tile.dir) y = p.y + 1;
      else if (dir === DIRS[tile.dir].opp) y = p.y;
      else y = p.y + 0.5;
    }
    return { x: p.x + d.dx * 0.5, y, z: p.z + d.dz * 0.5 };
  }

  snapWalkerToTile(tileId) {
    const tile = this.tileById.get(tileId);
    if (!tile) return;
    this.walkerPos = this.walkCenter(tile);
  }

  /* ------------------------------ optical seams ------------------------- */

  hasAllSwitches(reqs) {
    for (const id of reqs) {
      if (!this.activeSwitches.has(id)) return false;
    }
    return true;
  }

  evaluateOpticalSeams(silent) {
    let newlyLocked = false;
    const next = new Set();
    for (const oe of this.level.opticalEdges) {
      if (!this.hasAllSwitches(oe.requiresSwitches)) continue;
      if (Math.abs(angleDelta(this.azimuth, oe.lockAngle)) <= LOCK_TOLERANCE_DEG) {
        next.add(oe.id);
        if (!this.activeOpticalIds.has(oe.id)) newlyLocked = true;
      }
    }
    this.activeOpticalIds = next;
    if (newlyLocked && !silent) {
      this.audio.playSeamLock();
      this.events.emit('seamLocked');
    }
  }

  /** Seams that are unlocked by switches and could currently be aligned. */
  availableLockAngles() {
    const angles = new Set();
    for (const oe of this.level.opticalEdges) {
      if (this.hasAllSwitches(oe.requiresSwitches)) angles.add(oe.lockAngle);
    }
    return angles;
  }

  /* -------------------------------- camera ------------------------------ */

  beginDrag() {
    this.autoRotating = false;
    this.pendingTapId = null;
  }

  canRotate() {
    return this.phase === 'playing' && !this.walking && !this.levelWon;
  }

  rotateBy(deg) {
    if (!this.canRotate() || !Number.isFinite(deg)) return;
    this.azimuth = normAngle(this.azimuth + deg);
    this.targetAzimuth = this.azimuth;
    this.autoRotating = false;
    this.rotationTravel += Math.abs(deg);
    this.started = true;
    this.evaluateOpticalSeams(false);
  }

  /** Ease to the nearest seam angle (or canonical angle) within the snap window. */
  engageMagneticSnap() {
    if (!this.canRotate()) return;
    let best = null;
    let bestDist = SNAP_WINDOW_DEG;

    for (const oe of this.level.opticalEdges) {
      if (!this.hasAllSwitches(oe.requiresSwitches)) continue;
      const d = Math.abs(angleDelta(this.azimuth, oe.lockAngle));
      if (d <= bestDist) { bestDist = d; best = oe.lockAngle; }
    }
    if (best === null) {
      for (const ang of CANONICAL_ANGLES) {
        const d = Math.abs(angleDelta(this.azimuth, ang));
        if (d <= bestDist) { bestDist = d; best = ang; }
      }
    }
    if (best !== null) {
      this.targetAzimuth = best;
      this.autoRotating = true;
    }
  }

  /** Q / E: jump to the next canonical angle in either direction. */
  stepSnap90(dir) {
    if (!this.canRotate()) return;
    this.audio.unlock();
    const base = this.autoRotating ? this.targetAzimuth : this.azimuth;
    let next;
    if (dir > 0) {
      next = CANONICAL_ANGLES.find((a) => angleDelta(base, a) > 2.5) ?? CANONICAL_ANGLES[0];
    } else {
      const reversed = CANONICAL_ANGLES.slice().reverse();
      next = reversed.find((a) => angleDelta(base, a) < -2.5) ?? reversed[0];
    }
    this.targetAzimuth = normAngle(next);
    this.autoRotating = true;
    this.started = true;
    this.rotationTravel += 90;
  }

  setKey(name, down) {
    this.keys[name] = down;
    if (down) this.autoRotating = false;
  }

  /* ------------------------------ pathfinding --------------------------- */

  /** BFS over the level graph. Optical edges are only used if their id is in `allowedOptical`. */
  findPath(startId, goalId, allowedOptical = this.activeOpticalIds) {
    if (startId === goalId) return [];
    const cameFrom = new Map([[startId, null]]);
    const queue = [startId];
    let found = false;

    for (let head = 0; head < queue.length && !found; head++) {
      const cur = queue[head];
      for (const edge of this.graph.adj.get(cur)) {
        if (cameFrom.has(edge.to)) continue;
        if (!this.hasAllSwitches(edge.reqs)) continue;
        if (edge.optical && !allowedOptical.has(edge.optical.id)) continue;
        cameFrom.set(edge.to, { prevId: cur, edge });
        if (edge.to === goalId) { found = true; break; }
        queue.push(edge.to);
      }
    }
    if (!found) return null;

    const path = [];
    for (let id = goalId; id !== startId;) {
      const { prevId, edge } = cameFrom.get(id);
      path.push({
        fromId: prevId,
        toId: id,
        dir: edge.dir,
        oppDir: edge.oppDir,
        isOptical: !!edge.optical,
        lockAngle: edge.optical ? edge.optical.lockAngle : null
      });
      id = prevId;
    }
    return path.reverse();
  }

  /* -------------------------------- walking ----------------------------- */

  tapTile(tileId) {
    if (this.phase !== 'playing' || this.walking || this.levelWon || this.groupAnims.length > 0) return;
    const tile = this.tileById.get(tileId);
    if (!tile) return;
    this.started = true;
    this.pendingTapId = null;

    if (tileId === this.currentTileId) {
      this.effects.addRipple(...this.rippleOrigin(tile), true);
      return;
    }

    const path = this.findPath(this.currentTileId, tileId);
    if (path && path.length > 0) {
      this.effects.addRipple(...this.rippleOrigin(tile), true);
      this.startWalk(path);
      return;
    }

    if (this.settings.autoAlign && this.tryAutoAlign(tile)) return;

    this.effects.addRipple(...this.rippleOrigin(tile), false);
    this.audio.playUnreachable();
    if (this.elapsed - this.lastUnreachableToast > 12) {
      this.lastUnreachableToast = this.elapsed;
      this.events.emit('toast', { html: 'No path from here at this angle. <b>Rotate the view</b> until a seam locks.', ms: 3200 });
    }
  }

  rippleOrigin(tile) {
    const wc = this.walkCenter(tile);
    return [wc.x, wc.y, wc.z];
  }

  /** Assist mode: find a seam angle that makes the tapped tile reachable and turn to it. */
  tryAutoAlign(tile) {
    let best = null;
    for (const angle of this.availableLockAngles()) {
      const allowed = new Set(
        this.level.opticalEdges.filter((oe) => oe.lockAngle === angle).map((oe) => oe.id)
      );
      const path = this.findPath(this.currentTileId, tile.id, allowed);
      if (path && path.length > 0 && (!best || path.length < best.length)) best = { angle, length: path.length };
    }
    if (!best) return false;
    this.targetAzimuth = best.angle;
    this.autoRotating = true;
    this.pendingTapId = tile.id;
    this.effects.addRipple(...this.rippleOrigin(tile), true);
    return true;
  }

  startWalk(path) {
    if (!path || path.length === 0) return;

    // Land exactly on the seam angle so the join is pixel-perfect.
    const firstOptical = path.find((s) => s.isOptical);
    if (firstOptical) {
      this.azimuth = firstOptical.lockAngle;
      this.targetAzimuth = firstOptical.lockAngle;
      this.autoRotating = false;
      this.evaluateOpticalSeams(true);
    }

    this.walkQueue = path.map((s) => {
      const from = this.tileById.get(s.fromId);
      const to = this.tileById.get(s.toId);
      return {
        ...s,
        fromTile: from,
        toTile: to,
        startPos: this.walkCenter(from),
        exitPos: this.tileBoundaryPos(from, s.dir),
        entryPos: this.tileBoundaryPos(to, s.oppDir),
        endPos: this.walkCenter(to)
      };
    });
    this.walking = true;
    this.walkStepIdx = 0;
    this.walkT = 0;
    this.lastHalfStep = -1;
  }

  updateWalker(dt) {
    if (!this.walking) return;
    const step = this.walkQueue[this.walkStepIdx];
    const speed = step.fromTile.type === 'stair' || step.toTile.type === 'stair' ? 2.55 : 2.95;
    this.walkT += dt * speed;
    const t = Math.min(1, this.walkT);

    const dv = DIRS[step.dir];
    this.walkerFacing = Math.atan2(dv.dx, dv.dz);

    if (t < 0.5) {
      this.lerpWalker(step.startPos, step.exitPos, t * 2);
      if (this.lastHalfStep !== 0) {
        this.lastHalfStep = 0;
        this.audio.playFootstep(step.fromTile.type === 'stair', false);
      }
    } else {
      // Second half starts on the far side of the seam: an exact world-space jump.
      this.lerpWalker(step.entryPos, step.endPos, (t - 0.5) * 2);
      if (this.lastHalfStep !== 1) {
        this.lastHalfStep = 1;
        this.audio.playFootstep(step.toTile.type === 'stair', step.isOptical);
        if (step.isOptical) {
          this.seams++;
          this.capeFlutter = 1;
          this.effects.burst(step.entryPos, 16, 0.36, this.reducedMotion);
          this.events.emit('seamCrossed');
        }
      }
    }

    if (this.walkT < 1) return;

    this.currentTileId = step.toId;
    this.steps++;
    this.walkStepIdx++;
    this.walkT = 0;
    this.lastHalfStep = -1;

    const landed = this.tileById.get(this.currentTileId);
    if (landed.switchId && !this.triggeredSwitches.has(landed.switchId)) {
      this.triggerSwitch(landed.switchId);
    }

    if (this.walkStepIdx >= this.walkQueue.length) {
      this.walking = false;
      this.walkQueue = [];
      this.snapWalkerToTile(this.currentTileId);
      if (landed.type === 'goal' && !this.levelWon) this.triggerVictory(landed);
    }
  }

  lerpWalker(a, b, u) {
    this.walkerPos = {
      x: a.x + (b.x - a.x) * u,
      y: a.y + (b.y - a.y) * u,
      z: a.z + (b.z - a.z) * u
    };
  }

  /* -------------------------------- switches ---------------------------- */

  triggerSwitch(switchId) {
    const sw = this.level.switches.find((s) => s.id === switchId);
    if (!sw) return;
    this.triggeredSwitches.add(switchId);

    const from = this.groupOffsets.get(sw.targetGroup) || { x: 0, y: 0, z: 0 };
    const [ax, ay, az] = sw.activeOffset;
    this.groupAnims.push({
      switchId,
      group: sw.targetGroup,
      from: { ...from },
      to: { x: ax, y: ay, z: az },
      elapsed: 0,
      duration: this.reducedMotion ? 0.5 : SWITCH_ANIM_SECONDS
    });

    if (!this.reducedMotion) {
      this.shakeTimer = SWITCH_ANIM_SECONDS;
      this.shakePower = 3.8;
    }
    this.audio.playQuantumSwitch(SWITCH_ANIM_SECONDS);
    this.events.emit('switchTriggered');
    this.events.emit('toast', { html: 'Quantum pad engaged: <b>a section of the tower is sliding into place</b>.', ms: 3200 });
  }

  updateGroupAnimations(dt) {
    for (let i = this.groupAnims.length - 1; i >= 0; i--) {
      const a = this.groupAnims[i];
      a.elapsed += dt;
      const raw = Math.min(1, a.elapsed / a.duration);
      const ease = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      this.groupOffsets.set(a.group, {
        x: a.from.x + (a.to.x - a.from.x) * ease,
        y: a.from.y + (a.to.y - a.from.y) * ease,
        z: a.from.z + (a.to.z - a.from.z) * ease
      });
      if (raw >= 1) {
        this.groupOffsets.set(a.group, { ...a.to });
        this.activeSwitches.add(a.switchId);
        this.groupAnims.splice(i, 1);
        this.evaluateOpticalSeams(false);
      }
    }
  }

  /* -------------------------------- victory ----------------------------- */

  computeStars() {
    const par = this.level.par || 0;
    if (!par) return 3;
    let stars = this.steps <= par ? 3 : this.steps <= Math.ceil(par * 1.5) + 2 ? 2 : 1;
    if (this.hintsUsed > 0) stars = Math.min(stars, 2);
    return stars;
  }

  triggerVictory(goalTile) {
    this.levelWon = true;
    this.victoryGlow = 0.01;
    this.victoryTimer = VICTORY_DELAY_SECONDS;
    this.audio.playVictoryChord();
    this.events.emit('victory');

    const stars = this.computeStars();
    const time = Math.round(this.levelTime * 10) / 10;
    const result = {
      mode: this.mode,
      badge: this.level.badge,
      title: this.level.title,
      quote: this.level.quote,
      steps: this.steps,
      par: this.level.par || 0,
      time,
      seams: this.seams,
      hintsUsed: this.hintsUsed,
      stars,
      newBestSteps: false,
      newBestTime: false,
      newBestStars: false,
      best: null
    };

    if (this.mode === 'campaign') {
      const key = String(this.campaignIndex);
      const prev = this.save.campaign[key];
      const entry = prev || { stars: 0, bestSteps: null, bestTime: null };
      result.newBestStars = stars > entry.stars && !!prev;
      result.newBestSteps = !!prev && (!entry.bestSteps || this.steps < entry.bestSteps);
      result.newBestTime = !!prev && (!entry.bestTime || time < entry.bestTime);
      entry.stars = Math.max(entry.stars, stars);
      entry.bestSteps = entry.bestSteps ? Math.min(entry.bestSteps, this.steps) : this.steps;
      entry.bestTime = entry.bestTime ? Math.min(entry.bestTime, time) : time;
      this.save.campaign[key] = entry;
      result.best = { ...entry };
      result.cleared = Object.keys(this.save.campaign).length;
      result.total = this.campaignLevels.length;
      result.isLast = this.campaignIndex === this.campaignLevels.length - 1;
    } else if (this.mode === 'endless') {
      this.save.endless.best = Math.max(this.save.endless.best, this.endlessDepth);
      this.save.endless.depth = this.endlessDepth + 1;
      result.best = { depth: this.save.endless.best };
      result.depth = this.endlessDepth;
    } else {
      if (!this.save.rift.slots.includes(this.riftSlot)) {
        this.save.rift.slots.push(this.riftSlot);
        this.save.rift.slots = this.save.rift.slots.slice(-200);
        this.save.rift.sealed++;
      }
      result.best = { sealed: this.save.rift.sealed };
    }
    if (this.mode === 'campaign' && this.campaignIndex === 0) this.save.tutorialDone = true;
    this.persist();
    this.pendingResult = result;

    this.effects.burst(this.walkCenter(goalTile), 70, 0.8, this.reducedMotion);
  }

  /* --------------------------------- hints ------------------------------ */

  showHint() {
    if (this.phase !== 'playing' || this.levelWon) return;
    this.audio.unlock();
    const plan = solveLevel(this.level, this.currentTileId, this.triggeredSwitches);
    if (!plan.solvable || plan.steps.length === 0) return;
    this.hintsUsed++;

    const firstOptical = plan.steps.find((s) => s.angle !== null);
    const firstSwitch = plan.steps.find((s) => s.triggeredSwitch !== null);
    const opticalIdx = firstOptical ? plan.steps.indexOf(firstOptical) : Infinity;
    const switchIdx = firstSwitch ? plan.steps.indexOf(firstSwitch) : Infinity;
    const toast = (html, ms) => this.events.emit('toast', { html, ms });

    this.hintAngle = null;
    if (switchIdx < opticalIdx) {
      this.hintTileId = firstSwitch.toId;
      this.hintTimer = 6;
      toast('Step onto the pulsing <b>quantum pad</b> to bring the linked section into place.', 4800);
    } else if (firstOptical) {
      this.hintTileId = firstOptical.toId;
      this.hintAngle = firstOptical.angle;
      const locked = Math.abs(angleDelta(this.azimuth, firstOptical.angle)) <= LOCK_TOLERANCE_DEG;
      this.hintTimer = locked ? 5.5 : 6.5;
      toast(
        locked
          ? `Seam locked at <b>${firstOptical.angle}°</b>. Tap the pulsing deck to cross.`
          : `Rotate the view to <b>${firstOptical.angle}°</b> to lock the seam.`,
        locked ? 4600 : 5000
      );
    } else {
      this.hintTileId = this.level.goalId;
      this.hintTimer = 5.5;
      toast('The way is clear. Tap the <b>glowing core</b> to finish.', 4400);
    }
  }

  /* --------------------------------- update ----------------------------- */

  update(rawDt) {
    if (this.phase === 'paused') return;
    const dt = Math.min(MAX_FRAME_DT, Math.max(0, rawDt));
    this.elapsed += dt;
    this.effects.update(dt, this.elapsed, this.reducedMotion);

    if (this.phase === 'menu') {
      if (!this.reducedMotion) this.azimuth = normAngle(this.azimuth + 5 * dt);
      this.updateGroupAnimations(dt);
      return;
    }

    if (this.phase === 'playing' && !this.levelWon) {
      if (this.started) this.levelTime += dt;
      if (!this.walking) {
        const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
        if (dir !== 0) this.rotateBy(dir * KEY_ROTATE_DEG_PER_SEC * dt);
      }
    }

    if (this.autoRotating && !this.walking) {
      const diff = angleDelta(this.azimuth, this.targetAzimuth);
      if (Math.abs(diff) < 0.08) {
        this.azimuth = normAngle(this.targetAzimuth);
        this.autoRotating = false;
        if (this.pendingTapId) {
          const id = this.pendingTapId;
          this.pendingTapId = null;
          this.evaluateOpticalSeams(false);
          this.tapTile(id);
        }
      } else {
        this.azimuth = normAngle(this.azimuth + diff * Math.min(1, dt * (this.reducedMotion ? 30 : 12)));
      }
      this.evaluateOpticalSeams(false);
    }

    this.updateWalker(dt);
    this.updateGroupAnimations(dt);

    if (this.capeFlutter > 0) this.capeFlutter = Math.max(0, this.capeFlutter - dt * 1.9);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.hintTimer > 0) this.hintTimer = Math.max(0, this.hintTimer - dt);

    if (this.levelWon) {
      this.victoryGlow = Math.min(1, this.victoryGlow + dt * 0.85);
      if (this.victoryTimer > 0) {
        this.victoryTimer -= dt;
        if (this.victoryTimer <= 0) {
          this.phase = 'complete';
          this.events.emit('phase', this.phase);
          this.events.emit('complete', this.pendingResult);
        }
      }
    }
  }
}
