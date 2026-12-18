/**
 * Startup verification of the handcrafted campaign. Every level is solved with
 * the BFS solver to compute its exact par. Verification runs in small idle
 * chunks after first paint; a level that is about to be played is verified on
 * demand via ensureLevelVerified().
 */
import { CAMPAIGN_LEVELS } from './levels.js';
import { createLevelState } from './puzzle.js';
import { analyzePuzzleBFS } from './solver.js';
import { generateEndlessLevel } from './endless.js';

const verified = new Set();

export function ensureLevelVerified(level) {
  if (!level || verified.has(level.id) || level.isEndless) return;
  verified.add(level.id);
  const result = analyzePuzzleBFS(createLevelState(level), level.allowGravity, 18000);
  if (result.solvable) {
    level.par = Math.max(4, result.minMoves + 1);
    return;
  }
  // A level that cannot be solved is replaced by a verified generated one.
  console.warn(`Campaign level ${level.id} failed verification; substituting a generated chamber.`);
  const repaired = generateEndlessLevel(Math.max(1, Math.floor((level.id - 1) / 2) + 1), level.id + 76);
  level.blocks = repaired.blocks;
  level.start = repaired.start;
  level.allowGravity = repaired.allowGravity;
  level.par = repaired.par;
}

export function validateAllCampaignLevels() {
  for (const level of CAMPAIGN_LEVELS) ensureLevelVerified(level);
}

/** Verify all levels one per task so the main thread never blocks for long. */
export function validateCampaignInBackground() {
  let i = 0;
  const step = () => {
    if (i >= CAMPAIGN_LEVELS.length) return;
    ensureLevelVerified(CAMPAIGN_LEVELS[i++]);
    setTimeout(step, 0);
  };
  const start = () => setTimeout(step, 0);
  if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 1500 });
  else setTimeout(start, 300);
}
