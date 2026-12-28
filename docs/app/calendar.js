// Ansicht «Kalender»: Monat, Jahr, Tagesdetails und Wochenrückblick.
import * as L from './logic.js';
import * as X from './stats.js';
import * as P from './plan.js';
import { S, commit } from './store.js';
import { el, icon, fmt, long, toast, sheet, DAYS } from './ui.js';
import { scene, TRIPS } from './journey.js';
import { addRow, todoRow, routineRow, noteCard, todoSheet } from './today.js';
import { routineSheet } from './goals.js';
import { settingsSheet } from './settings.js';

const st = () => S.state;
const view = { mode: 'month', month: S.today.slice(0, 7), year: +S.today.slice(0, 4) };
export const resetCalendar = () => Object.assign(view, { month: S.today.slice(0, 7), year: +S.today.slice(0, 4) });
const redraw = { run: () => {} };
export const setRedraw = (f) => { redraw.run = f; };

const TEXT = { none: 'frei', paused: 'pausiert', full: 'alles geschafft', part: 'teilweise geschafft', miss: 'ausgelassen', open: 'noch offen', future: 'kommt noch' };
const kindOf = (d) => {
  if (d > S.today) return { kind: 'future', due: 0, done: 0 };
  const i = L.dayInfo(st(), d);
  return d === S.today && i.kind === 'miss' ? { ...i, kind: 'open' } : i;
};
const label = (d, i, todos = 0) => `${fmt(d, { day: 'numeric', month: 'long' })}${d > S.today ? '' : `, ${TEXT[i.kind]}${i.kind === 'part' ? `, ${i.done} von ${i.due}` : ''}`}${todos ? `, ${todos} To-do${todos > 1 ? 's' : ''} offen` : ''}`;
function shiftMonth(m, n) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1, 12)).toISOString().slice(0, 7);
}
const daysIn = (m) => +L.addDays(`${shiftMonth(m, 1)}-01`, -1).slice(8);

function monthCard() {
  const first = `${view.month}-01`;
  const cells = Array.from({ length: daysIn(view.month) }, (_, n) => {
    const d = L.addDays(first, n), i = kindOf(d);
    const open = d < S.today ? 0 : L.todosOn(st(), d).filter((t) => !t.done).length;
    return el('button', { cls: `day ${i.kind} ${d === S.today ? 'today' : ''} ${open ? 'has' : ''}`, key: `d-${d}`, 'aria-label': label(d, i, open), onclick: () => daySheet(d) }, el('i', {}, String(n + 1)));
  });
  cells[0].style.gridColumnStart = L.weekday(first);
  return el('section', { cls: 'card cal' },
    el('div', { cls: 'calhead' }, el('button', { 'aria-label': 'Voriger Monat', key: 'prev', onclick: () => { view.month = shiftMonth(view.month, -1); redraw.run(); } }, icon('left')), el('span', { 'aria-live': 'polite' }, fmt(first, { month: 'long', year: 'numeric' })),
      el('button', { 'aria-label': 'Nächster Monat', key: 'next', onclick: () => { view.month = shiftMonth(view.month, 1); redraw.run(); } }, icon('right'))),
    el('div', { cls: 'grid' }, DAYS.map((d) => el('small', { 'aria-hidden': 'true' }, d)), cells),
    el('div', { cls: 'legend' }, [['full', 'Alles'], ['part', 'Teilweise'], ['miss', 'Ausgelassen'], ['paused', 'Pause'], ['t', 'To-do']].map(([c, t]) => el('span', {}, el('i', { cls: c }), t))));
}
/** Ein Feld pro Kalendertag, Farbstärke nach Anteil der geschafften Einheiten. */
function yearCard() {
  const y = view.year;
  const level = (i) => (i.kind === 'full' ? 'l4' : i.kind === 'part' ? (i.done / i.due < 0.34 ? 'l1' : i.done / i.due < 0.67 ? 'l2' : 'l3') : i.kind);
  let due = 0, done = 0;
  const months = Array.from({ length: 12 }, (_, m) => {
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const cells = Array.from({ length: daysIn(key) }, (_, n) => {
      const d = L.addDays(`${key}-01`, n), i = kindOf(d);
      if (d < S.today || i.done) { due += d < S.today ? i.due : i.done; done += i.done; }
      return el('button', { cls: `yd ${level(i)} ${d === S.today ? 'cur' : ''}`, key: `y-${d}`, 'aria-label': label(d, i), onclick: () => daySheet(d) });
    });
    cells[0].style.gridColumnStart = L.weekday(`${key}-01`);
    return el('div', { cls: 'mini-month' }, el('button', { 'aria-label': `${fmt(`${key}-01`, { month: 'long' })} als Monat öffnen`, onclick: () => { Object.assign(view, { mode: 'month', month: key }); redraw.run(); } }, fmt(`${key}-01`, { month: 'long' })), el('div', { cls: 'ygrid' }, cells));
  });
  return el('section', { cls: 'card cal' },
    el('div', { cls: 'calhead' }, el('button', { 'aria-label': 'Voriges Jahr', key: 'prev', onclick: () => { view.year--; redraw.run(); } }, icon('left')), el('span', { 'aria-live': 'polite' }, String(y)), el('button', { 'aria-label': 'Nächstes Jahr', key: 'next', onclick: () => { view.year++; redraw.run(); } }, icon('right'))),
    el('p', { cls: 'yearsum' }, due ? `${done} von ${due} fälligen Einheiten geschafft` : 'Noch keine fälligen Einheiten'),
    el('div', { cls: 'year' }, months),
    el('div', { cls: 'legend' }, [['l1', 'Wenig'], ['l2', 'Etwa die Hälfte'], ['l3', 'Viel'], ['l4', 'Alles'], ['miss', 'Ausgelassen'], ['paused', 'Pause'], ['none', 'Frei'], ['future', 'Kommt noch']].map(([c, t]) => el('span', {}, el('i', { cls: `yd ${c}` }), t))));
}
export function daySheet(d) {
  sheet(long(d), () => {
    const past = d < S.today, routines = L.dueRoutines(st(), d), paused = st().routines.filter((r) => L.isPlanned(r, d) && L.isPaused(r, d));
    const done = st().todos.filter((t) => t.done === d && (past || t.date !== d));
    return [
      !past && [el('h2', {}, 'To-dos'), el('ul', { cls: 'card' }, L.todosOn(st(), d).map((t) => todoRow(t)), addRow('add-day', 'Neues To-do', d))],
      routines.length > 0 && [el('h2', {}, d > S.today ? 'Geplante Routinen' : 'Routinen'), el('ul', { cls: 'card' }, routines.map((r) => (d > S.today ? el('li', { cls: 'row plain' }, r.name) : routineRow(r, d, { open: false }))))],
      paused.length > 0 && [el('h2', {}, 'Pausiert'), el('ul', { cls: 'card' }, paused.map((r) => el('li', { cls: 'row plain' }, r.name)))],
      done.length > 0 && [el('h2', {}, 'Erledigte To-dos'), el('ul', { cls: 'card' }, done.map((t) => el('li', { cls: 'row plain' }, t.text)))],
      past && !routines.length && !paused.length && !done.length && el('p', { cls: 'lead' }, 'Ein freier Tag ohne Einträge.'),
      d <= S.today && [el('h2', {}, 'Notiz'), noteCard(d)],
      past && routines.length > 0 && el('p', { cls: 'small' }, 'Vergessen abzuhaken? Du kannst es hier nachtragen oder korrigieren.'),
    ];
  });
}

/* ---------- Wochenrückblick ---------- */
const hasData = (w) => { const x = X.weekStats(st(), w, S.today); return x.due > 0 || x.todos > 0 || x.ms > 0; };
/** Am Sonntag für die laufende Woche, danach für die vergangene, bis er gesehen oder ausgeblendet wurde. */
export function reviewOffer() {
  const week = L.weekday(S.today) === 7 ? L.monday(S.today) : L.addDays(L.monday(S.today), -7);
  if (st().reviews[week] || !hasData(week)) return null;
  return el('section', { cls: 'card quiet' }, el('small', {}, 'Wochenrückblick'), el('p', {}, L.weekday(S.today) === 7 ? 'Drei Minuten für deine Woche?' : 'Deine letzte Woche ist bereit.'),
    el('div', { cls: 'acts' }, el('button', { onclick: () => reviewSheet(week) }, 'Ansehen'), el('button', { onclick: () => { st().reviews[week] = 'seen'; commit(); } }, 'Ausblenden')));
}
const min = (ms) => (ms < 60000 ? '0 Min.' : P.say(Math.round(ms / 60000)));
const diff = (a, b, f = String) => (a === b ? 'gleich viel wie in der Vorwoche' : `${f(Math.abs(a - b))} ${a > b ? 'mehr' : 'weniger'} als in der Vorwoche`);
export function reviewSheet(week) {
  let page = 0;
  const w = X.weekStats(st(), week, S.today), high = X.weekHighlight(st(), week, S.today), tip = X.weekTip(st(), week, S.today);
  const same = w.running ? ' bis zum gleichen Wochentag' : '';
  const answer = (v, text) => { st().reviews[week] = v; commit(); s.close(); toast(text); };
  const take = (edit) => {
    if (tip.kind === 'todo') {
      const t = st().todos.find((x) => x.id === tip.ref), before = { step: t.step, date: t.date };
      if (edit) { s.close(); return todoSheet(t); }
      Object.assign(t, { step: t.step || 'Fünf Minuten beginnen', date: L.addDays(L.monday(S.today), L.weekday(S.today) === 1 ? 0 : 7) });
      answer('taken', 'Für Montag eingeplant');
      return before;
    }
    const r = st().routines.find((x) => x.id === tip.ref);
    if (tip.kind === 'trigger') {
      const preset = { trigger: 'direkt nach dem Frühstück', ...(r.min ? {} : { min: '5 Min. beginnen', minDur: 5 }) };
      if (edit) { s.close(); return routineSheet(r, null, preset); }
      Object.assign(r, preset);
    } else if (tip.kind === 'days') {
      const days = L.currentDays(r).filter((x) => x !== tip.day);
      if (edit) { s.close(); return routineSheet(r, null, { days }); }
      L.setDays(r, days, S.today);
    }
    answer('taken', tip.kind === 'keep' ? 'Dein Plan bleibt, wie er ist' : 'Übernommen');
  };
  const pages = [
    () => [el('h3', {}, w.running ? 'Deine Woche bis jetzt' : 'Deine Woche'), el('b', { cls: 'huge' }, w.due ? `${w.done} von ${w.due}` : '–'), el('p', {}, w.due ? 'geplanten Einheiten geschafft' : 'Noch keine fälligen Einheiten.'), w.short > 0 && el('p', {}, `Davon ${w.short} als Kurzversion. Das zählt genauso.`),
      w.prev?.due > 0 ? el('p', { cls: 'soft' }, `Vorwoche${same}: ${w.prev.done} von ${w.prev.due}`) : el('p', { cls: 'soft' }, 'Für die Vorwoche fehlen Daten zum Vergleich.')],
    () => [el('h3', {}, 'Aufgaben und Fokus'), el('b', { cls: 'huge' }, String(w.todos)), el('p', {}, w.todos === 1 ? 'To-do erledigt' : 'To-dos erledigt'), w.prev && el('p', { cls: 'soft' }, `${diff(w.todos, w.prev.todos)}${same}`),
      el('p', {}, `${min(w.ms)} Fokuszeit`), w.prev && el('p', { cls: 'soft' }, `${diff(Math.round(w.ms / 60000), Math.round(w.prev.ms / 60000), P.say)}${same}`), w.goals.some((g) => g.ms) && el('ul', { cls: 'card' }, w.goals.map((g) => el('li', { cls: 'row plain' }, el('span', { cls: 'name' }, g.name), el('span', { cls: 'amount' }, min(g.ms)))))],
    () => [el('h3', {}, 'Das bleibt'), !high ? el('p', {}, 'Diese Woche gibt es keinen besonderen Meilenstein. Auch gewöhnliche Wochen bringen dich weiter.')
      : high.kind === 'stage' ? [scene(high.goal.journey.motif, X.STAGES[high.stage - 1], { place: high.goal.journey.place }), el('p', {}, `«${TRIPS[high.goal.journey.motif].steps[high.stage - 1]}» erreicht bei «${high.goal.name}».`)]
        : high.kind === 'record' ? [el('b', { cls: 'huge' }, String(high.best)), el('p', {}, `Termine in Folge bei «${high.routine.name}». Das ist deine längste Serie.`)] : [el('blockquote', {}, el('small', {}, long(high.day)), high.text)]],
    () => [el('h3', {}, 'Für die nächste Woche'), tip ? [el('p', { cls: 'tip' }, tip.text), el('button', { cls: 'btn', onclick: () => take(false) }, tip.kind === 'keep' ? 'So beibehalten' : 'Übernehmen'), tip.kind !== 'keep' && el('button', { cls: 'btn soft', onclick: () => take(true) }, 'Bearbeiten'), el('button', { cls: 'btn soft', onclick: () => answer('dropped', 'Verworfen') }, 'Verwerfen')]
      : el('p', {}, 'Für einen begründeten Vorschlag gibt es noch zu wenige Einträge. Mach einfach weiter wie bisher.')],
  ];
  const s = sheet(`Woche ab ${fmt(week, { day: 'numeric', month: 'long' })}`, () => [
    el('section', { cls: 'review', 'aria-live': 'polite' }, pages[page]()),
    el('div', { cls: 'pager' }, el('button', { cls: 'round', 'aria-label': 'Zurück', disabled: !page, onclick: () => { page--; s.draw(); } }, icon('left')), el('span', {}, `${page + 1} von 4`), el('button', { cls: 'round', 'aria-label': 'Weiter', disabled: page === 3, onclick: () => { page++; s.draw(); } }, icon('right'))),
  ], { onClose: () => { if (!st().reviews[week]) { st().reviews[week] = 'seen'; commit(); } } });
}

export function viewCalendar() {
  const week = L.monday(S.today), last = L.addDays(week, -7);
  const mode = (m, t) => el('button', { 'aria-pressed': String(view.mode === m), key: `mode-${m}`, onclick: () => { view.mode = m; redraw.run(); } }, t);
  return [
    el('header', {}, el('div', {}, el('p', {}, 'Planen und zurückblicken'), el('h1', {}, 'Kalender')), el('button', { cls: 'round', 'aria-label': 'Einstellungen', key: 'settings', onclick: settingsSheet }, icon('sliders'))),
    el('div', { cls: 'seg modes', role: 'group', 'aria-label': 'Ansicht' }, mode('month', 'Monat'), mode('year', 'Jahr')),
    view.mode === 'month' ? monthCard() : yearCard(),
    view.mode === 'month' && el('p', { cls: 'note' }, 'Tippe auf heute oder einen kommenden Tag, um ein To-do einzutragen.'),
    st().settings.reviews && [el('h2', {}, 'Wochenrückblick'), el('section', { cls: 'card' }, [[week, 'Diese Woche', 'Zwischenstand'], [last, 'Letzte Woche', '']].map(([w, t, sub]) => el('button', { cls: 'rt', key: `rev-${w}`, onclick: () => reviewSheet(w) }, el('span', {}, t, sub && el('small', {}, sub)), icon('right'))))],
  ];
}
