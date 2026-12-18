/**
 * First-run tutorial hints. Each script is a short sequence of tips that
 * advances when the player performs the matching action.
 */
import { events } from './events.js';
import { progress, saveProgress, settings } from './storage.js';

const SCRIPTS = {
  1: [
    { until: ['move'], text: 'Tap or click a glowing tile next to the Architect to walk there. WASD and the arrow keys work too.' },
    { until: ['rotate'], text: 'The path has a gap. Drag left or right (or press Q / E) to rotate the world.' },
    { until: ['win'], text: 'Platforms that line up on screen are connected, even at different heights. Walk across to the golden exit.' }
  ],
  2: [
    { until: ['hint', 'undo', 'win'], text: 'Stuck? Hint (H) shows the next move and Undo (Z) rewinds. Both are in the top bar.' }
  ],
  6: [
    { until: ['switch', 'win'], text: 'Step on a coloured rune switch to toggle every bridge and laser of that colour.' }
  ],
  11: [
    { until: ['warp', 'win'], text: 'Portals come in pairs. Step onto one to appear at its twin.' }
  ],
  16: [
    { until: ['gravity', 'win'], text: 'Stand on a green diamond tile, then drag up or down (or press G) to flip gravity.' }
  ],
  21: [
    { until: ['shatter', 'win'], text: 'Crystal tiles shatter once you leave them. Plan a route that never needs to go back.' }
  ]
};

const state = { levelId: null, steps: null, index: 0 };

function publish() {
  if (!state.steps) {
    events.emit('tutorial', null);
    return;
  }
  events.emit('tutorial', {
    text: state.steps[state.index].text,
    index: state.index,
    total: state.steps.length
  });
}

function finish() {
  if (state.levelId != null) {
    progress.tutorialsDone[state.levelId] = true;
    saveProgress();
  }
  state.steps = null;
  state.levelId = null;
  publish();
}

export const tutorial = {
  onLevelStart(level, mode) {
    state.steps = null;
    state.levelId = null;
    state.index = 0;
    const script = SCRIPTS[level.id];
    if (mode === 'campaign' && settings.showTips && script && !progress.tutorialsDone[level.id]) {
      state.steps = script;
      state.levelId = level.id;
    }
    publish();
  },

  /** kind: 'move' | 'rotate' | 'gravity' | 'switch' | 'warp' | 'shatter' | 'hint' | 'undo' | 'win' */
  onAction(kind) {
    if (!state.steps) return;
    if (!state.steps[state.index].until.includes(kind)) return;
    state.index += 1;
    if (state.index >= state.steps.length) finish();
    else publish();
  },

  isActive() {
    return state.steps !== null;
  },

  /** Drop the current tips without marking them as done (e.g. back to the title). */
  reset() {
    state.steps = null;
    state.levelId = null;
    publish();
  },

  /** Player dismissed the tips ("Skip tips"). */
  skip() {
    finish();
  }
};
