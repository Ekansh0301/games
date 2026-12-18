// Overlay screens: show/hide with focus management, and the text that fills the end screens.
import { LEVELS, MODES, TOTAL_NOTES } from './config.js';
import { game } from './state.js';
import { settings, progress, journal, getBest } from './storage.js';
import { formatTime } from './hud.js';

const $ = (id) => document.getElementById(id);

export const screens = {
  title: $('title-screen'),
  transition: $('transition-screen'),
  note: $('note-screen'),
  pause: $('pause-screen'),
  settings: $('settings-screen'),
  controls: $('controls-screen'),
  journal: $('journal-screen'),
  gameover: $('gameover-screen'),
  victory: $('victory-screen')
};

const t = {
  transTitle: $('trans-title'),
  transClass: $('trans-class'),
  transDesc: $('trans-desc'),
  transResult: $('trans-result'),
  noteTitle: $('note-title'),
  noteTag: $('note-tag'),
  noteBody: $('note-body'),
  noteNew: $('note-new'),
  pauseStatus: $('pause-status'),
  goCause: $('go-cause'),
  goTip: $('go-tip'),
  goLevel: $('go-level'),
  goTime: $('go-time'),
  goLevelTime: $('go-level-time'),
  goNotes: $('go-notes'),
  goMode: $('go-mode'),
  vicTime: $('vic-time'),
  vicNotes: $('vic-notes'),
  vicLevels: $('vic-levels'),
  vicMode: $('vic-mode'),
  vicSplits: $('vic-splits'),
  vicRecord: $('vic-record'),
  progressLine: $('title-progress')
};

export function showScreen(name) {
  const el = screens[name];
  el.classList.remove('hidden');
  const target = el.querySelector('[data-autofocus]') || el.querySelector('button');
  // Focus after the display change has been applied; ignore if the element is not focusable yet.
  if (target) requestAnimationFrame(() => { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } });
}

export function hideScreen(name) {
  screens[name].classList.add('hidden');
}

export function hideAllScreens() {
  Object.keys(screens).forEach(hideScreen);
}

export function isScreenOpen(name) {
  return !screens[name].classList.contains('hidden');
}

export function fillTransition(cfg, lastClear) {
  t.transTitle.textContent = `${cfg.code} — ${cfg.name}`;
  t.transClass.textContent = cfg.classText;
  t.transClass.style.color = cfg.classColor;
  t.transDesc.textContent = cfg.desc;
  if (lastClear) {
    t.transResult.hidden = false;
    t.transResult.textContent = `PREVIOUS LEVEL CLEARED IN ${formatTime(lastClear.time)}` +
      (lastClear.isNewBest ? ' — NEW BEST!' : ` (BEST ${formatTime(lastClear.best)})`);
  } else {
    t.transResult.hidden = true;
  }
}

export function fillNote(noteData, cfg, isNew) {
  t.noteTitle.textContent = noteData.title;
  t.noteTag.textContent = `${cfg.code} // ARCHIVE`;
  t.noteBody.textContent = noteData.body;
  t.noteNew.hidden = !isNew;
}

export function refreshPauseStatus() {
  const cfg = game.levelCfg;
  t.pauseStatus.textContent =
    `${cfg.code}  ·  ${game.objectivesDone}/${game.objectivesTotal} ${cfg.objName}  ·  TIME ${formatTime(game.runTime)}  ·  NOTES ${journal.size}/${TOTAL_NOTES}`;
}

export function fillGameOver() {
  const cfg = game.levelCfg;
  t.goCause.textContent = `CAPTURED BY ${cfg.entityName.toUpperCase()}`;
  t.goTip.textContent = `TIP: ${cfg.tip}`;
  t.goLevel.textContent = cfg.code;
  t.goTime.textContent = formatTime(game.runTime);
  t.goLevelTime.textContent = formatTime(game.levelTime);
  t.goNotes.textContent = `${game.notesRead.size} / ${TOTAL_NOTES}`;
  t.goMode.textContent = MODES[settings.mode].label;
}

export function fillVictory(escape) {
  t.vicTime.textContent = formatTime(game.runTime);
  t.vicNotes.textContent = `${game.notesRead.size} / ${TOTAL_NOTES}`;
  t.vicLevels.textContent = String(game.levelsCleared);
  const grade = settings.mode === 'explore' ? 'EXPLORE' : `${MODES[settings.mode].label} (${game.timesSpotted === 0 ? 'S' : (game.timesSpotted <= 3 ? 'A' : 'B')})`;
  t.vicMode.textContent = grade;
  t.vicSplits.textContent = game.levelTimes.map((e) => `${LEVELS[e.idx].code.replace('LEVEL ', 'L')} ${formatTime(e.time)}`).join('  ·  ');
  t.vicRecord.textContent = escape.isNewBest
    ? 'NEW PERSONAL BEST FOR A FULL ESCAPE!'
    : `Best full escape (${MODES[settings.mode].label}): ${formatTime(escape.best)}`;
}

/** Updates the per-level best times and the career line on the title screen. */
export function refreshTitle() {
  document.querySelectorAll('[data-level]').forEach((btn) => {
    const idx = parseInt(btn.dataset.level, 10);
    const best = getBest(settings.mode, idx);
    btn.querySelector('.opt-best').textContent = best === null ? 'NO RECORD' : `BEST ${formatTime(best)}`;
    const on = idx === settings.startLevel;
    btn.classList.toggle('selected', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    const on = btn.dataset.mode === settings.mode;
    btn.classList.toggle('selected', on);
    btn.classList.toggle('danger', on && btn.dataset.mode === 'nightmare');
    btn.setAttribute('aria-pressed', String(on));
  });
  const career = progress.clears + progress.deaths + progress.escapes === 0
    ? 'NO TAPES RECORDED YET'
    : `LEVELS CLEARED ${progress.clears}  ·  ESCAPES ${progress.escapes}  ·  CAPTURES ${progress.deaths}`;
  t.progressLine.textContent = `${career}  ·  JOURNAL ${journal.size}/${TOTAL_NOTES}`;
}
