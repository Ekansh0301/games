// First-run contextual hints. Each step fires once per run until the whole sequence has been
// seen; after that the flag is saved and the hints never appear again.
import { game } from './state.js';
import { meta, settings, markTutorialDone } from './storage.js';
import { showToast } from './hud.js';
import { entity } from './entity.js';

const STEPS = [
  {
    when: () => game.levelTime > 1.2,
    text: () => (game.isTouch
      ? 'LEFT STICK: MOVE  |  DRAG RIGHT SIDE: LOOK'
      : 'WASD: MOVE  |  MOUSE: LOOK  |  SHIFT: SPRINT (LOUD)')
  },
  {
    when: () => game.distance > 9,
    text: () => `FIND ${game.objectivesTotal} ${game.levelCfg.objName} TO OPEN THE EXIT — ${game.isTouch ? 'EMF SCANNER' : '[Q]'} POINTS TO THE NEAREST`
  },
  {
    when: () => entity.active && entity.grace <= 0 && game.entityDist < 24,
    text: () => 'STATIC RISING — IT IS CLOSE. KILL YOUR LIGHT AND CROUCH TO HIDE'
  },
  {
    when: () => game.objectivesDone >= 1,
    text: () => 'EVERY OBJECTIVE IS NOISY — THE ENTITY WILL COME. MOVE OFF AND HIDE'
  }
];

// The entity hint (index 2) is optional: it never fires in Liminal Explore mode
const REQUIRED = [0, 1, 3];

export function updateTutorial() {
  if (meta.tutorialDone) return;
  const shown = game.tutorialShown;
  for (let i = 0; i < STEPS.length; i++) {
    if (shown.has(i)) continue;
    if (i === 2 && settings.mode === 'explore') continue;
    if (!STEPS[i].when()) continue;
    shown.add(i);
    showToast(STEPS[i].text(), 5.5);
    break; // at most one hint per frame
  }
  if (REQUIRED.every((i) => shown.has(i))) markTutorialDone();
}
