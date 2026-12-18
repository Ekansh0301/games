// Screen/panel management, settings form, journal and menu text.

import { settings, game } from './state.js';
import { DEFAULT_SETTINGS } from './config.js';
import { saved, runKey } from './storage.js';
import { LORE_NOTES } from './lore.js';
import { screens, $ } from './dom.js';
import { formatMMSS } from './hud.js';

export const ui = { current: 'title', returnTo: 'title' };

// ---- screen switching ----
export function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) el.classList.toggle('hidden', key !== name);
  ui.current = name;
  if (name) focusFirst(screens[name]);
}

export function hideScreens() {
  for (const el of Object.values(screens)) el.classList.add('hidden');
  ui.current = null;
}

function focusFirst(root) {
  if (!root) return;
  // Wait a frame: the element has just been un-hidden
  requestAnimationFrame(() => {
    const target = root.querySelector('[data-autofocus]') || root.querySelector('.btn-primary') || root.querySelector('button, a[href]');
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
  });
}

// Opens settings/controls/journal on top of the title or pause menu.
export function openPanel(name) {
  if (ui.current === 'title' || ui.current === 'pause') ui.returnTo = ui.current;
  if (name === 'journal') renderJournal();
  showScreen(name);
}

export function closePanel() {
  showScreen(ui.returnTo);
  if (ui.returnTo === 'title') refreshTitle();
  if (ui.returnTo === 'pause') refreshPauseStatus();
}

export function isPanelOpen() {
  return ui.current === 'settings' || ui.current === 'controls' || ui.current === 'journal';
}

// ---- title / pause text ----
export function refreshTitle() {
  const key = runKey(settings);
  const best = saved.stats.bestTimes[key];
  const parts = [];
  parts.push(best ? `BEST TIME: ${formatMMSS(best)}` : 'NO ESCAPE RECORDED YET');
  parts.push(`ESCAPES: ${saved.stats.escapes}`);
  parts.push(`NOTES: ${saved.journal.length}/${LORE_NOTES.length}`);
  $('title-best').textContent = parts.join('  ·  ');

  $('mode-survival').classList.toggle('selected', settings.mode === 'survival');
  $('mode-explore').classList.toggle('selected', settings.mode === 'explore');
  $('mode-survival').setAttribute('aria-pressed', String(settings.mode === 'survival'));
  $('mode-explore').setAttribute('aria-pressed', String(settings.mode === 'explore'));
  const nm = settings.difficulty === 'nightmare';
  $('diff-standard').classList.toggle('selected', !nm);
  $('diff-nightmare').classList.toggle('selected', nm);
  $('diff-nightmare').classList.toggle('nightmare', nm);
  $('diff-standard').setAttribute('aria-pressed', String(!nm));
  $('diff-nightmare').setAttribute('aria-pressed', String(nm));
  const explore = settings.mode === 'explore';
  $('diff-group').style.opacity = explore ? '0.45' : '1';
  $('diff-group').style.pointerEvents = explore ? 'none' : 'auto';
  $('diff-standard').disabled = explore;
  $('diff-nightmare').disabled = explore;
}

export function refreshPauseStatus() {
  $('pause-status').textContent =
    `BREAKERS ${game.breakersPowered}/5  ·  TIME ${formatMMSS(game.elapsed)}  ·  NOTES ${game.notesFound.size}/${LORE_NOTES.length}`;
}

// ---- journal ----
export function renderJournal() {
  const list = $('journal-list');
  list.textContent = '';
  const found = new Set(saved.journal);
  LORE_NOTES.forEach((note, i) => {
    const d = document.createElement('details');
    const s = document.createElement('summary');
    if (found.has(note.id)) {
      s.textContent = note.title;
      const body = document.createElement('div');
      body.className = 'journal-body';
      body.textContent = note.body;
      d.append(s, body);
    } else {
      d.className = 'locked';
      s.textContent = `ENTRY #${String(i + 1).padStart(2, '0')} — ??? NOT YET FOUND`;
      s.addEventListener('click', (e) => e.preventDefault());
      d.append(s);
    }
    list.append(d);
  });
  $('journal-count').textContent = `${found.size} / ${LORE_NOTES.length} RECOVERED`;
  const st = saved.stats;
  $('journal-stats').textContent = `RUNS ${st.runs}  ·  ESCAPES ${st.escapes}  ·  CAUGHT ${st.deaths}  ·  TOTAL DISTANCE ${Math.round(st.totalDistance)}m`;
}

// ---- end screens ----
const TIPS = [
  'It hears sprinting from far away. Walk or crouch when you hear clicking.',
  'Kill your flashlight and crouch: its vision range drops to a few metres.',
  'Pillars and half-walls break line of sight. Duck behind one and wait.',
  'Every breaker you flip is loud. Flip it, then move away at once.',
  'The EMF needle goes haywire when it is near. Treat that as a warning.',
  'Almond Water restores stamina and sanity. Do not ignore the crates.'
];

export function showGameOverScreen(stats) {
  $('go-time').textContent = formatMMSS(stats.time);
  $('go-breakers').textContent = `${stats.breakers} / 5`;
  $('go-dist').textContent = `${Math.round(stats.distance)}m`;
  $('go-notes').textContent = `${stats.notes} / ${LORE_NOTES.length}`;
  $('go-tip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  showScreen('gameover');
  focusPrimary('btn-retry');
}

export function showVictoryScreen(stats) {
  $('vic-time').textContent = formatMMSS(stats.time);
  $('vic-spotted').textContent = String(stats.spotted);
  $('vic-rating').textContent = stats.rating;
  $('vic-best').textContent = stats.best ? formatMMSS(stats.best) : '--:--';
  $('vic-newbest').classList.toggle('hidden', !stats.newBest);
  showScreen('victory');
  focusPrimary('btn-play-again');
}

function focusPrimary(id) {
  requestAnimationFrame(() => $(id).focus({ preventScroll: true }));
}

// ---- settings form ----
const BINDINGS = [
  { id: 'set-master', key: 'masterVolume', scale: 100, out: 'out-master', fmt: (v) => `${Math.round(v)}%` },
  { id: 'set-music', key: 'musicVolume', scale: 100, out: 'out-music', fmt: (v) => `${Math.round(v)}%` },
  { id: 'set-sfx', key: 'sfxVolume', scale: 100, out: 'out-sfx', fmt: (v) => `${Math.round(v)}%` },
  { id: 'set-sens', key: 'sensitivity', scale: 1, out: 'out-sens', fmt: (v) => `${Number(v).toFixed(1)}x` },
  { id: 'set-fov', key: 'fov', scale: 1, out: 'out-fov', fmt: (v) => `${Math.round(v)}°` },
  { id: 'set-brightness', key: 'brightness', scale: 100, out: 'out-brightness', fmt: (v) => `${Math.round(v)}%` },
  { id: 'set-vhs', key: 'vhsIntensity', scale: 100, out: 'out-vhs', fmt: (v) => `${Math.round(v)}%` },
  { id: 'set-invert', key: 'invertY', type: 'check' },
  { id: 'set-bob', key: 'headBob', type: 'check' },
  { id: 'set-shake', key: 'screenShake', type: 'check' },
  { id: 'set-captions', key: 'captions', type: 'check' },
  { id: 'set-compass', key: 'compass', type: 'check' },
  { id: 'set-minimap', key: 'minimap', type: 'check' },
  { id: 'set-quality', key: 'quality', type: 'select' },
  { id: 'set-touch', key: 'touchControls', type: 'select' }
];

// Writes the current settings into the form controls.
export function syncSettingsForm() {
  for (const b of BINDINGS) {
    const el = $(b.id);
    if (b.type === 'check') el.checked = Boolean(settings[b.key]);
    else if (b.type === 'select') el.value = settings[b.key];
    else {
      el.value = String(settings[b.key] * b.scale);
      $(b.out).textContent = b.fmt(settings[b.key] * b.scale);
    }
  }
}

// `onChange(key)` runs after a setting is edited; `onReset()` after defaults are restored.
export function bindSettingsForm(onChange, onReset) {
  for (const b of BINDINGS) {
    const el = $(b.id);
    el.addEventListener(b.type ? 'change' : 'input', () => {
      if (b.type === 'check') settings[b.key] = el.checked;
      else if (b.type === 'select') settings[b.key] = el.value;
      else {
        const raw = parseFloat(el.value);
        settings[b.key] = raw / b.scale;
        $(b.out).textContent = b.fmt(raw);
      }
      onChange(b.key);
    });
  }
  $('btn-reset-settings').addEventListener('click', () => {
    // Keep the chosen game mode/difficulty; reset everything else
    const { mode, difficulty } = settings;
    Object.assign(settings, DEFAULT_SETTINGS, { mode, difficulty });
    syncSettingsForm();
    onReset();
  });
}

