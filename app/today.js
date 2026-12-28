// Ansicht «Heute»: Tageskarte mit Vorschlag, Listen, Schnellerfassung, Planung, Feierabend.
import * as L from './logic.js';
import * as X from './stats.js';
import * as P from './plan.js';
import { S, commit, save, setDone, uid, nowTime, goalById, colorOf } from './store.js';
import { el, svg, icon, fmt, long, toast, sheet, field, minutesField, DUR_ERR, toggle, segment, deleteButton, errorLine, row, choose } from './ui.js';
import { sky, scene, TRIPS } from './journey.js';
import { startFocus, startFlow, openFocus, timerInfo } from './focus.js';
import { goalSheet, routineSheet } from './goals.js';
import { reviewOffer } from './calendar.js';

const st = () => S.state;
const ui = { pop: null, ring: 0, full: null, skip: [] };
export const resetToday = () => Object.assign(ui, { ring: 0, full: null, skip: [] });

/* ---------- Zeilen ---------- */
function checkRow({ id, name, done, color, pill, hint, onToggle, onOpen, onSwipe }) {
  const li = el('li', { cls: `row ${color} ${done ? 'done' : ''} ${ui.pop === id ? 'pop' : ''}` },
    el('button', { cls: 'check', key: `c-${id}`, 'aria-pressed': String(!!done), 'aria-label': `${name} erledigt`, onclick: onToggle }, el('i', {}, icon('check'))),
    el('div', { cls: 'body' }, onOpen ? el('button', { cls: 'name', key: `n-${id}`, onclick: onOpen }, name) : el('span', { cls: 'name' }, name), hint && el('p', { cls: 'hint' }, hint), pill));
  if (onSwipe) swipeable(li, onSwipe);
  return li;
}
function tick(x, d, value) {
  ui.pop = value ? x.item.id : null;
  if (value) navigator.vibrate?.(10);
  setDone(x, d, value);
  commit();
  ui.pop = null;
}
export function routineRow(r, d, { open = true } = {}) {
  const x = { kind: 'routine', item: r };
  const m = L.mark(st(), d, r.id);
  const pill = !r.min ? null : m === 'min'
    ? el('button', { cls: 'pill on', key: `m-${r.id}`, 'aria-label': `${r.name}: Kurzversion geschafft. Auf ganz geschafft ändern`, onclick: () => tick(x, d, 'full') }, 'Kurz geschafft · doch ganz?')
    : !m && el('button', { cls: 'pill', key: `m-${r.id}`, 'aria-label': `${r.name}: Kurzversion ${r.min} erledigt`, onclick: () => tick(x, d, 'min') }, `Kurz: ${r.min}`);
  const hint = [r.trigger, !m && d === S.today && L.missedLast(st(), r, S.today) && 'Letztes Mal ausgelassen. Heute zählt.'].filter(Boolean).join(' · ');
  return checkRow({ id: r.id, name: r.name, done: m, color: colorOf(r), pill, hint, onToggle: () => tick(x, d, m ? null : 'full'), onOpen: open && (() => routineSheet(r)) });
}
const dayName = (d) => (d === S.today ? 'Heute' : d === L.addDays(S.today, 1) ? 'Morgen' : fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }));
export function todoRow(t, { swipe = false } = {}) {
  const hint = [t.time && `${t.time} Uhr`, t.dur && P.say(t.dur), t.due && !t.done && (t.due < S.today ? `Frist war ${dayName(t.due)}` : `Frist: ${dayName(t.due)}`), t.step && !t.done && `Zuerst: ${t.step}`].filter(Boolean).join(' · ');
  return checkRow({
    id: t.id, name: t.text, done: t.done, color: t.goalId ? colorOf(t) : 'gray', hint, onOpen: () => todoSheet(t),
    onToggle: () => tick({ kind: 'todo', item: t }, S.today, !t.done), onSwipe: swipe && !t.done && (() => shift(t, L.addDays(S.today, 1), 'Auf morgen verschoben')),
  });
}
/** Nach links wischen. Dasselbe geht per Tippen im Blatt des To-dos. */
function swipeable(li, action) {
  let x0 = null, y0 = 0, dx = 0, id = null;
  li.classList.add('swipe');
  li.addEventListener('pointerdown', (e) => { if (e.isPrimary) { x0 = e.clientX; y0 = e.clientY; dx = 0; id = e.pointerId; } });
  li.addEventListener('pointermove', (e) => {
    if (x0 === null || e.pointerId !== id) return;
    const x = e.clientX - x0;
    if (!dx) {
      if (Math.abs(e.clientY - y0) > 10) { x0 = null; return; }
      if (x > -10) return;
      li.setPointerCapture(id);
    }
    dx = Math.min(-1, x);
    li.style.transform = `translateX(${dx}px)`;
    li.classList.toggle('ready', dx < -96);
  });
  const end = (e) => {
    if (x0 === null) return;
    x0 = null;
    li.style.transform = '';
    li.classList.remove('ready');
    if (e.type === 'pointerup' && dx < -96) action();
  };
  li.addEventListener('pointerup', end);
  li.addEventListener('pointercancel', end);
  li.addEventListener('click', (e) => { if (dx) { e.stopPropagation(); e.preventDefault(); dx = 0; } }, true);
}

/* ---------- Prioritäten, Verschieben, Hilfe ---------- */
/** Ruft apply(true) auf, wenn Platz ist oder eine andere Priorität ersetzt wurde, sonst apply(false). */
export function askPrio(d, exceptId, apply) {
  const full = L.prioOn(st(), d, exceptId);
  if (full.length < L.MAX_PRIO) return apply(true);
  choose('Drei Dinge sind schon wichtig', `Welche Priorität soll ${d === S.today ? 'heute' : `am ${fmt(d, { weekday: 'long' })}`} Platz machen?`,
    [...full.map((x) => [x.item.name ?? x.item.text, 'Bleibt auf der Liste, aber nicht mehr wichtig', () => { L.dropPrio(x, d); apply(true); }]), ['Nichts ersetzen', 'Der neue Eintrag ist dann nicht wichtig', () => apply(false)]]);
}
export function shift(t, date, text) {
  const go = (prio) => {
    const before = { date: t.date, prio: t.prio, moves: t.moves, done: t.done, at: t.at };
    L.moveTodo(t, date, S.today);
    t.prio = prio;
    commit();
    toast(text, () => { Object.assign(t, before); commit(); });
    if (L.wantsHelp(t)) helpSheet(t);
  };
  if (t.prio && date) askPrio(date, t.id, go);
  else go(t.prio);
}
export function removeTodo(t) {
  const i = st().todos.indexOf(t);
  st().todos = st().todos.filter((x) => x !== t);
  commit();
  toast('To-do gelöscht', () => { st().todos.splice(i, 0, t); commit(); });
}
function helpSheet(t) {
  t.asked = true;
  save();
  const ask = (title, label, value, use, extra = {}) => {
    const f = extra.minutes ? minutesField(label, value, 'z. B. 10') : field(label, value, extra.hint ?? '');
    const err = errorLine();
    sheet(title, [el('section', { cls: 'card' }, f.node), err], { cancel: true, action: 'Sichern', onAction: () => {
      const v = extra.minutes ? f.value() : f.input.value.trim();
      if (!v) { err.textContent = extra.minutes ? DUR_ERR : 'Bitte etwas eintragen.'; return false; }
      use(v);
      commit();
    } });
    f.input.focus();
  };
  const split = () => {
    const fs = [1, 2, 3].map((n) => field(`Teil ${n}`, '', n === 1 ? 'z. B. Unterlagen heraussuchen' : ''));
    const err = errorLine();
    sheet('Aufteilen', [el('p', { cls: 'lead' }, `Aus «${t.text}» werden kleinere Aufgaben.`), el('section', { cls: 'card' }, fs.map((f) => f.node)), err], { cancel: true, action: 'Ersetzen', onAction: () => {
      const parts = fs.map((f) => f.input.value.trim()).filter(Boolean);
      if (parts.length < 2) { err.textContent = 'Trage mindestens zwei Teile ein.'; return false; }
      const i = st().todos.indexOf(t);
      const fresh = parts.map((p) => L.newTodo(uid(), p, { date: t.date, goalId: t.goalId, due: t.due }));
      if (i >= 0) st().todos.splice(i, 1, ...fresh);
      commit();
      toast('Aufgeteilt', () => { st().todos = st().todos.filter((x) => !fresh.includes(x)); st().todos.splice(i, 0, t); commit(); });
    } });
  };
  choose('Was macht den Anfang schwierig?', `«${t.text}» hast du dreimal verschoben. Du kannst das auch einfach schliessen.`, [
    ['Es ist zu gross', 'In kleinere Aufgaben aufteilen', split],
    ['Ich weiss nicht, womit ich beginne', 'Einen ersten Schritt festlegen', () => ask('Erster Schritt', 'Womit fängst du an?', t.step, (v) => { t.step = v; }, { hint: 'z. B. Ordner öffnen' })],
    ['Es dauert zu lange', 'Eine kürzere Dauer vornehmen', () => ask('Kürzer', 'Dauer in Minuten', t.dur, (v) => { t.dur = v; }, { minutes: true })],
    ['Der Tag passt nicht', 'Einen besseren Tag wählen', () => todoSheet(t)],
    ['Es ist nicht mehr wichtig', 'To-do löschen, mit Rückfrage', () => choose('Wirklich löschen?', `«${t.text}» wird entfernt.`, [['Löschen', '', () => removeTodo(t)], ['Behalten', '', () => {}]])],
  ]);
}

/* ---------- Schnellerfassung ---------- */
const infoChips = (q) => [q.date && dayName(q.date), q.time && `${q.time} Uhr`, q.dur && P.say(q.dur), q.due && `Frist: ${dayName(q.due)}`, q.prio && 'Wichtig'].filter(Boolean);
export function addRow(key, label, day) {
  let plain = false;
  const input = el('input', { type: 'text', maxlength: 200, placeholder: label, 'aria-label': label, enterkeyhint: 'done', autocomplete: 'off', key });
  const hint = el('div', { cls: 'found', 'aria-live': 'polite' });
  const read = () => { const v = input.value.trim(); return plain ? { text: v, date: null, due: null, time: null, dur: null, prio: false, found: [] } : P.readQuick(v, S.today); };
  const draft = (q) => L.newTodo(uid(), q.text, { date: q.date ?? day, due: q.due, time: q.time, dur: q.dur });
  const clear = () => { input.value = ''; plain = false; show(); };
  const show = () => {
    const q = read();
    hint.replaceChildren(...(q.found.length ? [el('span', {}, q.text), ...infoChips(q).map((c) => el('b', {}, c)),
      el('button', { type: 'button', onclick: () => { const t = draft(q); t.prio = q.prio; todoSheet(t, clear); } }, 'Bearbeiten'), el('button', { type: 'button', onclick: () => { plain = true; show(); input.focus(); } }, 'Nur Text')] : []));
    // Die Vorschau darf nicht hinter der unteren Leiste verschwinden.
    if (q.found.length) hint.scrollIntoView({ block: 'nearest' });
  };
  const submit = (e) => {
    e.preventDefault();
    const q = read();
    if (!q.text) return input.focus();
    const t = draft(q);
    const put = (prio) => {
      t.prio = prio;
      st().todos.push(t);
      input.value = '';
      commit();
      if (t.date !== day) toast(t.date ? `Gespeichert für ${dayName(t.date)}` : 'Gespeichert');
      [...document.querySelectorAll(`[data-key="${key}"]`)].pop()?.focus();
    };
    if (q.prio) askPrio(t.date, t.id, put);
    else put(false);
  };
  input.addEventListener('input', () => { if (!input.value) plain = false; show(); });
  return el('li', { cls: 'row addrow' }, el('form', { cls: 'add', onsubmit: submit }, el('button', { cls: 'plus', 'aria-label': 'Hinzufügen' }, icon('plus')), input), hint);
}
/** Bearbeiten oder, wenn das To-do noch nicht in der Liste steht, neu anlegen. */
export function todoSheet(t, onSaved) {
  const isNew = !st().todos.includes(t);
  let date = t.date, prio = t.prio, goalId = t.goalId;
  const tomorrow = L.addDays(S.today, 1);
  const text = field('To-do', t.text), dur = minutesField('Dauer in Minuten', t.dur);
  const options = [[S.today, 'Heute'], [tomorrow, 'Morgen'], [null, 'Später']];
  const other = field('Datum', date, '', { type: 'date', min: S.today });
  const time = field('Uhrzeit', t.time, '', { type: 'time' }), due = field('Frist', t.due, '', { type: 'date' }), step = field('Erster kleiner Schritt', t.step, 'z. B. Unterlagen holen');
  const err = errorLine();
  const when = segment('Wann', options, date, (v) => { date = v; other.input.value = v ?? ''; });
  other.input.addEventListener('input', () => {
    err.textContent = '';
    date = other.input.value || null;
    options.forEach(([v], i) => when.children[i].setAttribute('aria-pressed', String(v === date)));
  });
  const more = el('details', { cls: 'more', open: !!(t.time || t.due || t.step || t.goalId) }, el('summary', {}, 'Weitere Angaben'), el('section', { cls: 'card' }, time.node, due.node, step.node),
    st().goals.length > 0 && [el('h2', {}, 'Gehört zu'), segment('Ziel', [...st().goals.map((g) => [g.id, g.name]), [null, 'Keinem Ziel']], goalId, (v) => { goalId = v; }, 'seg stack')]);
  const s = sheet(isNew ? 'Neues To-do' : 'To-do', [
    !isNew && !t.done && t.date === S.today && el('button', { cls: 'btn soft top', onclick: () => { s.close(); shift(t, tomorrow, 'Auf morgen verschoben'); } }, 'Auf morgen verschieben'),
    el('section', { cls: 'card' }, text.node, dur.node), err,
    el('h2', {}, 'Wann?'), when, el('section', { cls: 'card' }, other.node),
    el('section', { cls: 'card gap' }, toggle('Wichtig', 'Steht oben, höchstens drei pro Tag', prio, (v) => { prio = v; })), more,
    !isNew && el('button', { cls: 'btn soft', onclick: () => {
      if (st().templates.some((x) => x.text === t.text)) return toast('Diese Vorlage gibt es schon');
      st().templates.push({ id: uid(), text: t.text, dur: t.dur }); commit(); toast('Als Vorlage gesichert');
    } }, 'Als Vorlage sichern'),
    !isNew && deleteButton('To-do löschen', () => { s.close(); removeTodo(t); }),
  ], { cancel: true, action: 'Sichern', onAction: () => {
    const v = text.input.value.trim(), m = dur.value();
    const bad = !v ? 'Der Text fehlt.' : Number.isNaN(m) ? DUR_ERR : date && date !== t.date && date < S.today ? 'Wähle heute oder einen kommenden Tag.' : [other, time, due].some((f) => f.input.validity.badInput) ? 'Ein Datum oder eine Uhrzeit ist unvollständig.' : '';
    if (bad) { err.textContent = bad; err.scrollIntoView({ block: 'center' }); return false; }
    const put = (p) => {
      Object.assign(t, { text: v, dur: m, time: time.input.value || null, due: due.input.value || null, step: step.input.value.trim(), goalId, prio: p });
      if (isNew) { t.date = date; st().todos.push(t); }
      else L.moveTodo(t, date, S.today);
      commit();
      onSaved?.();
      if (L.wantsHelp(t)) helpSheet(t);
    };
    if (prio && date && !(t.prio && t.date === date && !isNew)) askPrio(date, t.id, put);
    else put(prio);
  } });
}
function templateSheet(day) {
  const s = sheet('Vorlagen', () => [
    st().templates.length > 0 && el('h2', {}, 'Deine Vorlagen'),
    st().templates.length > 0 && el('ul', { cls: 'card' }, st().templates.map((t) => el('li', { cls: 'row plain' }, el('button', { cls: 'name', onclick: () => use(t.text, t.dur) }, `${t.text}${t.dur ? ` · ${P.say(t.dur)}` : ''}`),
      el('button', { cls: 'mini', 'aria-label': `Vorlage ${t.text} löschen`, onclick: () => { st().templates = st().templates.filter((x) => x !== t); commit(); toast('Vorlage gelöscht', () => { st().templates.push(t); commit(); }); } }, icon('close'))))),
    el('h2', {}, 'Häufige Aufgaben'), el('div', { cls: 'chips' }, P.TASKS.map(([t, d]) => el('button', { onclick: () => use(t, d) }, `${t} · ${P.say(d)}`))),
    el('h2', {}, 'Ganze Abläufe'), el('section', { cls: 'card' }, P.FLOWS.map((f) => row(f.name, f.items.map((i) => i[0]).join(', '), () => { s.close(); flowTemplate(f); }))),
  ]);
  const use = (text, dur) => { const t = L.newTodo(uid(), text, { date: day, dur }); st().todos.push(t); commit(); toast(`«${text}» hinzugefügt`, () => { st().todos = st().todos.filter((x) => x !== t); commit(); }); };
}
export function flowTemplate(f) {
  const on = new Set(f.items.keys());
  const err = errorLine();
  sheet(f.name, [el('p', { cls: 'lead' }, 'Diese Routinen werden angelegt, jeden Tag und in dieser Reihenfolge. Du kannst danach alles ändern.'),
    el('section', { cls: 'card' }, f.items.map(([name, dur, trig], i) => toggle(name, [P.say(dur), trig].filter(Boolean).join(' · '), true, (v) => { if (v) on.add(i); else on.delete(i); }))), err], { cancel: true, action: 'Anlegen', onAction: () => {
    if (!on.size) { err.textContent = 'Wähle mindestens einen Schritt.'; return false; }
    const list = f.items.filter((_, i) => on.has(i)).map(([name, dur, trigger]) => L.newRoutine(uid(), name, S.today, { dur, trigger }));
    st().routines.push(...list);
    st().flows.push({ id: uid(), name: f.name, when: f.when, ids: list.map((r) => r.id) });
    commit();
    toast(`${f.name} angelegt`);
  } });
}

/* ---------- Planung ---------- */
const budget = () => st().day.budget ?? st().settings.budget;
export function planToday() {
  let picks = null;
  sheet('Tag planen', () => {
    const w = P.workload(st(), S.today, budget());
    picks ??= new Set(w.picks);
    const list = L.dayItems(st(), S.today).all.filter((x) => !x.done && x.kind === 'todo').map((x) => x.item);
    const swap = (t, n) => {
      const a = st().todos, i = a.indexOf(t), j = a.indexOf(list[list.indexOf(t) + n]);
      [a[i], a[j]] = [a[j], a[i]];
      commit();
    };
    const own = minutesField('Andere Zeit in Minuten', [60, 120, 180, 240, 360].includes(budget()) ? null : budget(), 'z. B. 90');
    own.input.addEventListener('change', () => { const v = own.value(); if (Number.isNaN(v)) return toast(DUR_ERR); st().day.budget = v; picks = null; commit(); });
    return [
      el('h2', {}, 'Wie viel Zeit hast du heute?'), segment('Verfügbare Zeit', [60, 120, 180, 240, 360].map((m) => [m, `${m / 60} Std.`]), budget(), (v) => { st().day.budget = v; picks = null; commit(); }),
      el('section', { cls: 'card gap' }, own.node),
      el('section', { cls: `card load ${w.over ? 'over' : ''}` }, el('div', {}, el('small', {}, 'Noch geplant'), el('b', {}, P.say(w.planned))), el('div', {}, el('small', {}, 'Verfügbar'), el('b', {}, budget() ? P.say(budget()) : 'offen'))),
      w.unknown > 0 && el('p', { cls: 'small' }, `${w.unknown} ${w.unknown === 1 ? 'Eintrag hat' : 'Einträge haben'} keine Dauer und ${w.unknown === 1 ? 'ist' : 'sind'} nicht mitgezählt.`),
      w.over > 0 && [el('p', { cls: 'lead warn' }, `Heute sind ${w.over} Minuten zu viel eingeplant.`),
        w.movable.length > 0 ? [el('h2', {}, 'Auf morgen verschieben?'), el('section', { cls: 'card' }, w.movable.map((t) => toggle(t.text, P.say(t.dur), picks.has(t.id), (v) => { if (v) picks.add(t.id); else picks.delete(t.id); }))),
          el('button', { cls: 'btn', onclick: () => {
            const go = w.movable.filter((t) => picks.has(t.id));
            if (!go.length) return toast('Wähle mindestens eine Aufgabe');
            const before = go.map((t) => [t, { date: t.date, moves: t.moves }]);
            go.forEach((t) => L.moveTodo(t, L.addDays(S.today, 1), S.today));
            picks = null;
            commit();
            toast(`${go.length} auf morgen verschoben`, () => { before.forEach(([t, b]) => Object.assign(t, b)); commit(); });
          } }, 'Auswahl verschieben')] : el('p', { cls: 'small' }, 'Es gibt keine passende Aufgabe zum Verschieben. Vielleicht hilft bei einer Routine die Kurzversion.')],
      list.length > 0 && [el('h2', {}, 'Reihenfolge und Prioritäten'), el('ul', { cls: 'card' }, list.map((t, i) => el('li', { cls: 'row plain' }, el('button', { cls: 'name', onclick: () => todoSheet(t) }, t.text),
        el('button', { cls: 'pill blue', key: `w-${t.id}`, 'aria-pressed': String(t.prio), 'aria-label': `${t.text} wichtig`, onclick: () => (t.prio ? (t.prio = false, commit()) : askPrio(S.today, t.id, (p) => { t.prio = p; commit(); })) }, 'Wichtig'),
        el('button', { cls: 'mini', key: `u-${t.id}`, 'aria-label': `${t.text} nach oben`, disabled: !i, onclick: () => swap(t, -1) }, icon('up')), el('button', { cls: 'mini', key: `o-${t.id}`, 'aria-label': `${t.text} nach unten`, disabled: i === list.length - 1, onclick: () => swap(t, 1) }, icon('down')))))],
    ];
  });
}
export function planTomorrow() {
  const d = L.addDays(S.today, 1);
  sheet(long(d), () => {
    const routines = L.dueRoutines(st(), d), waiting = L.later(st());
    return [
      el('h2', {}, 'To-dos für morgen'),
      el('ul', { cls: 'card' }, L.todosOn(st(), d).map((t) => el('li', { cls: 'row plain' }, el('button', { cls: 'name', onclick: () => todoSheet(t) }, t.text),
        el('button', { cls: 'pill blue', key: `p-${t.id}`, 'aria-pressed': String(t.prio), 'aria-label': `${t.text} wichtig`, onclick: () => (t.prio ? (t.prio = false, commit()) : askPrio(d, t.id, (p) => { t.prio = p; commit(); })) }, 'Wichtig'))), addRow('add-plan', 'To-do für morgen', d)),
      waiting.length > 0 && [el('h2', {}, 'Später'), el('ul', { cls: 'card' }, waiting.map((t) => el('li', { cls: 'row plain' }, el('button', { cls: 'name', onclick: () => todoSheet(t) }, t.text),
        el('button', { cls: 'link', key: `mv-${t.id}`, 'aria-label': `${t.text}: Morgen`, onclick: () => shift(t, d, 'Für morgen eingeplant') }, 'Morgen'))))],
      routines.length > 0 && [el('h2', {}, 'Routinen, die automatisch kommen'), el('ul', { cls: 'card' }, routines.map((r) => el('li', { cls: 'row plain' }, r.name)))],
    ];
  });
}

/* ---------- Notiz ---------- */
/** Speichert beim Tippen, ohne neu zu zeichnen, damit der Cursor bleibt. */
export function noteCard(d) {
  const f = field(d === S.today ? 'Was lief heute gut?' : 'Was lief gut?', st().notes[d] ?? '', 'Ein Satz genügt', { max: 300 });
  f.input.dataset.key = `note-${d}`;
  const star = el('button', { cls: 'mini star', key: `good-${d}`, 'aria-pressed': String(!!st().good[d]), 'aria-label': 'Als schönen Moment merken', onclick: () => {
    if (!st().notes[d]) return toast('Schreib zuerst einen Satz');
    if (st().good[d]) delete st().good[d]; else st().good[d] = true;
    commit();
  } }, icon('star'));
  f.input.addEventListener('input', () => {
    if (f.input.value.trim()) st().notes[d] = f.input.value;
    else { delete st().notes[d]; delete st().good[d]; star.setAttribute('aria-pressed', 'false'); }
    save();
  });
  f.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') f.input.blur(); });
  return el('section', { cls: 'card note-card' }, f.node, star);
}

/* ---------- Tageskarte ---------- */
function ring(done, total) {
  const C = 2 * Math.PI * 28, p = total ? done / total : 0;
  const val = svg('circle', { cx: 32, cy: 32, r: 28, class: 'val', 'stroke-dasharray': C, 'stroke-dashoffset': C * (1 - ui.ring) });
  if (p === 0) val.style.opacity = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => val.setAttribute('stroke-dashoffset', C * (1 - p))));
  ui.ring = p;
  return el('div', { cls: 'ringbox', role: 'img', 'aria-label': `${done} von ${total} erledigt` }, svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, svg('circle', { cx: 32, cy: 32, r: 28 }), val), el('span', { 'aria-hidden': 'true' }, p === 1 ? icon('check') : String(total - done)));
}
const suggestion = (skip = ui.skip) => P.suggest(st(), { today: S.today, now: nowTime(), free: st().day.free, energy: st().day.energy, skip });
export const nextSuggestion = () => { const s = suggestion([]); return s && !s.none ? s : null; };
export const startSuggestion = ({ x, variant }) => { ui.skip = []; startFocus({ kind: x.kind, id: x.item.id, variant: variant.v, label: variant.label, minutes: variant.dur ?? st().day.free }); };
function firstStep(x) {
  startFocus({ kind: x.kind, id: x.item.id, variant: 'full', label: x.item.step || 'Nur anfangen', minutes: Math.min(5, st().day.free ?? 5), step: true });
}
function heroCard(all) {
  const done = all.filter((x) => x.done).length, total = all.length, full = done === total;
  const fresh = full && ui.full === false;
  ui.full = full;
  const prio = all.filter((x) => x.prio && !x.done).length;
  const w = P.workload(st(), S.today, budget());
  const timer = timerInfo();
  const head = el('div', { cls: 'herohead' }, ring(done, total), el('div', {}, el('b', {}, `${done} von ${total} erledigt`), el('p', {}, full ? 'Alles geschafft.' : prio ? `${prio} wichtige ${prio === 1 ? 'Aufgabe' : 'Aufgaben'} offen` : `${total - done} noch offen`)));
  const wrap = (...kids) => el('section', { cls: `hero ${full && !timer ? 'full' : ''} ${fresh ? 'fresh' : ''}` }, sky(L.timeOfDay(new Date().getHours())), head, ...kids);
  const back = timer && el('div', { cls: 'now' }, el('small', {}, timer.flow ?? 'Im Fokus'), el('h2', {}, timer.label), el('p', { cls: 'live' }, timer.over ? 'Die Zeit ist um.' : timer.running ? `Noch ${timer.face}` : timer.face ? `Pausiert bei ${timer.face}` : 'Bereit'),
    el('div', { cls: 'gos' }, el('button', { cls: 'go', key: 'focus', onclick: openFocus }, 'Zurück zum Fokus')));
  if (timer) return wrap(back);
  if (full) return wrap(el('div', { cls: 'gos' }, el('button', { cls: 'go', onclick: () => { st().day.list = false; commit(); scrollTo(0, 0); } }, 'Feierabend ansehen')));
  const s = suggestion();
  if (s?.wrapped) ui.skip = [];
  const free = el('div', { cls: 'free', role: 'group', 'aria-label': 'Ich habe gerade so viele Minuten' }, el('span', {}, 'Ich habe gerade …'), [5, 15, 30, 60].map((m) => el('button', { key: `free-${m}`, 'aria-pressed': String(st().day.free === m), 'aria-label': `${m} Minuten`, onclick: () => { st().day.free = st().day.free === m ? null : m; ui.skip = []; commit(); } }, `${m} Min.`)));
  const other = s && s.count > 1 && el('button', { cls: 'ghost', key: 'other', onclick: () => { ui.skip = s.wrapped ? [s.x.item.id] : [...ui.skip, s.x.item.id]; commit(); } }, 'Andere Aufgabe');
  const now = !s ? el('div', { cls: 'now' }, el('h2', {}, 'Gerade ist nichts dran'), el('p', {}, 'Dein nächster Termin kommt später.'))
    : s.none ? el('div', { cls: 'now' }, el('small', {}, `In ${st().day.free} Minuten passt nichts ganz`), el('h2', {}, s.x.item.step || s.x.item.name || s.x.item.text), el('p', {}, 'Fang fünf Minuten an. Die Aufgabe bleibt danach offen.'),
      el('div', { cls: 'gos' }, el('button', { cls: 'go', key: 'focus', onclick: () => firstStep(s.x) }, 'Nur anfangen'), el('button', { cls: 'ghost', onclick: () => { st().day.free = [15, 30, 60].find((m) => m > st().day.free) ?? null; commit(); } }, 'Mehr Zeit')))
      : el('div', { cls: 'now' }, el('small', {}, s.variant.v === 'min' ? `Jetzt kurz: ${s.x.item.name}` : 'Jetzt'), el('h2', {}, s.variant.label), el('p', {}, s.why),
        el('div', { cls: 'gos' }, el('button', { cls: 'go', key: 'focus', onclick: () => startSuggestion(s) }, s.variant.dur ? `${P.say(s.variant.dur)} starten` : 'Starten'), other));
  return wrap(now, free, el('button', { cls: `foot ${w.over ? 'over' : ''}`, key: 'plan', onclick: planToday },
    w.over ? `Heute sind ${w.over} Minuten zu viel eingeplant` : `Heute noch offen · ${w.planned ? `${P.say(w.planned)} geplant` : 'ohne Dauer'}${budget() ? ` · ${P.say(budget())} verfügbar` : ''}`, icon('right')));
}

/* ---------- Ansicht ---------- */
const ENERGY = { low: 'Wenig Energie', normal: 'Normal', high: 'Viel Energie' };
function energyRow() {
  const set = (v) => { st().day.energy = v; ui.skip = []; commit(); };
  return el('section', { cls: 'energy', role: 'group', 'aria-label': 'Wie viel Energie hast du heute?' }, el('span', {}, 'Energie heute?'),
    [['low', 'Wenig'], ['normal', 'Normal'], ['high', 'Viel']].map(([v, t]) => el('button', { onclick: () => set(v) }, t)), el('button', { cls: 'mini', 'aria-label': 'Heute überspringen', onclick: () => set('skip') }, icon('close')));
}
function greeting() {
  const time = L.timeOfDay(new Date().getHours());
  const e = st().day.energy;
  return el('header', {}, el('div', {}, el('p', {}, long(S.today)), el('h1', {}, `${{ morning: 'Guten Morgen', day: 'Guten Tag', evening: 'Guten Abend', night: 'Guten Abend' }[time]}${st().settings.name ? `, ${st().settings.name}` : ''}`)),
    st().settings.energy && e && el('button', { cls: 'tag', key: 'energy', 'aria-label': `Energie: ${ENERGY[e] ?? 'nicht gewählt'}. Ändern`, onclick: () => { st().day.energy = null; commit(); } }, ENERGY[e] ?? 'Energie'));
}
function oldCard() {
  const old = L.overdue(st(), S.today);
  if (!old.length) return null;
  return el('section', { cls: 'card over' }, el('p', {}, `Noch offen von früher${old.length > 3 ? ` · ${old.length}` : ''}`),
    el('ul', {}, old.slice(0, 3).map((t) => el('li', {}, t.text, el('div', { cls: 'acts' },
      el('button', { 'aria-label': `${t.text}: heute`, onclick: () => shift(t, S.today, 'Für heute übernommen') }, 'Heute'),
      el('button', { 'aria-label': `${t.text}: anderer Tag`, onclick: () => todoSheet(t) }, 'Anderer Tag'),
      el('button', { cls: 'del', 'aria-label': `${t.text}: löschen`, onclick: () => removeTodo(t) }, 'Löschen'))))),
    old.length > 3 && el('button', { cls: 'link center', onclick: () => {
      const before = old.map((t) => [t, { date: t.date, moves: t.moves }]);
      old.forEach((t) => { t.date = null; });
      commit();
      toast('Alles liegt jetzt unter «Später» bei «Morgen planen»', () => { before.forEach(([t, b]) => Object.assign(t, b)); commit(); });
    } }, `Alle ${old.length} unter «Später» ablegen`));
}
function flowRows() {
  const time = L.timeOfDay(new Date().getHours());
  const fits = (f) => !f.when || (f.when === 'morning' ? time === 'morning' : time === 'evening' || time === 'night');
  const list = st().flows.map((f) => ({ f, open: P.flowOpen(st(), f, S.today) })).filter((x) => x.open.length && fits(x.f));
  return list.length > 0 && el('section', { cls: 'card flows' }, list.map(({ f, open }) => {
    const m = open.reduce((a, r) => a + (L.fullDur(r) ?? 0), 0);
    return el('button', { cls: 'rt', key: `flow-${f.id}`, onclick: () => startFlow(f, open) }, icon('flow'), el('span', {}, f.name, el('small', {}, `${open.length} ${open.length === 1 ? 'Schritt' : 'Schritte'}${m ? ` · ${P.say(m)}` : ''}`)), el('b', {}, 'Starten'));
  }));
}
/** Höchstens eine zusätzliche Karte, damit die Liste ruhig bleibt. */
function extraCard() {
  const set = st().settings, week = L.monday(S.today);
  const review = set.reviews && reviewOffer();
  if (review) return review;
  if (set.challenges && L.weekday(S.today) <= 3 && !st().challenges[week]) {
    const ideas = X.challengeIdeas(st(), S.today);
    if (ideas.length) return challengeOffer(ideas, week);
  }
  if (set.memories) {
    const old = Object.keys(st().good).filter((d) => st().good[d] && st().notes[d] && d < L.addDays(S.today, -6)).sort();
    const n = +S.today.slice(8) + +S.today.slice(5, 7) * 31;
    if (old.length && n % 3 === 0) { const d = old[n % old.length]; return el('section', { cls: 'card quiet' }, el('small', {}, `Ein schöner Moment vom ${fmt(d, { day: 'numeric', month: 'long' })}`), el('p', {}, st().notes[d])); }
  }
  return null;
}
let ideaNo = 0;
export function challengeOffer(ideas, week) {
  const c = ideas[ideaNo % ideas.length];
  const set = (status) => { st().challenges[week] = { ...c, status }; commit(); };
  return el('section', { cls: 'card quiet' }, el('small', {}, 'Challenge für diese Woche, wenn du magst'), el('p', {}, c.text),
    el('div', { cls: 'acts' }, el('button', { onclick: () => set('active') }, 'Annehmen'), ideas.length > 1 && el('button', { onclick: () => { ideaNo++; commit(); } }, 'Andere'), el('button', { onclick: () => set('skipped') }, 'Auslassen')));
}
const lastActive = () => [...Object.keys(st().log), ...st().todos.map((t) => t.done).filter(Boolean)].sort().at(-1);

function dayDone(all) {
  const today = st().goals.map((g) => ({ g, on: st().routines.some((r) => L.goalOn(r, S.today) === g.id && L.mark(st(), S.today, r.id)) })).filter((x) => x.on);
  const trip = st().settings.journeys && (today.find((x) => x.g.journey)?.g ?? null);
  const j = trip && X.journeyOf(st(), trip);
  const ms = X.timeMs(st(), (x) => x.day === S.today);
  ui.full = true;
  ui.ring = 1;
  return [
    greeting(),
    el('section', { cls: 'hero full rest' }, sky(L.timeOfDay(new Date().getHours())), el('span', { cls: 'big' }, icon('check')), el('h2', {}, 'Fertig für heute.'),
      el('p', {}, `${all.length === 1 ? 'Eine Sache ist' : `${all.length} Dinge sind`} erledigt${ms >= 60000 ? `, davon ${P.say(Math.round(ms / 60000))} im Fokus` : ''}. Du kannst das Handy weglegen.`)),
    trip && el('section', { cls: 'card tripline' }, scene(trip.journey.motif, j.days, { place: trip.journey.place }), el('p', {}, el('b', {}, trip.name), j.next ? `Aktiver Tag ${j.days}, noch ${j.left} bis «${TRIPS[trip.journey.motif].steps[j.stage]}».` : `Aktiver Tag ${j.days}. Die Reise ist geschafft.`)),
    noteCard(S.today),
    el('button', { cls: 'btn', onclick: planTomorrow }, 'Morgen planen'),
    el('div', { cls: 'two' }, el('button', { cls: 'btn soft', onclick: () => { st().day.list = true; commit(); } }, 'Liste ansehen'), el('button', { cls: 'btn soft', onclick: () => { st().day.list = true; commit(); document.querySelector('[data-key="add-today"]')?.focus(); } }, 'Etwas ergänzen')),
    extraCard(),
  ];
}
export function viewToday() {
  const { all, main, rest } = L.dayItems(st(), S.today);
  const done = all.filter((x) => x.done).length;
  const nothing = !st().goals.length && !L.active(st()).length && !st().todos.length;
  if (all.length && done === all.length && !st().day.list && !timerInfo() && !L.overdue(st(), S.today).length) return dayDone(all);
  const last = lastActive();
  const away = last && last < L.addDays(S.today, -7);
  const line = (x) => (x.kind === 'routine' ? routineRow(x.item, S.today) : todoRow(x.item, { swipe: true }));
  const evening = ['evening', 'night'].includes(L.timeOfDay(new Date().getHours()));
  const empty = !all.length && !nothing;
  return [
    greeting(),
    all.length > done && st().settings.energy && !st().day.energy && energyRow(),
    away && el('section', { cls: 'card quiet' }, el('p', {}, 'Schön, bist du wieder da. Alles ist noch hier. Fang einfach mit einer kleinen Sache an.')),
    all.length > 0 && heroCard(all),
    empty && el('section', { cls: 'hero rest' }, sky(L.timeOfDay(new Date().getHours())), el('h2', {}, L.dayState(st(), S.today) === 'paused' ? 'Heute ist Pause.' : 'Heute ist frei.'), el('p', {}, L.dayState(st(), S.today) === 'paused' ? 'Deine Routinen ruhen. Das unterbricht keine Serie.' : 'Nichts ist geplant. Geniesse den Tag oder ergänze unten etwas.')),
    nothing && el('section', { cls: 'card calm intro' }, el('b', {}, 'Womit fängst du an?'), el('p', {}, 'Ein Ziel und eine kleine Routine reichen für den Anfang.'), el('button', { cls: 'btn', onclick: () => goalSheet() }, 'Erstes Ziel anlegen')),
    oldCard(), flowRows(),
    main.length > 0 && el('ul', { cls: 'card main', 'aria-label': 'Wichtig' }, main.map(line)),
    main.length > 0 && el('h2', {}, 'Sonst noch'), nothing && el('h2', {}, 'Oder einfach ein To-do'),
    el('ul', { cls: 'card' }, rest.map(line), addRow('add-today', 'Neues To-do', S.today)),
    el('div', { cls: 'links' }, el('button', { cls: 'link', onclick: () => templateSheet(S.today) }, 'Vorlagen'), !nothing && el('button', { cls: 'link', onclick: planTomorrow }, 'Morgen planen')),
    !nothing && (evening || st().notes[S.today] || (all.length > 0 && done === all.length)) && noteCard(S.today),
    extraCard(),
  ];
}
