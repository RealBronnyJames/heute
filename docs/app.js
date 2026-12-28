import * as L from './logic.js';

const KEY = 'heute.v1';
const $ = (s) => document.querySelector(s);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('');
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const DAYNAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const fmt = (d, o) => new Intl.DateTimeFormat('de-CH', { ...o, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));

/* ---------- DOM-Helfer: Texte landen immer als Text im DOM, nie als HTML ---------- */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'key') n.dataset.key = v;
    else n.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
}
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7',
  today: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.3l2.8 2.8L16 9.6',
  goals: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 12v.01',
  cal: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M4 10h16M8 3v4M16 3v4',
  sliders: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
};
function svg(tag, attrs) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}
function icon(name) {
  const s = svg('svg', { viewBox: '0 0 24 24', class: 'ic', 'aria-hidden': 'true' });
  s.append(svg('path', { d: PATHS[name] }));
  return s;
}

/* ---------- Zustand ---------- */
let state = load();
let today = L.isoDay(new Date());
let tab = 'today';
let month = today.slice(0, 7);
let popId = null;
let ringFrom = 0;

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    return raw ? L.parseState(JSON.parse(raw)) : L.emptyState();
  } catch {
    // Unlesbare Daten nicht verlieren, sondern beiseitelegen.
    try { if (raw) localStorage.setItem(`${KEY}.defekt`, raw); } catch { /* Speicher gesperrt */ }
    setTimeout(() => toast('Gespeicherte Daten waren nicht lesbar. Eine Kopie wurde aufbewahrt.'), 300);
    return L.emptyState();
  }
}
function commit() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Speichern nicht möglich. Bitte Speicherplatz prüfen.'); }
  render();
}
let toastTimer;
function toast(text) {
  const t = $('#toast');
  // Liegt ein Blatt offen, muss die Meldung darin stehen, sonst wäre sie verdeckt.
  ([...document.querySelectorAll('dialog[open]')].pop() ?? document.body).append(t);
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}
const colorOf = (r) => state.goals.find((g) => g.id === r.goalId)?.color ?? 'blue';

/* ---------- Bausteine ---------- */
function checkRow({ id, name, done, color, min, hint, onToggle, onOpen, onMin }) {
  return el('li', { cls: `row ${color} ${done ? 'done' : ''} ${popId === id ? 'pop' : ''}` },
    el('button', { cls: 'check', key: `c-${id}`, 'aria-pressed': String(!!done), 'aria-label': `${name} erledigt`, onclick: onToggle },
      el('i', {}, icon('check'))),
    el('div', { cls: 'body' },
      onOpen ? el('button', { cls: 'name', key: `n-${id}`, onclick: onOpen }, name) : el('span', { cls: 'name' }, name),
      hint && !done && el('p', { cls: 'hint' }, hint),
      min && done !== 'full' && el('button', { cls: 'pill', key: `m-${id}`, 'aria-pressed': String(done === 'min'), onclick: onMin }, `Minimal: ${min}`)));
}
function toggled(id, on) {
  popId = on ? id : null;
  if (on) navigator.vibrate?.(10);
  commit();
  popId = null;
}
function routineRow(r, d, { open = true } = {}) {
  const m = L.mark(state, d, r.id);
  const set = (v) => { L.setMark(state, d, r.id, v); toggled(r.id, !!v); };
  return checkRow({
    id: r.id, name: r.name, done: m, color: colorOf(r), min: r.min,
    hint: d === today && L.missedLast(state, r, today) && 'Letztes Mal ausgelassen. Heute zählt.',
    onToggle: () => set(m ? null : 'full'), onMin: () => set(m === 'min' ? null : 'min'),
    onOpen: open && (() => routineSheet(r)),
  });
}
function todoRow(t, opts = {}) {
  return checkRow({
    id: t.id, name: t.text, done: t.done, color: 'gray',
    onToggle: () => { t.done = t.done ? null : today; toggled(t.id, !!t.done); },
    onOpen: opts.open === false ? null : () => todoSheet(t),
  });
}
const itemRow = (x) => (x.kind === 'routine' ? routineRow(x.item, today) : todoRow(x.item));
function addRow(key, label, onAdd) {
  const input = el('input', { type: 'text', maxlength: 200, placeholder: label, 'aria-label': label, enterkeyhint: 'done', autocomplete: 'off', key });
  const submit = (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!v) return input.focus();
    input.value = '';
    onAdd(v);
    document.querySelector(`[data-key="${key}"]`)?.focus();
  };
  return el('li', { cls: 'row' }, el('form', { cls: 'add', onsubmit: submit },
    el('button', { cls: 'plus', 'aria-label': 'Hinzufügen' }, icon('plus')), input));
}
const newTodo = (text, date) => state.todos.push({ id: uid(), text, prio: false, date, done: null });

function ring(done, total) {
  const C = 2 * Math.PI * 28;
  const p = total ? done / total : 0;
  const s = svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' });
  const val = svg('circle', { cx: 32, cy: 32, r: 28, class: 'val', 'stroke-dasharray': C, 'stroke-dashoffset': C * (1 - ringFrom) });
  s.append(svg('circle', { cx: 32, cy: 32, r: 28 }), val);
  if (p === 0) val.style.opacity = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => val.setAttribute('stroke-dashoffset', C * (1 - p))));
  ringFrom = p;
  return el('div', { cls: `ringbox ${p === 1 ? 'full' : ''}`, role: 'img', 'aria-label': `${done} von ${total} erledigt` },
    s, el('span', { 'aria-hidden': 'true' }, p === 1 ? icon('check') : String(total - done)));
}

/* ---------- Ansichten ---------- */
function viewToday() {
  const { all, main, rest } = L.dayItems(state, today);
  const done = all.filter((x) => x.done).length;
  const old = L.overdue(state, today);
  const fresh = !state.goals.length && !L.active(state).length && !state.todos.length;
  const add = addRow('add-today', 'Neues To-do', (v) => { newTodo(v, today); commit(); });
  return [
    el('header', {}, el('div', {}, el('p', {}, fmt(today, { weekday: 'long', day: 'numeric', month: 'long' })), el('h1', {}, 'Heute')),
      all.length > 0 && ring(done, all.length)),
    old.length > 0 && el('section', { cls: 'card over' }, el('p', {}, 'Noch offen von früher'),
      el('ul', {}, old.map((t) => el('li', {}, t.text, el('div', { cls: 'acts' },
        el('button', { 'aria-label': `${t.text}: heute`, onclick: () => { t.date = today; commit(); } }, 'Heute'),
        el('button', { 'aria-label': `${t.text}: später`, onclick: () => { t.date = null; commit(); } }, 'Später'),
        el('button', { cls: 'del', 'aria-label': `${t.text}: löschen`, onclick: () => { state.todos = state.todos.filter((x) => x !== t); commit(); } }, 'Löschen')))))),
    fresh && el('section', { cls: 'card calm intro' }, el('b', {}, 'Womit fängst du an?'),
      el('p', {}, 'Ein Ziel und eine kleine Routine reichen für den Anfang.'),
      el('button', { cls: 'btn', onclick: () => goalSheet() }, 'Erstes Ziel anlegen')),
    main.length > 0 && el('ul', { cls: 'card main', 'aria-label': 'Wichtig' }, main.map(itemRow)),
    main.length > 0 && el('h2', {}, 'Sonst noch'),
    fresh && el('h2', {}, 'Oder einfach ein To-do'),
    el('ul', { cls: 'card' }, rest.map(itemRow), add),
    all.length > 0 && done === all.length && el('section', { cls: 'calm' }, el('b', {}, 'Fertig für heute.'), el('p', {}, 'Du kannst das Handy weglegen.')),
    !fresh && el('button', { cls: 'link center', onclick: planSheet }, 'Morgen planen'),
  ];
}
const daysText = (days) => (days.length === 7 ? 'Täglich' : String(days) === '1,2,3,4,5' ? 'Mo bis Fr' : days.map((d) => DAYS[d - 1]).join(', '));
function routineLine(r) {
  const dots = [6, 5, 4, 3, 2, 1, 0].map((i) => {
    const d = L.addDays(today, -i);
    return L.isDue(r, d) ? (L.mark(state, d, r.id) ? 'on' : 'open') : 'off';
  });
  const due = dots.filter((x) => x !== 'off').length;
  const on = dots.filter((x) => x === 'on').length;
  return el('button', { cls: `rt ${colorOf(r)}`, key: `r-${r.id}`, onclick: () => routineSheet(r) },
    el('span', {}, r.name, el('small', {}, daysText(L.currentDays(r)))),
    el('span', { cls: 'dots', role: 'img', 'aria-label': `Letzte 7 Tage: ${on} von ${due} geschafft` }, dots.map((c) => el('i', { cls: c }))));
}
function viewGoals() {
  const loose = L.active(state).filter((r) => !r.goalId);
  return [
    el('header', {}, el('div', {}, el('p', {}, 'Wofür du es tust'), el('h1', {}, 'Ziele'))),
    state.goals.map((g) => el('section', { cls: `card goal ${g.color}` },
      el('button', { cls: 'top', key: `g-${g.id}`, onclick: () => goalSheet(g) }, el('span', { cls: 'badge' }, icon('goals')),
        el('span', {}, el('h3', {}, g.name), g.why && el('p', {}, g.why))),
      L.active(state).filter((r) => r.goalId === g.id).map(routineLine),
      el('button', { cls: 'rt add2', 'aria-label': `Routine für ${g.name}`, onclick: () => routineSheet(null, g.id) }, icon('plus'), 'Routine'))),
    state.goals.length < L.MAX_GOALS
      ? el('button', { cls: 'btn soft', onclick: () => goalSheet() }, state.goals.length ? 'Weiteres Ziel' : 'Erstes Ziel anlegen')
      : el('p', { cls: 'note' }, 'Drei Ziele sind genug. So bleibt der Fokus.'),
    el('h2', {}, 'Routinen ohne Ziel'),
    el('section', { cls: 'card' }, loose.map(routineLine), el('button', { cls: 'rt add2', onclick: () => routineSheet(null, null) }, icon('plus'), 'Routine')),
  ];
}
function shiftMonth(m, n) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1, 12)).toISOString().slice(0, 7);
}
function viewCalendar() {
  const first = `${month}-01`;
  const count = +L.addDays(`${shiftMonth(month, 1)}-01`, -1).slice(8);
  const STATE = { none: 'nichts geplant', full: 'alles geschafft', part: 'teilweise geschafft', miss: 'ausgelassen' };
  const cells = Array.from({ length: count }, (_, i) => {
    const d = L.addDays(first, i);
    const st = d > today ? 'none' : L.dayState(state, d);
    const shown = d === today && st === 'miss' ? 'none' : st;
    const open = d < today ? 0 : L.todosOn(state, d).filter((t) => !t.done).length;
    const label = d > today ? '' : d === today && st === 'miss' ? ', noch offen' : `, ${STATE[st]}`;
    return el('button', {
      cls: `day ${shown} ${d === today ? 'today' : ''} ${open ? 'has' : ''}`, key: `d-${d}`,
      disabled: d < today && st === 'none' && !state.todos.some((t) => t.done === d),
      'aria-label': `${fmt(d, { day: 'numeric', month: 'long' })}${label}${open ? `, ${open} To-do${open > 1 ? 's' : ''} offen` : ''}`, onclick: () => daySheet(d),
    }, el('i', {}, String(i + 1)));
  });
  if (cells.length) cells[0].style.gridColumnStart = L.weekday(first);
  return [
    el('header', {}, el('div', {}, el('p', {}, 'Planen und zurückblicken'), el('h1', {}, 'Kalender')),
      el('button', { cls: 'round', 'aria-label': 'Einstellungen', key: 'settings', onclick: settingsSheet }, icon('sliders'))),
    el('section', { cls: 'card cal' },
      el('div', { cls: 'calhead' },
        el('button', { 'aria-label': 'Voriger Monat', key: 'prev', onclick: () => { month = shiftMonth(month, -1); render(); } }, icon('left')),
        el('span', { 'aria-live': 'polite' }, fmt(first, { month: 'long', year: 'numeric' })),
        el('button', { 'aria-label': 'Nächster Monat', key: 'next', onclick: () => { month = shiftMonth(month, 1); render(); } }, icon('right'))),
      el('div', { cls: 'grid' }, DAYS.map((d) => el('small', { 'aria-hidden': 'true' }, d)), cells),
      el('div', { cls: 'legend' }, el('span', {}, el('i', { cls: 'f' }), 'Alles geschafft'), el('span', {}, el('i'), 'Teilweise'), el('span', {}, el('i', { cls: 't' }), 'To-do'))),
    el('p', { cls: 'note' }, 'Tippe auf heute oder einen kommenden Tag, um ein To-do einzutragen.'),
  ];
}
const TABS = [['today', 'Heute', 'today', viewToday], ['goals', 'Ziele', 'goals', viewGoals], ['calendar', 'Kalender', 'cal', viewCalendar]];

let refreshSheet = null;
function render() {
  const key = document.activeElement?.dataset?.key;
  $('#main').replaceChildren(...TABS.find((t) => t[0] === tab)[3]().flat().filter(Boolean));
  $('#tabs').replaceChildren(...TABS.map(([id, label, ic]) => el('button', {
    key: `tab-${id}`, 'aria-current': tab === id && 'page',
    onclick: () => {
      if (tab !== id) { tab = id; ringFrom = 0; month = today.slice(0, 7); enter(); }
      render(); scrollTo(0, 0);
    },
  }, icon(ic), label)));
  refreshSheet?.();
  if (key) [...document.querySelectorAll(`[data-key="${CSS.escape(key)}"]`)].pop()?.focus({ preventScroll: true });
}
function enter() {
  const m = $('#main');
  m.classList.remove('enter');
  void m.offsetWidth;
  m.classList.add('enter');
}

/* ---------- Blätter von unten ---------- */
function sheet(title, content, { action = 'Fertig', onAction, cancel = false } = {}) {
  const outer = refreshSheet;
  const close = () => {
    if (dlg.classList.contains('closing')) return;
    dlg.classList.add('closing');
    setTimeout(() => dlg.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 230);
  };
  const bar = el('div', { cls: 'bar' }, cancel ? el('button', { type: 'button', onclick: close }, 'Abbrechen') : el('span'),
    el('h2', {}, title), el('button', { type: 'button', onclick: () => (onAction ? onAction() !== false && close() : close()) }, action));
  const dlg = el('dialog', { 'aria-label': title }, bar, el('div', { cls: 'scroll' }, content));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('close', () => { document.body.append($('#toast')); dlg.remove(); refreshSheet = outer; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && e.clientY < dlg.getBoundingClientRect().top) close(); });
  let y0 = null;
  bar.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) { y0 = e.clientY; bar.setPointerCapture(e.pointerId); } });
  bar.addEventListener('pointermove', (e) => { if (y0 !== null) dlg.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const end = (e) => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    dlg.style.transform = '';
    if (e.type === 'pointerup' && dy > 90) close();
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, close };
}
let fieldNo = 0;
function field(label, value, placeholder, max = 200) {
  const id = `f${++fieldNo}`;
  const input = el('input', { id, type: 'text', value, placeholder, maxlength: max, autocomplete: 'off' });
  return { input, node: el('div', { cls: 'field' }, el('label', { for: id }, label), input) };
}
function toggle(label, sub, value, onChange) {
  const b = el('button', { type: 'button', cls: 'switch', role: 'switch', 'aria-checked': String(value), onclick: () => {
    const next = b.getAttribute('aria-checked') !== 'true';
    if (onChange(next) !== false) b.setAttribute('aria-checked', String(next));
  } }, el('span', {}, label, el('small', {}, sub)), el('i'));
  return b;
}
function segment(label, options, value, onChange, cls = 'seg') {
  const box = el('div', { cls, role: 'group', 'aria-label': label });
  box.append(...options.map(([v, text]) => el('button', { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    onChange(v);
  } }, text)));
  return box;
}
/** Löschen braucht zwei Tipps. */
function deleteButton(text, onDelete) {
  let armed = false;
  return el('button', { type: 'button', cls: 'btn danger', onclick: (e) => {
    if (armed) return onDelete();
    armed = true;
    e.currentTarget.textContent = 'Wirklich löschen?';
  } }, text);
}
const errorLine = () => el('p', { cls: 'err', role: 'alert' });

function goalSheet(g) {
  const name = field('Ziel', g?.name ?? '', 'z. B. Fit werden', 80);
  const why = field('Warum ist es dir wichtig?', g?.why ?? '', 'z. B. Mehr Energie im Alltag');
  const err = errorLine();
  const s = sheet(g ? 'Ziel bearbeiten' : 'Neues Ziel', [
    el('section', { cls: 'card' }, name.node, why.node), err,
    g && deleteButton('Ziel löschen', () => { L.removeGoal(state, g.id); commit(); s.close(); }),
    g && el('p', { cls: 'small' }, 'Die Routinen dieses Ziels bleiben bestehen.'),
  ].filter(Boolean), { cancel: true, action: 'Sichern', onAction: () => {
    const v = name.input.value.trim();
    if (!v) { err.textContent = 'Gib deinem Ziel einen Namen.'; name.input.focus(); return false; }
    if (g) Object.assign(g, { name: v, why: why.input.value.trim() });
    else {
      state.goals.push({ id: uid(), name: v, why: why.input.value.trim(), color: L.freeColor(state) });
      tab = 'goals';
    }
    commit();
  } });
  if (!g) name.input.focus();
}
function routineSheet(r, goalId = null) {
  let goal = r ? r.goalId : goalId;
  let prio = r?.prio ?? false;
  const days = new Set(r ? L.currentDays(r) : [1, 2, 3, 4, 5, 6, 7]);
  const name = field('Routine', r?.name ?? '', 'z. B. 20 Min. Training', 120);
  const min = field('Minimalversion für schlechte Tage', r?.min ?? '', 'z. B. 5 Min.', 80);
  const err = errorLine();
  const picker = el('div', { cls: 'days', role: 'group', 'aria-label': 'Wochentage' }, DAYS.map((d, i) => el('button', {
    type: 'button', 'aria-label': DAYNAMES[i], 'aria-pressed': String(days.has(i + 1)), onclick: (e) => {
      if (!days.delete(i + 1)) days.add(i + 1);
      e.currentTarget.setAttribute('aria-pressed', String(days.has(i + 1)));
    } }, d)));
  const s = sheet(r ? 'Routine bearbeiten' : 'Neue Routine', [
    el('section', { cls: 'card' }, name.node, min.node), err,
    el('h2', {}, 'An welchen Tagen?'), picker,
    ...(state.goals.length ? [el('h2', {}, 'Gehört zu'), segment('Ziel', [...state.goals.map((g) => [g.id, g.name]), [null, 'Keins']], goal, (v) => { goal = v; }, 'seg stack')] : []),
    el('section', { cls: 'card' }, toggle('Wichtig', 'Steht oben, höchstens drei pro Tag', prio, (v) => { prio = v; })),
    ...(r ? [deleteButton('Routine löschen', () => { L.removeRoutine(state, r.id, today); commit(); s.close(); }), el('p', { cls: 'small' }, 'Vergangene Tage bleiben im Kalender erhalten.')] : []),
  ], { cancel: true, action: 'Sichern', onAction: () => {
    const v = name.input.value.trim();
    const list = [...days].sort();
    if (!v) { err.textContent = 'Gib deiner Routine einen Namen.'; name.input.focus(); return false; }
    if (!list.length) { err.textContent = 'Wähle mindestens einen Tag.'; return false; }
    if (prio && !L.canPrioRoutine(state, list, r?.id)) { err.textContent = 'An einem dieser Tage sind schon drei Routinen wichtig.'; return false; }
    const data = { name: v, min: min.input.value.trim(), goalId: goal, prio };
    if (r) { Object.assign(r, data); L.setDays(r, list, today); }
    else state.routines.push({ id: uid(), ...data, ended: null, plan: [{ from: today, days: list }] });
    commit();
  } });
  if (!r) name.input.focus();
}
function todoSheet(t) {
  let date = t.date;
  let prio = t.prio;
  const tomorrow = L.addDays(today, 1);
  const text = field('To-do', t.text, '');
  const options = [[today, 'Heute'], [tomorrow, 'Morgen'], [null, 'Später']];
  const other = field('Datum', '', '');
  other.input.type = 'date';
  other.input.min = today;
  other.input.value = date ?? '';
  const when = segment('Wann', options, date, (v) => { date = v; other.input.value = v ?? ''; });
  other.input.addEventListener('input', () => {
    err.textContent = '';
    date = other.input.value || null;
    options.forEach(([v], i) => when.children[i].setAttribute('aria-pressed', String(v === date)));
  });
  const err = errorLine();
  const s = sheet('To-do', [
    el('section', { cls: 'card' }, text.node), err,
    el('h2', {}, 'Wann?'), when, el('section', { cls: 'card' }, other.node),
    el('h2', {}, 'Priorität'), el('section', { cls: 'card' }, toggle('Wichtig', 'Steht oben, höchstens drei pro Tag', prio, (v) => { prio = v; })),
    deleteButton('To-do löschen', () => { state.todos = state.todos.filter((x) => x !== t); commit(); s.close(); }),
  ], { cancel: true, action: 'Sichern', onAction: () => {
    const v = text.input.value.trim();
    if (!v) { err.textContent = 'Der Text fehlt.'; return false; }
    if (date && date !== t.date && date < today) { err.textContent = 'Wähle heute oder einen kommenden Tag.'; return false; }
    if (prio && !L.canPrioTodo(state, date, t.id)) { err.textContent = 'An diesem Tag sind schon drei Dinge wichtig.'; return false; }
    if (date !== t.date) t.done = null;
    Object.assign(t, { text: v, date, prio });
    commit();
  } });
}
function planSheet() {
  const d = L.addDays(today, 1);
  const box = el('div');
  const draw = () => {
    const routines = L.dueRoutines(state, d);
    const todos = L.todosOn(state, d);
    const waiting = L.later(state);
    const move = (t, date, label) => el('li', { cls: 'row plain' }, el('div', { cls: 'body' }, el('span', { cls: 'name' }, t.text)),
      el('button', { cls: 'link', key: `mv-${t.id}`, 'aria-label': `${t.text}: ${label}`, onclick: () => { t.date = date; if (!L.canPrioTodo(state, date, t.id)) t.prio = false; commit(); } }, label));
    const star = (t) => el('li', { cls: 'row plain' }, el('div', { cls: 'body' }, el('span', { cls: 'name' }, t.text)),
      el('button', { cls: 'pill blue', key: `p-${t.id}`, 'aria-pressed': String(t.prio), 'aria-label': `${t.text} wichtig`, onclick: () => {
        if (!t.prio && !L.canPrioTodo(state, d, t.id)) return toast('Für morgen sind schon drei Dinge wichtig.');
        t.prio = !t.prio; commit();
      } }, 'Wichtig'));
    box.replaceChildren(...[
      el('h2', {}, 'To-dos für morgen'),
      el('ul', { cls: 'card' }, todos.map(star), addRow('add-plan', 'To-do für morgen', (v) => { newTodo(v, d); commit(); })),
      routines.length > 0 && el('h2', {}, 'Routinen, die automatisch kommen'),
      routines.length > 0 && el('ul', { cls: 'card' }, routines.map((r) => el('li', { cls: 'row plain' }, r.name))),
      waiting.length > 0 && el('h2', {}, 'Später'),
      waiting.length > 0 && el('ul', { cls: 'card' }, waiting.map((t) => move(t, d, 'Morgen'))),
    ].filter(Boolean));
  };
  draw();
  sheet(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }), box);
  refreshSheet = draw;
}
function daySheet(d) {
  const box = el('div');
  const draw = () => {
    const past = d < today;
    const routines = L.dueRoutines(state, d);
    const done = past ? state.todos.filter((t) => t.done === d) : [];
    box.replaceChildren(...[
      !past && el('h2', {}, 'To-dos'),
      !past && el('ul', { cls: 'card' }, L.todosOn(state, d).map((t) => todoRow(t)),
        addRow('add-day', 'Neues To-do', (v) => { newTodo(v, d); commit(); })),
      routines.length > 0 && el('h2', {}, d > today ? 'Geplante Routinen' : 'Routinen'),
      routines.length > 0 && el('ul', { cls: 'card' }, routines.map((r) => (d > today ? el('li', { cls: 'row plain' }, r.name) : routineRow(r, d, { open: false })))),
      done.length > 0 && el('h2', {}, 'Erledigte To-dos'), done.length > 0 && el('ul', { cls: 'card' }, done.map((t) => el('li', { cls: 'row plain' }, t.text))),
      past && routines.length > 0 && el('p', { cls: 'small' }, 'Vergessen abzuhaken? Du kannst es hier nachtragen.'),
    ].filter(Boolean));
  };
  draw();
  sheet(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }), box);
  refreshSheet = draw;
}
function settingsSheet() {
  const err = errorLine();
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup-Datei', onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    err.textContent = '';
    try {
      if (f.size > 20e6) throw new Error('zu gross');
      const next = L.parseState(JSON.parse(await f.text()));
      confirmBox.replaceChildren(el('p', { cls: 'small' }, `Backup mit ${next.goals.length} Zielen, ${next.routines.filter((r) => !r.ended).length} Routinen und ${next.todos.length} To-dos. Es ersetzt alles, was jetzt in der App steht.`),
        el('button', { cls: 'btn', onclick: () => { state = next; applyTheme(); commit(); s.close(); toast('Backup geladen'); } }, 'Daten ersetzen'));
    } catch { confirmBox.replaceChildren(); err.textContent = 'Diese Datei ist kein gültiges Backup.'; }
  } });
  const confirmBox = el('div');
  const s = sheet('Einstellungen', [
    el('h2', {}, 'Darstellung'),
    segment('Darstellung', [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], state.theme, (v) => { state.theme = v; applyTheme(); commit(); }),
    el('h2', {}, 'Backup'),
    el('section', { cls: 'card' },
      el('button', { cls: 'rt link', onclick: exportData }, 'Backup sichern'),
      el('button', { cls: 'rt link', onclick: () => file.click() }, 'Backup laden')), file, err, confirmBox,
    el('p', { cls: 'small' }, 'Deine Daten liegen nur auf diesem Gerät. Wenn du die App oder die Browserdaten löschst, sind sie ohne Backup weg.'),
  ]);
}
async function exportData() {
  const f = new File([JSON.stringify(state, null, 1)], `heute-backup-${today}.json`, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { return await navigator.share({ files: [f] }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(f), download: f.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/* ---------- Darstellung, Tageswechsel, Offline ---------- */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const root = document.documentElement;
  if (state.theme === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = state.theme;
  const dark = state.theme === 'dark' || (state.theme === 'auto' && darkQuery.matches);
  root.toggleAttribute('data-dark', dark);
  $('meta[name=theme-color]').content = dark ? '#000000' : '#f2f2f7';
}
darkQuery.addEventListener('change', applyTheme);
function checkDay() {
  const now = L.isoDay(new Date());
  if (now === today) return;
  today = now;
  month = today.slice(0, 7);
  ringFrom = 0;
  // Offene Blätter beziehen sich auf den alten Tag.
  document.querySelectorAll('dialog').forEach((d) => d.close());
  render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });
setInterval(checkDay, 20000);
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  state = load();
  applyTheme();
  render();
});

applyTheme();
render();
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
