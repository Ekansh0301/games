// Journal screen: every note ever collected, grouped by level. Missing notes show as locked.
import { LEVELS, TOTAL_NOTES } from './config.js';
import { journal } from './storage.js';

const $ = (id) => document.getElementById(id);

export function journalCountText() {
  return `${journal.size} / ${TOTAL_NOTES} RECOVERED`;
}

export function renderJournal() {
  const list = $('journal-list');
  list.textContent = '';
  LEVELS.forEach((lvl) => {
    const found = lvl.notes.filter((n) => journal.has(n.id)).length;
    const heading = document.createElement('div');
    heading.className = 'journal-level';
    heading.textContent = `${lvl.code} — ${lvl.name}  ·  ${found}/${lvl.notes.length}`;
    list.append(heading);

    lvl.notes.forEach((note, i) => {
      const d = document.createElement('details');
      const s = document.createElement('summary');
      if (journal.has(note.id)) {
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
  });
  $('journal-count').textContent = journalCountText();
}
