// Bausteine der Oberfläche. Texte landen immer als Text im DOM, nie als HTML.
export const $ = (s) => document.querySelector(s);
export const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const DAYNAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const formats = new Map();
export const fmt = (d, o) => {
  const k = JSON.stringify(o);
  if (!formats.has(k)) formats.set(k, new Intl.DateTimeFormat('de-CH', { ...o, timeZone: 'UTC' }));
  return formats.get(k).format(new Date(`${d}T12:00:00Z`));
};
export const long = (d) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
export const short = (d) => fmt(d, { day: 'numeric', month: 'long', year: 'numeric' });

export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'key') n.dataset.key = v;
    else n.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  n.append(...kids.flat(3).filter((x) => x != null && x !== false && x !== ''));
  return n;
}
export function svg(tag, attrs = {}, ...kids) {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) n.setAttribute(k, v);
  n.append(...kids.flat(3).filter(Boolean));
  return n;
}
const PATHS = {
  check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', close: 'M6 6l12 12M18 6L6 18',
  today: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.3l2.8 2.8L16 9.6',
  goals: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 12v.01',
  cal: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M4 10h16M8 3v4M16 3v4',
  sliders: 'M4 8h9M19 8h1M4 16h1M11 16h9M16 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M8 13.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  sport: 'M7 7v10M4 9.5v5M17 7v10M20 9.5v5M7 12h10',
  book: 'M12 7c-2-1.6-4.5-2-8-2v13c3.5 0 6 .4 8 2 2-1.6 4.5-2 8-2V5c-3.5 0-6 .4-8 2M12 7v13',
  money: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M15 9.2C14.4 8.4 13.3 8 12 8c-1.7 0-3 .8-3 2s1.2 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.3 0-2.4-.4-3-1.2M12 6.5V8M12 16v1.5',
  heart: 'M12 20C5 15.5 3.5 12 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 3-1.5 6.5-8.5 11',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5',
  leaf: 'M5 19C5 9 10 5 20 4c0 10-4 15-12 14M5 20c1-5 4-8 8-10',
  pencil: 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.500l3.500 3.500',
  music: 'M9 18V6l10-2v12M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0M19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0',
  work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  star: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z',
  home: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M10 20v-6h4v6',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.500 2',
  flow: 'M5 5h.01M10 5h9M5 12h.01M10 12h9M5 19h.01M10 19h9', pause: 'M8 5v14M16 5v14',
};
export const icon = (name) => svg('svg', { viewBox: '0 0 24 24', class: 'ic', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));

/* ---------- Meldung ---------- */
let toastTimer;
const topDialog = () => [...document.querySelectorAll('dialog[open]')].pop();
export function toast(text, undo) {
  const t = $('#toast');
  // Liegt ein Blatt offen, muss die Meldung darin stehen, sonst wäre sie verdeckt.
  (topDialog() ?? document.body).append(t);
  t.className = 'show';
  t.replaceChildren(el('span', {}, text), ...(undo ? [el('button', { onclick: () => { t.className = ''; undo(); } }, 'Rückgängig')] : []));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, undo ? 6000 : 3400);
}
const keepToast = (dlg) => { if (dlg.contains($('#toast'))) document.body.append($('#toast')); };

/* ---------- Blätter von unten ---------- */
const draws = [];
export const refreshSheets = () => draws.forEach((d) => d());
export const closeSheets = () => document.querySelectorAll('dialog').forEach((d) => d.close());
/** content ist eine Liste oder eine Funktion, die bei jeder Änderung neu gezeichnet wird. onAction darf false liefern, dann bleibt das Blatt offen. */
export function sheet(title, content, { action = 'Fertig', onAction, cancel = false, onClose } = {}) {
  const live = typeof content === 'function';
  const body = el('div', { cls: 'scroll' });
  const draw = () => body.replaceChildren(...(live ? content() : content).flat(3).filter((x) => x != null && x !== false && x !== ''));
  const close = () => {
    if (dlg.classList.contains('closing')) return;
    dlg.classList.add('closing');
    setTimeout(() => dlg.close(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 230);
  };
  const bar = el('div', { cls: 'bar' }, cancel ? el('button', { type: 'button', onclick: close }, 'Abbrechen') : el('span'),
    el('h2', {}, title), el('button', { type: 'button', onclick: () => (onAction ? onAction() !== false && close() : close()) }, action));
  const dlg = el('dialog', { 'aria-label': title }, bar, body);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('close', () => { keepToast(dlg); dlg.remove(); if (live) draws.splice(draws.indexOf(draw), 1); onClose?.(); });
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
  draw();
  if (live) draws.push(draw);
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, close, draw };
}
export function fullscreen(cls, label, node, onClose) {
  const dlg = el('dialog', { cls, 'aria-label': label }, node);
  dlg.addEventListener('close', () => { keepToast(dlg); dlg.remove(); onClose?.(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

/* ---------- Felder ---------- */
let fieldNo = 0;
export function field(label, value, placeholder = '', { max = 200, type = 'text', ...more } = {}) {
  const id = `f${++fieldNo}`;
  const input = el('input', { id, type, value: value ?? '', placeholder, maxlength: type === 'text' || type === 'password' ? max : null, autocomplete: 'off', ...more });
  return { input, node: el('div', { cls: 'field' }, el('label', { for: id }, label), input) };
}
/** Dauer in Minuten. value() liefert null für leer und NaN für Ungültiges. */
export function minutesField(label, value, placeholder = 'unbekannt') {
  const f = field(label, value, placeholder, { type: 'number', min: 1, max: 1440, step: 1, inputmode: 'numeric' });
  f.value = () => { if (f.input.validity.badInput) return NaN; const v = f.input.value; return v === '' ? null : Number.isInteger(+v) && +v >= 1 && +v <= 1440 ? +v : NaN; };
  return f;
}
export const DUR_ERR = 'Dauern bitte als ganze Minuten zwischen 1 und 1440 angeben.';
export function toggle(label, sub, value, onChange) {
  const b = el('button', { type: 'button', cls: 'switch', role: 'switch', 'aria-checked': String(value), onclick: () => {
    const next = b.getAttribute('aria-checked') !== 'true';
    if (onChange(next) !== false) b.setAttribute('aria-checked', String(next));
  } }, el('span', {}, label, sub && el('small', {}, sub)), el('i'));
  return b;
}
export function segment(label, options, value, onChange, cls = 'seg') {
  const box = el('div', { cls, role: 'group', 'aria-label': label });
  box.append(...options.map(([v, text]) => el('button', { type: 'button', 'aria-pressed': String(v === value), onclick: (e) => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    onChange(v);
  } }, text)));
  return box;
}
export function dayPicker(days) {
  return el('div', { cls: 'days', role: 'group', 'aria-label': 'Wochentage' }, DAYS.map((d, i) => el('button', {
    type: 'button', 'aria-label': DAYNAMES[i], 'aria-pressed': String(days.has(i + 1)), onclick: (e) => {
      if (!days.delete(i + 1)) days.add(i + 1);
      e.currentTarget.setAttribute('aria-pressed', String(days.has(i + 1)));
    } }, d)));
}
/** Löschen braucht zwei Tipps. */
export function deleteButton(text, onDelete) {
  let armed = false;
  return el('button', { type: 'button', cls: 'btn danger', onclick: (e) => {
    if (armed) return onDelete();
    armed = true;
    e.currentTarget.textContent = 'Wirklich löschen?';
  } }, text);
}
export const errorLine = () => el('p', { cls: 'err', role: 'alert' });
export const row = (title, sub, onclick, more = {}) => el('button', { cls: 'rt', onclick, ...more }, el('span', {}, title, sub && el('small', {}, sub)), icon('right'));
/** Auswahlblatt: eine Zeile je Möglichkeit. */
export function choose(title, intro, options) {
  const s = sheet(title, [intro && el('p', { cls: 'lead' }, intro), el('section', { cls: 'card' }, options.map(([text, sub, run]) => row(text, sub, () => { s.close(); run(); })))], { action: 'Schliessen' });
  return s;
}
