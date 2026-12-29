// Start, Ansichten, Darstellung, Meilensteine und Aktualisierung.
import * as L from './logic.js';
import * as X from './stats.js';
import * as Sync from './sync.js';
import { S, load, save, commit, setCommit, freshDay, isKey } from './store.js';
import { $, el, icon, toast, refreshSheets, closeSheets } from './ui.js';
import { openFilm } from './film.js';
import { viewToday, resetToday, nextSuggestion, startSuggestion } from './today.js';
import { viewGoals } from './goals.js';
import { viewCalendar, resetCalendar, setRedraw } from './calendar.js';
import { setTheme } from './settings.js';
import { loadTimer, timerInfo, openFocus, setFocusHooks } from './focus.js';

const TABS = [['today', 'Heute', 'today', viewToday], ['goals', 'Ziele', 'goals', viewGoals], ['calendar', 'Kalender', 'cal', viewCalendar]];
const timeNow = () => L.timeOfDay(new Date().getHours());

function render() {
  const key = document.activeElement?.dataset?.key;
  $('#main').replaceChildren(...TABS.find((t) => t[0] === S.tab)[3]().flat(3).filter(Boolean));
  $('#tabs').replaceChildren(...TABS.map(([id, label, ic]) => el('button', { key: `tab-${id}`, 'aria-current': S.tab === id && 'page', onclick: () => {
    if (S.tab !== id) { S.tab = id; resetToday(); resetCalendar(); enter(); }
    render();
    scrollTo(0, 0);
  } }, icon(ic), label)));
  refreshSheets();
  if (key) [...document.querySelectorAll(`[data-key="${CSS.escape(key)}"]`)].pop()?.focus({ preventScroll: true });
}
function enter() {
  const m = $('#main');
  m.classList.remove('enter');
  void m.offsetWidth;
  m.classList.add('enter');
}

/* ---------- Meilensteine ---------- */
let partyTimer;
function celebrate(title, text) {
  $('#party')?.remove();
  const box = el('div', { id: 'party' }, el('span', { cls: 'medal' }, icon('star'), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('i', { cls: `spark s${n}` }))), el('span', { role: 'status' }, el('b', {}, title), text));
  ([...document.querySelectorAll('dialog[open]')].pop() ?? document.body).append(box);
  clearTimeout(partyTimer);
  partyTimer = setTimeout(() => box.remove(), 5000);
}
function milestones() {
  const set = S.state.settings;
  if (set.awards) {
    const fresh = X.grantAwards(S.state, S.today);
    if (fresh.length) {
      save();
      const [title, text] = X.AWARDS[fresh.at(-1)];
      celebrate(title, fresh.length > 1 ? `${text} Dazu ${fresh.length === 2 ? 'kommt eine weitere Auszeichnung' : `kommen ${fresh.length - 1} weitere`} im Erfolgsarchiv.` : text);
    }
  }
}
/** Neue Bilder zeigen sich von selbst: Die App wechselt zu den Zielen und spielt alle nacheinander ab. */
function showPictures() {
  if (document.hidden || typing() || document.querySelector('dialog') || $('#party')) return;
  if (X.startWorlds(S.state, S.today)) save();
  const list = X.newPictures(S.state, S.today);
  if (!list.length) return;
  S.tab = 'goals';
  render();
  scrollTo(0, 0);
  openFilm(list.map((x) => ({ ...x, goal: x.g.name, color: x.g.color, sub: `Bild ${x.no} von ${x.total}, Tag ${x.day} von ${x.days}` })), {
    end: 'Zu meinen Zielen',
    // Jedes gezeigte Bild wird sofort gemerkt. Wer die App schliesst, sieht nur den Rest noch einmal.
    onSeen: (x) => { const g = S.state.goals.find((y) => y.id === x.g.id); if (g?.journey && g.journey.seen < x.no) { g.journey.seen = x.no; save(); } },
    onDone: render,
  });
}
setCommit(() => { milestones(); Sync.schedule(); render(); notice(); });
function notice() { if (S.notice) { toast(S.notice); S.notice = ''; } }

/* ---------- Darstellung und Tageswechsel ---------- */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const root = document.documentElement, theme = S.state.settings.theme;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;
  root.toggleAttribute('data-dark', theme === 'dark' || (theme === 'auto' && darkQuery.matches));
  root.dataset.time = timeNow();
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--sky').trim();
}
setTheme(applyTheme);
darkQuery.addEventListener('change', applyTheme);
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
function checkDay() {
  const now = L.isoDay(new Date());
  if (document.documentElement.dataset.time !== timeNow()) {
    applyTheme();
    if (now === S.today && !typing()) render();
  }
  if (now === S.today) return;
  S.today = now;
  freshDay();
  resetToday();
  resetCalendar();
  // Offene Blätter beziehen sich auf den alten Tag. Ein laufender Fokus bleibt offen.
  document.querySelectorAll('dialog:not(.focus)').forEach((d) => d.close());
  commit();
}
let reg = null;
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkDay(); reg?.update().catch(() => {}); } });
setInterval(checkDay, 20000);
let minute = '';
setInterval(() => {
  const live = $('#main .live'), t = timerInfo(), m = L.clock(new Date());
  if (live && t) live.textContent = t.over ? 'Die Zeit ist um.' : t.running ? `Noch ${t.face}` : live.textContent;
  // Einmal pro Minute neu, damit Termine rechtzeitig im Vorschlag erscheinen.
  showPictures();
  if (m !== minute) { minute = m; if (S.tab === 'today' && !typing() && !document.querySelector('dialog') && !document.querySelector('[style*=translate]')) render(); }
}, 1000);
addEventListener('storage', (e) => {
  if (!isKey(e.key)) return;
  closeSheets();
  load();
  applyTheme();
  render();
});

/* ---------- Start ---------- */
load();
if (S.migrated) { X.grantAwards(S.state, S.today); save(); }
loadTimer();
setFocusHooks({ next: nextSuggestion, start: startSuggestion, closed: () => render() });
setRedraw(render);
applyTheme();
minute = L.clock(new Date());
render();
milestones();
notice();
if (timerInfo()?.running) openFocus();
showPictures();
Sync.start({ state: () => S.state, today: () => S.today, changed: commit });
navigator.storage?.persist?.().catch(() => {});
// Safari umrandet sonst den ersten Knopf jedes Fensters. Der Rahmen erscheint nur bei Bedienung mit der Tastatur.
addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) document.documentElement.dataset.keys = ''; }, true);
addEventListener('pointerdown', () => { delete document.documentElement.dataset.keys; }, true);
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((r) => { reg = r; }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    // Neu laden erst, wenn die App nicht gerade benutzt wird.
    if (document.hidden) location.reload();
    else { toast('Eine neue Fassung ist bereit. Sie erscheint beim nächsten Öffnen.'); document.addEventListener('visibilitychange', () => { if (document.hidden) location.reload(); }, { once: true }); }
  });
}
