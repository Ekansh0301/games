/**
 * Game controller: phases, level lifecycle, player actions (walk / rotate /
 * flip gravity), undo, hints, dead-end detection, scoring and the per-frame
 * animation update. The DOM is never touched here; the UI listens to `events`.
 */
import { CAMPAIGN_LEVELS } from './levels.js';
import {
  createLevelState, cloneState, applyStep, applyRotate, applyGravity,
  getWalkableNeighbors, findClickPath
} from './puzzle.js';
import { analyzePuzzleBFS } from './solver.js';
import { generateEndlessLevel, getEndlessRank } from './endless.js';
import { ensureLevelVerified } from './validation.js';
import { progress, saveProgress, settings } from './storage.js';
import { sound } from './audio.js';
import { events } from './events.js';
import { tutorial } from './tutorial.js';
import { anim, isBusy, resetAnimation, spawnBurst, spawnShockwave } from './animation.js';
import { getCamera, worldToScreen } from './camera.js';

const MAX_HISTORY = 300;
const ANOMALY_SECONDS = 60;
const SHOWCASE_LEVEL_INDEX = 9;

/** phase: 'title' | 'playing' | 'paused' | 'won' */
export const game = {
  phase: 'title',
  mode: 'campaign', // 'campaign' | 'endless'
  levelIndex: 0,
  level: CAMPAIGN_LEVELS[SHOWCASE_LEVEL_INDEX],
  state: null,
  elapsed: 0,
  anomalyCountdown: ANOMALY_SECONDS,
  penalty: 0,
  hintsUsed: 0,
  undoCount: 0,
  history: [],
  stateVersion: 0,
  deadEnd: false,
  remainingMoves: null,
  endlessSalt: 0
};

let victoryTimer = null;
let deadEndTimer = null;
let neighborCache = { version: -1, phase: '', set: new Set() };
const neighborScratch = [];

export const totalMoves = () => (game.state ? game.state.moves + game.penalty : 0);
export const isPlaying = () => game.phase === 'playing';

function touchState() {
  game.stateVersion++;
  game.remainingMoves = null;
  if (game.deadEnd) {
    game.deadEnd = false;
    events.emit('dead-end', false);
  }
}

// ---------------------------------------------------------------------------
// Level lifecycle
// ---------------------------------------------------------------------------

/** Title-screen backdrop: a rotating grandmaster chamber. */
export function initShowcase() {
  game.level = CAMPAIGN_LEVELS[SHOWCASE_LEVEL_INDEX];
  ensureLevelVerified(game.level);
  game.state = createLevelState(game.level);
  resetAnimation(game.state.blocks[game.state.playerBlockIdx]);
  game.phase = 'title';
  touchState();
}

function startLevel(level) {
  ensureLevelVerified(level);
  clearTimeout(victoryTimer);
  clearTimeout(deadEndTimer);
  game.level = level;
  game.state = createLevelState(level);
  game.history.length = 0;
  game.penalty = 0;
  game.hintsUsed = 0;
  game.undoCount = 0;
  game.elapsed = 0;
  game.anomalyCountdown = ANOMALY_SECONDS;
  game.phase = 'playing';
  resetAnimation(game.state.blocks[game.state.playerBlockIdx]);
  touchState();
  events.emit('level-start', level);
  tutorial.onLevelStart(level, game.mode);
  scheduleDeadEndCheck();
  if (level.hint && !tutorial.isActive()) {
    events.emit('toast', { text: level.hint, duration: 5200 });
  }
}

export function startCampaign(index) {
  game.mode = 'campaign';
  game.levelIndex = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, index));
  progress.lastLevel = game.levelIndex + 1;
  saveProgress();
  startLevel(CAMPAIGN_LEVELS[game.levelIndex]);
}

export function startEndless(freshAnomaly = false) {
  game.mode = 'endless';
  if (freshAnomaly) {
    game.endlessSalt += 1;
    if (progress.endlessStreak > 0) {
      progress.endlessStreak = 0;
      saveProgress();
      events.emit('toast', { text: 'Anomaly shifted. Streak reset.', duration: 2400 });
    }
  } else {
    game.endlessSalt = 0;
  }
  startLevel(generateEndlessLevel(progress.endlessFloor, game.endlessSalt));
}

export function restartLevel() {
  if (game.phase === 'title') return;
  startLevel(game.level);
}

/** The campaign level the "Continue" button should open. */
export function continueIndex() {
  return Math.min(progress.unlockedLevel, CAMPAIGN_LEVELS.length) - 1;
}

export function nextAfterVictory() {
  if (game.mode === 'endless') startEndless(false);
  else if (game.levelIndex + 1 < CAMPAIGN_LEVELS.length) startCampaign(game.levelIndex + 1);
  else startEndless(false);
}

// ---------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------

export function pauseGame() {
  if (game.phase !== 'playing') return;
  game.phase = 'paused';
  anim.drag.active = false;
  anim.dragAngleOffset = 0;
  events.emit('phase', game.phase);
}

export function resumeGame() {
  if (game.phase !== 'paused') return;
  game.phase = 'playing';
  events.emit('phase', game.phase);
}

export function goToTitle() {
  clearTimeout(victoryTimer);
  clearTimeout(deadEndTimer);
  tutorial.reset();
  initShowcase();
  events.emit('phase', game.phase);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function pushHistory() {
  game.history.push(cloneState(game.state));
  if (game.history.length > MAX_HISTORY) game.history.shift();
}

function screenPointOf(block) {
  const cam = getCamera(game.level, game.state.blocks);
  return worldToScreen(block.x, block.y, block.z, cam, anim.visualAngle);
}

function executeStep(targetIdx) {
  if (game.phase !== 'playing') return false;
  const { state } = game;
  const fromBlock = state.blocks[state.playerBlockIdx];
  const from = { x: fromBlock.x, y: fromBlock.y, z: fromBlock.z };
  const cam = getCamera(game.level, state.blocks);
  const pFrom = worldToScreen(from.x, from.y, from.z, cam, anim.visualAngle);

  const res = applyStep(state, targetIdx);
  if (!res.ok) {
    anim.walkQueue.length = 0;
    return false;
  }
  touchState();

  const toBlock = state.blocks[targetIdx];
  anim.hintAction = null;
  anim.hoverPath = null;
  anim.hoverBlockIdx = null;
  sound.playStep(state.moves);
  spawnBurst(pFrom.sx, pFrom.sy, '#00f59b', 6, 0.55);

  anim.walkFrom = from;
  anim.walkTo = { x: toBlock.x, y: toBlock.y, z: toBlock.z };
  anim.walkProgress = 0;
  tutorial.onAction('move');

  if (res.shatteredBlock) {
    sound.playShatter();
    spawnBurst(pFrom.sx, pFrom.sy, '#d094ff', 14, 0.9);
    tutorial.onAction('shatter');
  }

  if (res.triggeredSwitch) {
    sound.playSwitch();
    anim.walkQueue.length = 0; // stop auto-walk so the player sees the shifted geometry
    const pt = worldToScreen(toBlock.x, toBlock.y, toBlock.z, cam, anim.visualAngle);
    const colors = { gold: '#ffe57f', cyan: '#66f3ff', violet: '#e0b3ff' };
    const glow = colors[res.triggeredSwitch] || colors.gold;
    spawnBurst(pt.sx, pt.sy, glow, 22, 1.1);
    spawnShockwave(pt.sx, pt.sy, glow, 110);
    events.emit('toast', { text: `${res.triggeredSwitch.toUpperCase()} interlock toggled`, duration: 2200 });
    tutorial.onAction('switch');
  }

  if (res.warpedTo) {
    anim.walkQueue.length = 0;
    anim.pendingWarp = { x: res.warpedTo.x, y: res.warpedTo.y, z: res.warpedTo.z, portalId: res.warpedTo.portalId };
    tutorial.onAction('warp');
  }

  events.emit('hud');
  if (res.reachedExit) {
    anim.walkQueue.length = 0;
    handleVictory();
  } else {
    scheduleDeadEndCheck();
  }
  return true;
}

/** Walk a (pre-validated) path of block indices as one undoable action. */
export function walkPath(path) {
  if (game.phase !== 'playing' || !path || path.length === 0) return false;
  if (isBusy()) return false;
  pushHistory();
  anim.walkQueue = path.slice();
  anim.hoverPath = null;
  anim.hoverBlockIdx = null;
  return true;
}

export function walkToBlock(blockIdx) {
  if (game.phase !== 'playing' || isBusy()) return false;
  if (blockIdx === game.state.playerBlockIdx) return false;
  const path = findClickPath(game.state, blockIdx);
  return walkPath(path);
}

export function previewPathTo(blockIdx) {
  if (game.phase !== 'playing' || anim.walkTo) {
    anim.hoverBlockIdx = null;
    anim.hoverPath = null;
    return false;
  }
  if (blockIdx === anim.hoverBlockIdx) return Boolean(anim.hoverPath && anim.hoverPath.length);
  anim.hoverBlockIdx = blockIdx;
  anim.hoverPath = blockIdx !== null && blockIdx !== game.state.playerBlockIdx
    ? findClickPath(game.state, blockIdx)
    : null;
  return Boolean(anim.hoverPath && anim.hoverPath.length);
}

export function clearPreview() {
  anim.hoverBlockIdx = null;
  anim.hoverPath = null;
}

export function rotateWorld(dir) {
  if (game.phase !== 'playing') return;
  if (isBusy()) {
    anim.pendingAction = { type: 'rotate', dir };
    return;
  }
  sound.unlock();
  pushHistory();
  applyRotate(game.state, dir);
  touchState();
  anim.targetAngle += dir * (Math.PI / 2);
  anim.dragAngleOffset = 0;
  anim.castTimer = 1.0;
  anim.hintAction = null;
  clearPreview();
  sound.playRotate(dir);
  const pt = screenPointOf(game.state.blocks[game.state.playerBlockIdx]);
  spawnShockwave(pt.sx, pt.sy, '#00f59b', 135);
  tutorial.onAction('rotate');
  events.emit('hud');
  scheduleDeadEndCheck();
}

export function flipGravity() {
  if (game.phase !== 'playing') return;
  if (isBusy()) {
    anim.pendingAction = { type: 'gravity' };
    return;
  }
  sound.unlock();
  if (!game.level.allowGravity) {
    sound.playDeny();
    events.emit('toast', { text: 'Gravity is locked in this chamber.', duration: 2200 });
    return;
  }
  const snapshot = cloneState(game.state);
  if (applyGravity(game.state)) {
    game.history.push(snapshot);
    touchState();
    anim.castTimer = 0.85;
    anim.hintAction = null;
    clearPreview();
    sound.playGravity(game.state.gravity === 'up');
    const pt = screenPointOf(game.state.blocks[game.state.playerBlockIdx]);
    spawnBurst(pt.sx, pt.sy, '#d094ff', 22, 1.0);
    spawnShockwave(pt.sx, pt.sy, '#d094ff', 120);
    events.emit('toast', {
      text: game.state.gravity === 'up' ? 'Gravity inverted. Walking the celestial plane.' : 'Gravity restored.',
      duration: 2000
    });
    tutorial.onAction('gravity');
    events.emit('hud');
    scheduleDeadEndCheck();
  } else {
    sound.playDeny();
    events.emit('toast', { text: 'Stand on a green diamond (dual-rune) tile to flip gravity.', duration: 2600 });
  }
}

/** Screen-aligned stepping for WASD / arrow keys. */
export function stepInDirection(dir) {
  if (game.phase !== 'playing' || isBusy()) return;
  sound.unlock();
  const { state } = game;
  const neighbors = getWalkableNeighbors(state, state.playerBlockIdx, neighborScratch);
  if (neighbors.length === 0) return;

  const cam = getCamera(game.level, state.blocks);
  const cb = state.blocks[state.playerBlockIdx];
  const p0 = worldToScreen(cb.x, cb.y, cb.z, cam, anim.targetAngle);
  const vectors = {
    up: { x: -0.866, y: -0.5 },
    right: { x: 0.866, y: -0.5 },
    down: { x: 0.866, y: 0.5 },
    left: { x: -0.866, y: 0.5 }
  };
  const tv = vectors[dir];
  let best = null;
  let bestDot = 0.2;
  for (let i = 0; i < neighbors.length; i++) {
    const n = neighbors[i];
    const p1 = worldToScreen(n.x, n.y, n.z, cam, anim.targetAngle);
    const vx = p1.sx - p0.sx;
    const vy = p1.sy - p0.sy;
    const len = Math.hypot(vx, vy) || 1;
    const dot = (vx / len) * tv.x + (vy / len) * tv.y;
    if (dot > bestDot) {
      bestDot = dot;
      best = n;
    }
  }
  if (best) {
    pushHistory();
    executeStep(best.idx);
  } else {
    sound.playDeny();
  }
}

export function undo() {
  if (game.phase !== 'playing') return;
  sound.unlock();
  if (game.history.length === 0) {
    sound.playDeny();
    events.emit('toast', { text: 'Nothing to undo.', duration: 1600 });
    return;
  }
  game.state = game.history.pop();
  game.penalty += 1;
  game.undoCount += 1;
  touchState();

  // Re-align the camera to the restored rotation along the shortest turn.
  const rotAngle = game.state.rotIndex * (Math.PI / 2);
  const turns = Math.round((anim.targetAngle - rotAngle) / (Math.PI * 2));
  anim.targetAngle = rotAngle + turns * Math.PI * 2;
  anim.dragAngleOffset = 0;
  anim.walkQueue.length = 0;
  anim.walkTo = null;
  anim.walkFrom = null;
  anim.walkProgress = 0;
  anim.pendingWarp = null;
  anim.pendingAction = null;
  anim.hintAction = null;
  clearPreview();
  const cb = game.state.blocks[game.state.playerBlockIdx];
  anim.playerX = cb.x;
  anim.playerY = cb.y;
  anim.playerZ = cb.z;

  sound.playUndo();
  const pt = screenPointOf(cb);
  spawnShockwave(pt.sx, pt.sy, '#93a1c6', 90);
  tutorial.onAction('undo');
  events.emit('hud');
  events.emit('toast', { text: 'Undone (+1 move penalty).', duration: 1600 });
  scheduleDeadEndCheck();
}

// ---------------------------------------------------------------------------
// Hints and dead-end detection
// ---------------------------------------------------------------------------

function analyzeCurrent(maxNodes) {
  return analyzePuzzleBFS(game.state, game.level.allowGravity, maxNodes);
}

export function requestHint() {
  if (game.phase !== 'playing') return;
  sound.unlock();
  const res = analyzeCurrent(16000);
  if (!res.solvable) {
    sound.playDeny();
    events.emit('toast', {
      text: res.truncated
        ? 'No hint found within the search budget. Try Undo (Z).'
        : 'No route to the exit from here. Undo (Z) or Restart (R).',
      duration: 3600
    });
    return;
  }
  game.hintsUsed += 1;
  game.remainingMoves = res.minMoves;
  anim.hintAction = res.firstAction;
  anim.hintTimer = 7;
  sound.playSwitch();
  tutorial.onAction('hint');
  const action = res.firstAction;
  let text;
  if (action.type === 'move') text = 'Hint: step onto the golden tile.';
  else if (action.type === 'rotate') text = action.dir > 0
    ? 'Hint: rotate the world clockwise (drag right, scroll down, or press E).'
    : 'Hint: rotate the world counter-clockwise (drag left, scroll up, or press Q).';
  else text = 'Hint: flip gravity (drag up or down, or press G).';
  events.emit('toast', { text: `${text} ${res.minMoves} move${res.minMoves === 1 ? '' : 's'} to go.`, duration: 4200 });
  events.emit('hud');
}

function scheduleDeadEndCheck() {
  clearTimeout(deadEndTimer);
  deadEndTimer = setTimeout(function check() {
    if (game.phase !== 'playing') return;
    if (isBusy()) {
      deadEndTimer = setTimeout(check, 200);
      return;
    }
    const version = game.stateVersion;
    const res = analyzeCurrent(12000);
    if (version !== game.stateVersion) return;
    if (res.solvable) {
      game.remainingMoves = res.minMoves;
    } else if (!res.truncated) {
      game.deadEnd = true;
      sound.playDeny();
      events.emit('dead-end', true);
      events.emit('toast', { text: 'No route to the exit from here. Undo (Z) or Restart (R).', duration: 5000 });
    }
  }, 260);
}

// ---------------------------------------------------------------------------
// Victory and scoring
// ---------------------------------------------------------------------------

function starsFor(moves, par) {
  if (moves <= par) return 3;
  if (moves <= par + 4) return 2;
  return 1;
}

function handleVictory() {
  game.phase = 'won';
  clearTimeout(deadEndTimer);
  anim.pendingAction = null;
  sound.playWin();
  tutorial.onAction('win');

  const { level, state } = game;
  const moves = totalMoves();
  const stars = starsFor(moves, level.par);
  const time = Math.floor(game.elapsed);

  const pt = screenPointOf(state.blocks[state.playerBlockIdx]);
  spawnBurst(pt.sx, pt.sy, '#ffd84d', 36, 1.35);
  spawnBurst(pt.sx, pt.sy, '#00f59b', 26, 1.15);
  spawnShockwave(pt.sx, pt.sy, '#ffd84d', 160);

  const result = {
    mode: game.mode,
    level,
    moves,
    par: level.par,
    stars,
    time,
    hintsUsed: game.hintsUsed,
    undoCount: game.undoCount,
    isNewBest: false,
    bestMoves: null,
    bestTime: null,
    nextLabel: ''
  };

  if (game.mode === 'endless') {
    // Replaying a floor you already cleared never advances progress twice.
    if (level.endlessFloor === progress.endlessFloor) {
      progress.endlessStreak += 1;
      progress.endlessBestStreak = Math.max(progress.endlessBestStreak, progress.endlessStreak);
      progress.endlessFloor += 1;
      progress.endlessBest = Math.max(progress.endlessBest, progress.endlessFloor);
    }
    result.streak = progress.endlessStreak;
    result.rank = getEndlessRank(level.endlessFloor);
    result.nextLabel = `Descend to Floor ${progress.endlessFloor}`;
  } else {
    const id = level.id;
    const prevStars = progress.stars[id] || 0;
    if (stars > prevStars) progress.stars[id] = stars;
    const prevMoves = progress.bestMoves[id];
    result.bestMoves = prevMoves || null;
    if (!prevMoves || moves < prevMoves) {
      progress.bestMoves[id] = moves;
      result.isNewBest = Boolean(prevMoves);
    }
    const prevTime = progress.bestTimes[id];
    result.bestTime = prevTime || null;
    if (!prevTime || time < prevTime) progress.bestTimes[id] = Math.max(1, time);
    if (id + 1 > progress.unlockedLevel && id < CAMPAIGN_LEVELS.length) progress.unlockedLevel = id + 1;
    result.firstClear = prevStars === 0;
    result.nextLabel = game.levelIndex + 1 < CAMPAIGN_LEVELS.length ? 'Next Chamber' : 'Enter Endless Sanctum';
  }
  saveProgress();

  events.emit('hud');
  clearTimeout(victoryTimer);
  victoryTimer = setTimeout(() => {
    if (game.phase === 'won') events.emit('victory', result);
  }, 620);
}

// ---------------------------------------------------------------------------
// Per-frame update
// ---------------------------------------------------------------------------

function completeWalk() {
  anim.walkTo = null;
  anim.walkProgress = 0;
  const warp = anim.pendingWarp;
  if (!warp) return;
  anim.pendingWarp = null;
  sound.playPortal();
  anim.portalFlash = 1;
  anim.playerX = warp.x;
  anim.playerY = warp.y;
  anim.playerZ = warp.z;
  const cam = getCamera(game.level, game.state.blocks);
  const pt = worldToScreen(warp.x, warp.y, warp.z, cam, anim.visualAngle);
  const color = warp.portalId === 'A' ? '#00e5ff' : '#ff2e93';
  spawnBurst(pt.sx, pt.sy, color, 28, 1.25);
  spawnShockwave(pt.sx, pt.sy, color, 120);
}

export function updateGame(dt) {
  const reduced = settings.reducedMotion;
  anim.time += dt;

  if (game.phase === 'title') {
    anim.targetAngle += reduced ? 0 : dt * 0.26;
  }

  // Camera rotation easing
  const desired = anim.targetAngle + (reduced ? 0 : anim.dragAngleOffset);
  let diff = desired - anim.visualAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const prevAngle = anim.visualAngle;
  anim.visualAngle += reduced ? diff : diff * Math.min(1, dt * 11.5);
  anim.angularVel = reduced ? 0 : (anim.visualAngle - prevAngle) / Math.max(0.001, dt);

  if (anim.castTimer > 0) anim.castTimer = Math.max(0, anim.castTimer - dt * 2.4);
  if (anim.portalFlash > 0) anim.portalFlash = Math.max(0, anim.portalFlash - dt * 2.6);
  if (anim.hintTimer > 0) anim.hintTimer = Math.max(0, anim.hintTimer - dt);
  anim.victoryFlourish = game.phase === 'won' ? Math.min(1, anim.victoryFlourish + dt * 2.2) : 0;

  const { state } = game;
  if (!state) return;

  const targetGravity = state.gravity === 'up' ? 1 : 0;
  anim.gravityAnim += reduced
    ? targetGravity - anim.gravityAnim
    : (targetGravity - anim.gravityAnim) * Math.min(1, dt * 9.5);

  // The Architect's movement interpolation
  if (anim.walkTo) {
    anim.walkProgress += dt * (reduced ? 11 : 7.2);
    anim.stridePhase += dt * 3.6;
    if (anim.walkProgress >= 1) {
      anim.playerX = anim.walkTo.x;
      anim.playerY = anim.walkTo.y;
      anim.playerZ = anim.walkTo.z;
      completeWalk();
    } else {
      const t = 1 - Math.pow(1 - anim.walkProgress, 3);
      const from = anim.walkFrom;
      const to = anim.walkTo;
      anim.playerX = from.x + (to.x - from.x) * t;
      anim.playerY = from.y + (to.y - from.y) * t;
      anim.playerZ = from.z + (to.z - from.z) * t + (reduced ? 0 : Math.sin(t * Math.PI) * 0.24);
    }
  } else if (anim.walkQueue.length > 0 && game.phase === 'playing') {
    executeStep(anim.walkQueue.shift());
  } else {
    const cb = state.blocks[state.playerBlockIdx];
    if (cb) {
      const k = Math.min(1, dt * 14);
      anim.playerX += (cb.x - anim.playerX) * k;
      anim.playerY += (cb.y - anim.playerY) * k;
      anim.playerZ += (cb.z - anim.playerZ) * k;
    }
    if (anim.pendingAction && game.phase === 'playing') {
      const action = anim.pendingAction;
      anim.pendingAction = null;
      if (action.type === 'rotate') rotateWorld(action.dir);
      else if (action.type === 'gravity') flipGravity();
    }
  }

  // Clock and the Endless rift timer only run during play
  if (game.phase === 'playing') {
    game.elapsed += dt;
    if (game.mode === 'endless') {
      game.anomalyCountdown -= dt;
      if (game.anomalyCountdown <= 0) {
        game.anomalyCountdown = ANOMALY_SECONDS;
        const pt = screenPointOf(state.blocks[state.playerBlockIdx]);
        spawnShockwave(pt.sx, pt.sy, '#9b5de5', 140);
        events.emit('toast', {
          text: 'The rift pulsed. Press N or tap Rift to shift into a new anomaly (this resets your streak).',
          duration: 5000
        });
      }
    }
  }
}

/** Neighbouring tiles the Architect can step to right now (cached per state version). */
export function getNeighborSet() {
  if (neighborCache.version !== game.stateVersion || neighborCache.phase !== game.phase) {
    neighborCache.version = game.stateVersion;
    neighborCache.phase = game.phase;
    neighborCache.set = new Set();
    if (game.phase === 'playing' && game.state) {
      const list = getWalkableNeighbors(game.state, game.state.playerBlockIdx, neighborScratch);
      for (let i = 0; i < list.length; i++) neighborCache.set.add(list[i].idx);
    }
  }
  return neighborCache.set;
}
