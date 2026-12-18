// First-run contextual hints. Each step fires once; progress is persisted.

import { game, input, player } from './state.js';
import { saved, persist } from './storage.js';
import { showToast } from './hud.js';
import { entity } from './entity.js';

const STEPS = [
  {
    when: () => game.elapsed > 1.2,
    text: () => input.isTouch
      ? 'LEFT STICK: MOVE  |  DRAG RIGHT SIDE: LOOK'
      : 'WASD: MOVE  |  MOUSE: LOOK  |  SHIFT: SPRINT (LOUD)'
  },
  {
    when: () => game.distance > 9,
    text: () => `FLIP 5 BREAKERS TO POWER THE EXIT — ${input.isTouch ? 'EMF SCAN' : '[Q]'} POINTS TO THE NEAREST`
  },
  {
    when: () => entity.active && game.graceTimer <= 0 && Math.hypot(player.pos.x - entity.pos.x, player.pos.z - entity.pos.z) < 24,
    text: () => 'STATIC RISING — IT IS CLOSE. KILL YOUR LIGHT AND CROUCH TO HIDE'
  },
  {
    when: () => game.breakersPowered >= 1,
    text: () => 'EVERY BREAKER IS A LOUD SURGE — THE ENTITY WILL COME. MOVE OFF AND HIDE'
  }
];

const REQUIRED = [0, 1, 3];   // the entity hint (2) is optional: it never fires in Explore mode

export function updateTutorial() {
  if (saved.tutorialDone) return;
  const shown = game.tutorialShown;
  for (let i = 0; i < STEPS.length; i++) {
    if (shown.has(i) || !STEPS[i].when()) continue;
    shown.add(i);
    showToast(STEPS[i].text(), 5.5);
    break;   // at most one hint per frame
  }
  if (REQUIRED.every((i) => shown.has(i))) {
    saved.tutorialDone = true;
    persist();
  }
}
