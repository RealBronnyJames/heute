// Ansicht «Ziele»: Reisen, Routinen mit Statistik, Abläufe, Urlaub, Erfolge.
import * as L from './logic.js';
import * as X from './stats.js';
import * as P from './plan.js';
import { S, commit, save, uid, goalById, colorOf } from './store.js';
import { el, icon, fmt, short, toast, sheet, field, minutesField, DUR_ERR, toggle, segment, dayPicker, deleteButton, errorLine, row, choose, DAYS } from './ui.js';
import { TRIPS, worldLine } from './journey.js';
import { paper, openFilm } from './film.js';
import { album, MAX_DAYS, pictures } from './welten/plan.js';
import { flowTemplate } from './today.js';

const st = () => S.state;
const daysText = (days) => (days.length === 7 ? 'Täglich' : String(days) === '1,2,3,4,5' ? 'Mo bis Fr' : days.map((d) => DAYS[d - 1]).join(', '));
const time = (ms) => (ms < 60000 ? '0 Min.' : P.say(Math.round(ms / 60000)));
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/* ---------- Routinen ---------- */
function week(r) {
  return [6, 5, 4, 3, 2, 1, 0].map((i) => {
    const d = L.addDays(S.today, -i), m = L.mark(st(), d, r.id);
    return { d, k: m && L.isDue(r, d) ? (m === 'min' ? 'on short' : 'on') : L.isDue(r, d) ? (d === S.today ? 'open' : 'missed') : L.isPlanned(r, d) ? 'paused' : 'off' };
  });
}
function routineLine(r) {
  const w = week(r), due = w.filter((x) => !['off', 'paused'].includes(x.k)).length, on = w.filter((x) => x.k.startsWith('on')).length;
  return el('button', { cls: `rt ${colorOf(r)}`, key: `r-${r.id}`, onclick: () => routineDetail(r) },
    el('span', {}, r.name, el('small', {}, L.isPaused(r, S.today) ? 'Pausiert' : [daysText(L.currentDays(r)), r.trigger].filter(Boolean).join(' · '))),
    el('span', { cls: 'dots', role: 'img', 'aria-label': `Letzte 7 Tage: ${on} von ${due} geschafft` }, w.map((x) => el('i', { cls: x.k }))));
}
export function routineDetail(r) {
  const s = sheet(r.name, () => {
    if (!st().routines.includes(r) || r.ended) { queueMicrotask(() => s.close()); return []; }
    const x = X.routineStats(st(), r, S.today);
    const names = { on: 'geschafft', 'on short': 'kurz geschafft', open: 'offen', missed: 'ausgelassen', paused: 'pausiert', off: 'frei' };
    const box = (label, value, sub) => el('div', {}, el('small', {}, label), el('b', {}, value), sub && el('small', {}, sub));
    return [
      el('p', { cls: 'lead' }, [daysText(L.currentDays(r)), r.trigger].filter(Boolean).join(' · ')),
      el('section', { cls: `card seven ${colorOf(r)}` }, week(r).map(({ d, k }) => el('div', {}, el('small', {}, fmt(d, { weekday: 'short' })), el('i', { cls: k, role: 'img', 'aria-label': `${fmt(d, { weekday: 'long' })}: ${names[k]}` }, k.startsWith('on') && icon('check')), el('small', {}, k === 'on short' ? 'kurz' : k === 'missed' ? 'fehlt' : k === 'paused' ? 'Pause' : k === 'off' ? 'frei' : k === 'open' ? 'offen' : 'ja')))),
      el('section', { cls: 'stats' }, box('Aktuelle Serie', plural(x.current, 'Termin', 'Termine')), box('Längste Serie', plural(x.best, 'Termin', 'Termine')),
        box('Letzte 30 Tage', x.last30.due ? `${Math.round((100 * x.last30.done) / x.last30.due)} %` : '–', x.last30.due ? `${x.last30.done} von ${x.last30.due}${x.last30.short ? `, davon ${x.last30.short} kurz` : ''}` : 'Noch keine fälligen Einheiten'),
        box('Einheiten', String(x.units), x.short ? `davon ${x.short} kurz` : ''), box('Investierte Zeit', time(x.ms), 'gemessen oder bestätigt')),
      el('p', { cls: 'small' }, 'Für die Serie zählen nur geplante Termine. Freie und pausierte Tage unterbrechen sie nicht.'),
      el('button', { cls: 'btn', onclick: () => routineSheet(r) }, 'Bearbeiten'), el('button', { cls: 'btn soft', onclick: () => timeSheet(r) }, 'Zeit nachtragen'),
    ];
  });
}
function timeSheet(r) {
  const day = field('Tag', S.today, '', { type: 'date', max: S.today }), m = minutesField('Tatsächliche Minuten', null, 'z. B. 25'), err = errorLine();
  const now = el('p', { cls: 'small' });
  const show = () => { const ms = X.timeMs(st(), (x) => x.ref === r.id && x.day === day.input.value); now.textContent = ms ? `An diesem Tag sind bisher ${time(ms)} erfasst. Deine Angabe ersetzt sie.` : 'Für diesen Tag ist noch keine Zeit erfasst.'; };
  day.input.addEventListener('input', show);
  show();
  sheet('Zeit nachtragen', [el('section', { cls: 'card' }, day.node, m.node), err, now], { cancel: true, action: 'Sichern', onAction: () => {
    const d = day.input.value, v = m.value();
    if (!d || d > S.today) { err.textContent = 'Wähle heute oder einen vergangenen Tag.'; return false; }
    if (!v) { err.textContent = DUR_ERR; return false; }
    st().sessions = [...st().sessions.filter((x) => !(x.manual && x.ref === r.id && x.day === d)), { id: uid(), day: d, kind: 'routine', ref: r.id, goalId: L.goalOn(r, d), ms: v * 60000, manual: true }];
    commit();
  } });
}
export function routineSheet(r, goalId = null, preset = {}) {
  const v0 = { ...(r ?? L.newRoutine('', '', S.today, { goalId })), ...preset };
  let goal = v0.goalId, prio = v0.prio;
  const days = new Set(preset.days ?? L.currentDays(v0));
  const name = field('Routine', v0.name, 'z. B. 20 Min. Training', { max: 120 }), dur = minutesField('Dauer in Minuten', v0.dur, L.fullDur(v0) ? `${L.fullDur(v0)} (aus dem Namen)` : 'unbekannt');
  const min = field('Kurzversion für schlechte Tage', v0.min, 'z. B. 5 Min. Dehnen', { max: 80 }), minD = minutesField('Dauer der Kurzversion', v0.minDur, L.minDur(v0) ? `${L.minDur(v0)} (aus dem Text)` : 'unbekannt');
  const trigger = field('Wann genau?', v0.trigger, 'z. B. nach dem Frühstück', { max: 80 });
  const hard = field('Mehr an guten Tagen', v0.hard, 'z. B. Intervalltraining', { max: 80 }), hardD = minutesField('Dauer', v0.hardDur);
  const err = errorLine();
  const s = sheet(r ? 'Routine bearbeiten' : 'Neue Routine', [
    el('section', { cls: 'card' }, name.node, dur.node), err, el('section', { cls: 'card gap' }, min.node, minD.node),
    el('h2', {}, 'An welchen Tagen?'), dayPicker(days), el('section', { cls: 'card gap' }, trigger.node),
    st().goals.length > 0 && [el('h2', {}, 'Gehört zu'), segment('Ziel', [...st().goals.map((g) => [g.id, g.name]), [null, 'Keinem Ziel']], goal, (v) => { goal = v; }, 'seg stack')],
    el('section', { cls: 'card gap' }, toggle('Wichtig', 'Steht oben, höchstens drei pro Tag', prio, (v) => { prio = v; })),
    el('details', { cls: 'more', open: !!v0.hard }, el('summary', {}, 'Variante für viel Energie'), el('section', { cls: 'card' }, hard.node, hardD.node)),
    r && [deleteButton('Routine löschen', () => { L.removeRoutine(st(), r.id, S.today); commit(); s.close(); }), el('p', { cls: 'small' }, 'Vergangene Tage bleiben im Kalender erhalten.')],
  ], { cancel: true, action: 'Sichern', onAction: () => {
    const v = name.input.value.trim(), list = [...days].sort(), ds = [dur, minD, hardD].map((f) => f.value());
    const bad = !v ? 'Gib deiner Routine einen Namen.' : !list.length ? 'Wähle mindestens einen Tag.' : ds.some(Number.isNaN) ? DUR_ERR : '';
    if (bad) { err.textContent = bad; err.scrollIntoView({ block: 'center' }); return false; }
    const put = (p) => {
      const data = { name: v, dur: ds[0], min: min.input.value.trim(), minDur: ds[1], hard: hard.input.value.trim(), hardDur: ds[2], trigger: trigger.input.value.trim(), prio: p };
      if (r) { Object.assign(r, data); L.setGoal(r, goal, S.today); L.setDays(r, list, S.today); }
      else st().routines.push(L.newRoutine(uid(), v, S.today, { ...data, goalId: goal, plan: [{ from: S.today, days: list }] }));
      commit();
    };
    const full = prio ? L.prioRoutines(st(), list, r?.id) : [];
    if (full.length < L.MAX_PRIO) return put(prio);
    choose('Drei Routinen sind schon wichtig', 'An einem dieser Tage ist kein Platz mehr. Welche Routine soll nicht mehr wichtig sein?', [
      ...full.map((x) => [x.name, daysText(L.currentDays(x)), () => { x.prio = false; put(true); }]), ['Nichts ersetzen', 'Diese Routine ist dann nicht wichtig', () => put(false)]]);
  } });
  if (!r) name.input.focus();
}

/* ---------- Ziele ---------- */
const NAMES = { blue: 'Blau', orange: 'Orange', green: 'Grün', purple: 'Violett', pink: 'Pink', teal: 'Türkis', goals: 'Zielscheibe', sport: 'Sport', book: 'Buch', money: 'Geld', heart: 'Herz', moon: 'Mond', leaf: 'Blatt', pencil: 'Stift', music: 'Musik', work: 'Arbeit', star: 'Stern', home: 'Zuhause' };
const FITTING = { sport: 'mountain', book: 'rocket', pencil: 'egg', work: 'city', money: 'truck', home: 'city', heart: 'island', leaf: 'tree', moon: 'sea', music: 'band', star: 'rocket' };
const SPANS = [[7, '1 Woche'], [14, '2 Wochen'], [30, '1 Monat'], [90, '3 Monate'], [180, '6 Monate'], [0, 'Bis Datum']];
const COVER = { mountain: 12, island: 29, rocket: 12, tree: 29, egg: 8, city: 27, sea: 12, truck: 28, band: 16 };
const preview = (m) => album(m, 180)[COVER[m]];
/** Dauer des Ziels. value() liefert Tage oder null, wenn das Datum nicht passt. */
function spanPicker(from, days) {
  let v = SPANS.some(([n]) => n === days) ? days : 0;
  const date = field('Letzter Tag', L.addDays(from, days - 1), '', { type: 'date', min: S.today, max: L.addDays(from, MAX_DAYS - 1) }), info = el('p', { cls: 'small' }), box = el('section', { cls: 'card gap' }, date.node);
  const count = (d) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1;
  const value = () => { if (v) return v; const d = date.input.value; return d && d >= S.today && count(d) <= MAX_DAYS ? count(d) : null; };
  const say = () => { box.hidden = v !== 0; const n = value(); info.textContent = n ? `Du bekommst ${plural(n > 180 ? album('mountain', n).length : pictures(n), 'Bild', 'Bilder')}, spätestens alle 4 Tage ein neues.` : 'Wähle ein Datum ab heute, höchstens zwei Jahre nach dem Start.'; };
  date.input.addEventListener('input', say);
  say();
  return { value, node: el('div', {}, el('h2', {}, 'Wie lange dauert dein Ziel?'), segment('Dauer', SPANS, v, (n) => { v = n; say(); }, 'spans'), box, info) };
}
/** Neue oder geänderte Reise. Eine andere Dauer spielt gesehene Bilder nicht noch einmal ab. */
function planned(old, motif, days) {
  if (old?.motif !== motif) return { motif, place: '', from: S.today, days, seen: 0 };
  if (old.days === days) return old;
  const next = { ...old, days, from: old.from ?? S.today }, w = X.worldOf({ journey: { ...next, seen: 1e6 } }, S.today);
  return { ...next, seen: Math.min(w.due, w.total - 1) };
}
export function motifPicker(value, onChange, none = true) {
  const box = el('div', { cls: 'motifs', role: 'group', 'aria-label': 'Welt' });
  box.append(...[...Object.keys(TRIPS), ...(none ? [null] : [])].map((m) => el('button', { type: 'button', 'aria-pressed': String(m === value), onclick: (e) => {
    for (const b of box.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    onChange(m);
  } }, m ? paper(preview(m), '') : el('span', { cls: 'nomotif' }, icon('close')), el('span', {}, m ? TRIPS[m].name : 'Keine Reise'))));
  return box;
}
export function goalSheet(g) {
  const name = field('Ziel', g?.name, 'z. B. Fit werden', { max: 80 }), why = field('Warum ist es dir wichtig?', g?.why, 'z. B. Mehr Energie im Alltag');
  const message = field('Nachricht an dein zukünftiges Ich', g?.message, 'Was möchtest du dir sagen, wenn es stockt?', { max: 400 });
  const err = errorLine();
  let color = g?.color ?? L.freeColor(st()), ic = g?.icon ?? 'goals', motif = g ? g.journey?.motif ?? null : 'mountain', chosen = !!g;
  const span = spanPicker(g?.journey?.from ?? S.today, g?.journey?.days ?? X.DEFAULT_DAYS);
  const icons = el('div', { role: 'group', 'aria-label': 'Symbol' }), colors = el('div', { cls: 'picks', role: 'group', 'aria-label': 'Farbe' });
  const motifs = el('div');
  const drawMotifs = () => { motifs.replaceChildren(motifPicker(motif, (m) => { motif = m; chosen = true; fit(); })); fit(); };
  const fit = () => { span.node.hidden = !motif; };
  const mark = () => {
    icons.className = `picks ${color}`;
    for (const b of icons.children) b.setAttribute('aria-pressed', String(b.dataset.v === ic));
    for (const b of colors.children) b.setAttribute('aria-pressed', String(b.dataset.v === color));
  };
  const setIcon = (v) => { ic = v; mark(); if (!chosen) { motif = FITTING[v] ?? 'mountain'; drawMotifs(); } };
  icons.append(...L.GOAL_ICONS.map((v) => el('button', { type: 'button', 'data-v': v, 'aria-label': NAMES[v], onclick: () => setIcon(v) }, icon(v))));
  colors.append(...L.COLORS.map((v) => el('button', { type: 'button', cls: `dot ${v}`, 'data-v': v, 'aria-label': NAMES[v], onclick: () => { color = v; mark(); } }, icon('check'))));
  mark();
  drawMotifs();
  const ideas = [['Fit werden', 'sport'], ['Mehr lesen', 'book'], ['Geld sparen', 'money'], ['Eine Sprache lernen', 'music'], ['Besser schlafen', 'moon']];
  const s = sheet(g ? 'Ziel bearbeiten' : 'Neues Ziel', [
    el('section', { cls: 'card' }, name.node, why.node), err,
    !g && el('div', { cls: 'chips' }, ideas.map(([t, i]) => el('button', { type: 'button', onclick: () => { name.input.value = t; setIcon(i); } }, t))),
    el('h2', {}, 'Symbol'), icons, el('h2', {}, 'Farbe'), colors,
    st().settings.journeys && [el('h2', {}, 'Welt'), motifs, span.node],
    el('h2', {}, 'Für später'), el('section', { cls: 'card' }, message.node), el('p', { cls: 'small' }, 'Sie erscheint gelegentlich hier beim Ziel, wenn du mehrmals ausgesetzt hast. Nie im Widget.'),
    g && [deleteButton('Ziel löschen', () => { L.removeGoal(st(), g.id); commit(); s.close(); }), el('p', { cls: 'small' }, 'Die Routinen dieses Ziels bleiben bestehen.')],
  ], { cancel: true, action: 'Sichern', onAction: () => {
    const v = name.input.value.trim();
    if (!v) { err.textContent = 'Gib deinem Ziel einen Namen.'; name.input.focus(); return false; }
    const on = st().settings.journeys, days = span.value();
    if (on && motif && !days) { err.textContent = 'Wähle für die Dauer ein Datum ab heute.'; err.scrollIntoView({ block: 'center' }); return false; }
    const journey = !on ? g?.journey ?? null : motif ? planned(g?.journey, motif, days) : null;
    const data = { name: v, why: why.input.value.trim(), message: message.input.value.trim(), color, icon: ic, journey };
    if (g) Object.assign(g, data);
    else { st().goals.push({ id: uid(), msgDay: null, ...data }); S.tab = 'goals'; }
    commit();
  } });
  if (!g) name.input.focus();
}
/** Papierwelt mit allen bisher gezeigten Bildern. Was noch kommt, bleibt eine Überraschung. */
function worldPage(g, w, days) {
  const seen = w.list.slice(0, w.seen), left = w.total - w.seen;
  const play = (from, to) => openFilm(seen.slice(from, to).map((pic, i) => ({ pic, prev: pic.before ? seen[from + i - 1] : null, goal: g.name, color: g.color, sub: `Bild ${from + i + 1} von ${w.total}, Tag ${pic.day}` })), { free: true });
  return [
    el('div', { cls: 'bigscene' }, paper(w.pic)),
    el('p', { cls: 'lead' }, el('b', {}, w.pic.title), ` · ${worldLine(w, S.today)} ${plural(days, 'aktiver Tag', 'aktive Tage')} bisher.`),
    seen.length > 0 && el('button', { cls: 'btn', onclick: () => play(0) }, 'Meine Reise abspielen'),
    el('h2', {}, 'Bisherige Bilder'), el('div', { cls: 'album' }, seen.map((pic, i) => el('button', { 'aria-label': `${pic.title} ansehen`, onclick: () => play(i, i + 1) }, paper(pic, '')))),
    left > 0 && el('p', { cls: 'small' }, `${left === 1 ? 'Eine Überraschung wartet' : `${left} Überraschungen warten`} noch, die letzte am ${short(w.end)}.`),
    w.done && el('button', { cls: 'btn', onclick: () => nextTrip(g, w.end) }, 'Neue Reise starten'),
    el('section', { cls: 'card gap' }, row('Investierte Zeit', time(X.goalTime(st(), g.id)), () => goalTimes(g)), row('Ziel bearbeiten', 'Welt, Dauer, Warum und Nachricht', () => goalSheet(g))),
  ];
}
export function journeySheet(g) {
  const s = sheet(g.name, () => {
    if (!st().goals.includes(g) || !g.journey) { queueMicrotask(() => s.close()); return []; }
    return worldPage(g, X.worldOf(g, S.today), X.journeyDays(st(), g));
  });
}
function goalTimes(g) {
  const list = st().routines.map((r) => ({ name: r.name, ms: X.timeMs(st(), (x) => x.ref === r.id && x.goalId === g.id) })).filter((x) => x.ms).sort((a, b) => b.ms - a.ms);
  const all = X.goalTime(st(), g.id), rest = all - list.reduce((a, x) => a + x.ms, 0);
  sheet('Investierte Zeit', [el('p', { cls: 'lead' }, el('b', {}, time(all)), ` für «${g.name}»`), all > 0 && el('ul', { cls: 'card' }, [...list, ...(rest > 0 ? [{ name: 'Einzelne To-dos', ms: rest }] : [])].map((x) => el('li', { cls: 'row plain' }, el('span', { cls: 'name' }, x.name), el('span', { cls: 'amount' }, time(x.ms))))),
    el('p', { cls: 'small' }, 'Gezählt werden gemessene Fokuszeit und von dir bestätigte Angaben. Geschätzte Dauern zählen nicht.')]);
}
function nextTrip(g, end) {
  let motif = Object.keys(TRIPS).find((m) => m !== g.journey.motif);
  const span = spanPicker(S.today, X.DEFAULT_DAYS);
  sheet('Neue Reise', [el('p', { cls: 'lead' }, 'Die fertige Welt kommt in dein Erfolgsarchiv. Danach beginnt die neue Reise.'), motifPicker(motif, (m) => { motif = m; }, false), span.node], { cancel: true, action: 'Starten', onAction: () => {
    const days = span.value();
    if (!days) { toast('Wähle für die Dauer ein Datum ab heute'); return false; }
    st().trips.push({ id: uid(), name: g.name, motif: g.journey.motif, place: g.journey.place, to: end });
    g.journey = planned(null, motif, days);
    commit();
  } });
}
/** Eigene Nachricht, wenn die letzten zwei Termine einer Routine ausgefallen sind. Höchstens einmal pro Woche. */
function messageFor(g) {
  if (!g.message) return null;
  const twice = L.active(st()).some((r) => r.goalId === g.id && !L.isPaused(r, S.today) && (() => { const u = X.units(st(), r, L.addDays(S.today, -60), S.today, S.today).slice(-2); return u.length === 2 && u.every((x) => !x.mark); })());
  if (!twice || (g.msgDay && g.msgDay !== S.today && g.msgDay > L.addDays(S.today, -7))) return null;
  if (g.msgDay !== S.today) { g.msgDay = S.today; save(); }
  return el('blockquote', {}, el('small', {}, 'Von dir an dich'), g.message);
}

/* ---------- Abläufe und Urlaub ---------- */
function flowSheet(f) {
  let when = f?.when ?? 'morning';
  const ids = [...(f?.ids ?? [])];
  const name = field('Name', f?.name, 'z. B. Morgenroutine', { max: 60 }), err = errorLine(), box = el('div');
  const draw = () => {
    const own = ids.map((id) => st().routines.find((r) => r.id === id)).filter((r) => r && !r.ended), others = L.active(st()).filter((r) => !ids.includes(r.id));
    const move = (i, n) => { const id = own[i].id, to = own[i + n].id, a = ids.indexOf(id), b = ids.indexOf(to); [ids[a], ids[b]] = [ids[b], ids[a]]; draw(); };
    box.replaceChildren(el('h2', {}, 'Schritte in dieser Reihenfolge'), own.length ? el('ul', { cls: 'card' }, own.map((r, i) => el('li', { cls: 'row plain' }, el('span', { cls: 'name' }, `${i + 1}. ${r.name}`),
      el('button', { type: 'button', cls: 'mini', 'aria-label': `${r.name} nach oben`, disabled: !i, onclick: () => move(i, -1) }, icon('up')), el('button', { type: 'button', cls: 'mini', 'aria-label': `${r.name} nach unten`, disabled: i === own.length - 1, onclick: () => move(i, 1) }, icon('down')),
      el('button', { type: 'button', cls: 'mini', 'aria-label': `${r.name} entfernen`, onclick: () => { ids.splice(ids.indexOf(r.id), 1); draw(); } }, icon('close'))))) : el('p', { cls: 'small' }, 'Noch keine Schritte. Wähle unten deine Routinen.'),
    ...(others.length ? [el('h2', {}, 'Hinzufügen'), el('section', { cls: 'card' }, others.map((r) => el('button', { type: 'button', cls: 'rt add2', onclick: () => { ids.push(r.id); draw(); } }, icon('plus'), r.name)))] : []));
  };
  draw();
  const s = sheet(f ? 'Ablauf bearbeiten' : 'Neuer Ablauf', [el('section', { cls: 'card' }, name.node), err, el('h2', {}, 'Auf «Heute» zeigen'), segment('Tageszeit', [['morning', 'Morgens'], ['evening', 'Abends'], ['', 'Immer']], when, (v) => { when = v; }), box,
    f && [deleteButton('Ablauf löschen', () => { st().flows = st().flows.filter((x) => x !== f); commit(); s.close(); }), el('p', { cls: 'small' }, 'Die Routinen selbst bleiben bestehen.')]], { cancel: true, action: 'Sichern', onAction: () => {
    const v = name.input.value.trim();
    if (!v || !ids.length) { err.textContent = !v ? 'Gib dem Ablauf einen Namen.' : 'Füge mindestens eine Routine hinzu.'; return false; }
    if (f) Object.assign(f, { name: v, when, ids });
    else st().flows.push({ id: uid(), name: v, when, ids });
    commit();
  } });
}
function pauseSheet() {
  const s = sheet('Urlaub und Pausen', () => {
    const map = {};
    for (const r of st().routines) for (const p of r.pauses) (map[p.id] ??= { ...p, names: [] }).names.push(r.name);
    const list = Object.values(map).sort((a, b) => (a.from < b.from ? 1 : -1));
    return [el('p', { cls: 'lead' }, 'Pausierte Termine zählen weder als Erfolg noch als Versäumnis. Deine Serien bleiben erhalten.'),
      list.length > 0 && el('ul', { cls: 'card' }, list.map((p) => el('li', { cls: 'row plain' }, el('div', { cls: 'body' }, el('span', { cls: 'name' }, `${short(p.from)} bis ${short(p.to)}`), el('p', { cls: 'hint' }, p.names.join(', '))),
        p.to >= S.today && p.from < S.today && el('button', { cls: 'link', onclick: () => { for (const r of st().routines) for (const q of r.pauses) if (q.id === p.id) q.to = L.addDays(S.today, -1); commit(); } }, 'Beenden'),
        el('button', { cls: 'mini', 'aria-label': `Pause ab ${short(p.from)} löschen`, onclick: () => { const before = st().routines.map((r) => [r, r.pauses]); for (const r of st().routines) r.pauses = r.pauses.filter((q) => q.id !== p.id); commit(); toast('Pause gelöscht', () => { before.forEach(([r, x]) => { r.pauses = x; }); commit(); }); } }, icon('close'))))),
      L.active(st()).length ? el('button', { cls: 'btn', onclick: newPause }, 'Neue Pause') : el('p', { cls: 'small' }, 'Lege zuerst eine Routine an.')];
  });
  return s;
}
function newPause() {
  const from = field('Erster Tag', S.today, '', { type: 'date' }), to = field('Letzter Tag', L.addDays(S.today, 6), '', { type: 'date' }), err = errorLine();
  const on = new Set(L.active(st()).map((r) => r.id));
  sheet('Neue Pause', [el('section', { cls: 'card' }, from.node, to.node), err, el('h2', {}, 'Welche Routinen?'), el('section', { cls: 'card' }, L.active(st()).map((r) => toggle(r.name, daysText(L.currentDays(r)), true, (v) => { if (v) on.add(r.id); else on.delete(r.id); })))], { cancel: true, action: 'Pausieren', onAction: () => {
    const a = from.input.value, b = to.input.value;
    if (!a || !b || b < a) { err.textContent = 'Der letzte Tag muss nach dem ersten liegen.'; return false; }
    if (!on.size) { err.textContent = 'Wähle mindestens eine Routine.'; return false; }
    const p = { id: uid(), from: a, to: b };
    for (const r of st().routines) if (on.has(r.id)) r.pauses = [...r.pauses, { ...p }];
    commit();
  } });
}

/* ---------- Erfolge ---------- */
export function archiveSheet() {
  sheet('Erfolge', () => {
    const got = Object.entries(st().awards).filter(([k]) => X.AWARDS[k]).sort((a, b) => (a[1] < b[1] ? 1 : -1)), hidden = Object.keys(X.AWARDS).length - got.length;
    const wins = Object.entries(st().challenges).filter(([w, c]) => c.status === 'active' && X.challengeProgress(st(), w, c, S.today).done).sort((a, b) => (a[0] < b[0] ? 1 : -1));
    return [
      st().settings.awards && [got.length > 0 && el('section', { cls: 'card' }, got.map(([k, d]) => el('div', { cls: 'award' }, el('span', { cls: 'medal' }, icon('star')), el('div', {}, el('b', {}, X.AWARDS[k][0]), el('p', {}, X.AWARDS[k][1]), el('small', {}, short(d)))))),
        el('p', { cls: 'small' }, !got.length ? 'Hier sammeln sich besondere Momente. Lass dich überraschen.' : hidden ? `${hidden} ${hidden === 1 ? 'Überraschung wartet' : 'Überraschungen warten'} noch.` : 'Du hast alle entdeckt.')],
      st().trips.length > 0 && [el('h2', {}, 'Fertige Reisen'), st().trips.map((t) => el('figure', { cls: 'card done-trip' }, paper(album(t.motif, 180).at(-1)), el('figcaption', {}, el('b', {}, t.name), ` · ${TRIPS[t.motif].name}, ${short(t.to)}`)))],
      wins.length > 0 && [el('h2', {}, 'Geschaffte Challenges'), el('ul', { cls: 'card' }, wins.map(([w, c]) => el('li', { cls: 'row plain' }, el('div', { cls: 'body' }, el('span', { cls: 'name' }, c.text), el('p', { cls: 'hint' }, `Woche ab ${short(w)}`)))))],
    ];
  });
}
function challengeCard() {
  const w = L.monday(S.today), c = st().challenges[w];
  if (!st().settings.challenges || c?.status !== 'active') return null;
  const p = X.challengeProgress(st(), w, c, S.today), unit = c.type === 'time' ? 'Min.' : c.type === 'early' ? 'Tage' : c.type === 'moved' ? '' : 'Einheiten';
  return el('section', { cls: 'card quiet' }, el('small', {}, p.done ? 'Challenge geschafft' : 'Challenge dieser Woche'), el('p', {}, c.text), el('progress', { max: p.target, value: p.now, 'aria-label': 'Fortschritt der Challenge' }), el('small', {}, `${p.now} von ${p.target} ${unit}`),
    !p.done && el('div', { cls: 'acts' }, el('button', { onclick: () => { delete st().challenges[w]; const ideas = X.challengeIdeas(st(), S.today); const other = ideas.filter((x) => x.text !== c.text); if (!other.length) { st().challenges[w] = c; return toast('Gerade passt keine andere Challenge zu deinem Plan'); } choose('Challenge austauschen', '', other.map((x) => [x.text, '', () => { st().challenges[w] = { ...x, status: 'active' }; commit(); }])); st().challenges[w] = c; } }, 'Austauschen'), el('button', { onclick: () => { c.status = 'skipped'; commit(); } }, 'Auslassen')));
}

export function viewGoals() {
  const loose = L.active(st()).filter((r) => !r.goalId), show = st().settings;
  return [
    el('header', {}, el('div', {}, el('p', {}, 'Wofür du es tust'), el('h1', {}, 'Ziele'))),
    challengeCard(),
    st().goals.map((g) => {
      const ms = X.goalTime(st(), g.id), trip = show.journeys && g.journey, w = trip && X.worldOf(g, S.today);
      return el('section', { cls: `card goal ${g.color}` },
        trip && el('button', { cls: 'trip', key: `j-${g.id}`, 'aria-label': `Reise zu ${g.name} ansehen`, onclick: () => journeySheet(g) }, paper(w.pic), el('span', {}, worldLine(w, S.today))),
        el('button', { cls: 'top', key: `g-${g.id}`, onclick: () => goalSheet(g) }, el('span', { cls: 'badge' }, icon(g.icon)), el('span', {}, el('h3', {}, g.name), g.why && el('p', {}, g.why), ms >= 60000 && el('p', { cls: 'ms' }, `${time(ms)} investiert`))),
        messageFor(g),
        L.active(st()).filter((r) => r.goalId === g.id).map(routineLine),
        el('button', { cls: 'rt add2', 'aria-label': `Routine für ${g.name}`, onclick: () => routineSheet(null, g.id) }, icon('plus'), 'Routine'),
        show.journeys && !g.journey && el('button', { cls: 'rt add2', onclick: () => { g.journey = planned(null, FITTING[g.icon] ?? 'mountain', X.DEFAULT_DAYS); commit(); } }, icon('star'), 'Reise starten'));
    }),
    st().goals.length < L.MAX_GOALS ? el('button', { cls: 'btn soft', onclick: () => goalSheet() }, st().goals.length ? 'Weiteres Ziel' : 'Erstes Ziel anlegen') : el('p', { cls: 'note' }, 'Drei Ziele sind genug. So bleibt der Fokus.'),
    el('h2', {}, 'Routinen ohne Ziel'), el('section', { cls: 'card' }, loose.map(routineLine), el('button', { cls: 'rt add2', onclick: () => routineSheet(null, null) }, icon('plus'), 'Routine')),
    el('h2', {}, 'Abläufe'), el('section', { cls: 'card' }, st().flows.map((f) => row(f.name, plural(f.ids.filter((id) => L.active(st()).some((r) => r.id === id)).length, 'Schritt', 'Schritte'), () => flowSheet(f))),
      el('button', { cls: 'rt add2', onclick: () => (L.active(st()).length ? flowSheet() : choose('Ablauf aus Vorlage', '', P.FLOWS.map((f) => [f.name, f.items.map((i) => i[0]).join(', '), () => flowTemplate(f)]))) }, icon('plus'), 'Ablauf')),
    el('h2', {}, 'Mehr'), el('section', { cls: 'card' }, row('Urlaub und Pausen', '', pauseSheet), (show.awards || show.journeys || show.challenges) && row('Erfolge', '', archiveSheet)),
  ];
}
