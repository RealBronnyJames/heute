// Reine Logik ohne DOM und ohne Speicherzugriff. Tage sind Texte der Form "2026-12-28", Uhrzeiten "14:05", Dauern Minuten.
export const MAX_PRIO = 3;
export const MAX_GOALS = 3;
export const COLORS = ['blue', 'orange', 'green', 'purple', 'pink', 'teal'];
export const GOAL_ICONS = ['goals', 'sport', 'book', 'money', 'heart', 'moon', 'leaf', 'pencil', 'music', 'work', 'star', 'home'];
export const MOTIFS = ['mountain', 'island', 'rocket', 'tree', 'egg', 'city', 'sea', 'truck', 'band'];
export const SWITCHES = { energy: true, journeys: true, awards: true, challenges: true, reviews: true, memories: false };

export const emptyState = () => ({
  v: 2, settings: { name: '', theme: 'auto', budget: null, ...SWITCHES },
  goals: [], routines: [], todos: [], log: {}, logAt: {}, notes: {}, good: {}, sessions: [],
  flows: [], templates: [], awards: {}, trips: [], challenges: {}, reviews: {}, day: { date: null, energy: null, free: null, budget: null, list: false },
});

/* ---------- Tage ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const clock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const utc = (d) => new Date(`${d}T12:00:00Z`);
// Zwischenspeicher, weil Statistiken viele Tage durchlaufen.
const shifted = new Map(), wdays = new Map();
export const addDays = (d, n) => {
  const key = d + n;
  let out = shifted.get(key);
  if (!out) {
    const x = utc(d);
    x.setUTCDate(x.getUTCDate() + n);
    out = x.toISOString().slice(0, 10);
    shifted.set(key, out);
  }
  return out;
};
/** 1 = Montag bis 7 = Sonntag */
export const weekday = (d) => {
  let w = wdays.get(d);
  if (!w) wdays.set(d, (w = utc(d).getUTCDay() || 7));
  return w;
};
export const monday = (d) => addDays(d, 1 - weekday(d));
export const timeOfDay = (h) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'night');

/* ---------- Dauer ---------- */
/** Liest "20 Min.", "1 Std. 20 Min." oder "1,5 h" aus einem Text. */
export const readDuration = (text) => {
  const m = /(?:(\d+(?:[.,]\d+)?)\s*(?:std\.?|stunden?|h)(?![a-zäöü]))?\s*(?:(\d+)\s*(?:min\.?|minuten?)(?![a-zäöü]))?/gi;
  for (const x of String(text).matchAll(m)) {
    const n = Math.round((x[1] ? parseFloat(x[1].replace(',', '.')) * 60 : 0) + (x[2] ? +x[2] : 0));
    if (n > 0 && n <= 1440) return { min: n, text: x[0].trim() };
  }
  return null;
};
export const fullDur = (r) => r.dur ?? readDuration(r.name)?.min ?? null;
export const minDur = (r) => r.minDur ?? readDuration(r.min)?.min ?? null;

/* ---------- Routinen ---------- */
/** Wochentage, die am Tag d galten. Spätere Änderungen schreiben die Vergangenheit nicht um. */
export const daysOn = (r, d) => {
  let days = [];
  for (const p of r.plan) if (p.from <= d) days = p.days;
  return days;
};
export const currentDays = (r) => r.plan[r.plan.length - 1].days;
export const setDays = (r, days, today) => {
  if (String(days) === String(currentDays(r))) return;
  r.plan = [...r.plan.filter((p) => p.from < today), { from: today, days }];
};
export const isPaused = (r, d) => r.pauses.some((p) => p.from <= d && d <= p.to);
/** Laut Wochenplan vorgesehen, auch wenn pausiert. */
export const isPlanned = (r, d) => (!r.ended || d < r.ended) && daysOn(r, d).includes(weekday(d));
export const isDue = (r, d) => isPlanned(r, d) && !isPaused(r, d);
export const active = (s) => s.routines.filter((r) => !r.ended);
export const dueRoutines = (s, d) => s.routines.filter((r) => isDue(r, d));
export const mark = (s, d, id) => s.log[d]?.[id] ?? null;
/** Das Ziel, zu dem die Routine am Tag d gehörte. */
export const goalOn = (r, d) => r.past.find((p) => d < p.until)?.goalId ?? r.goalId;
export const setGoal = (r, goalId, today) => {
  if (goalId === r.goalId) return;
  if (r.goalId && r.plan[0].from < today && r.past.at(-1)?.until !== today) r.past.push({ until: today, goalId: r.goalId });
  r.goalId = goalId;
};
const setIn = (map, d, id, value) => {
  const day = { ...map[d] };
  if (value) day[id] = value;
  else delete day[id];
  if (Object.keys(day).length) map[d] = day;
  else delete map[d];
};
/** Genau ein Eintrag je Routine und Tag, deshalb nie doppelt gezählt. at nur bei Abschluss am selben Tag. */
export const setMark = (s, d, id, value, at = null) => {
  setIn(s.log, d, id, value);
  setIn(s.logAt, d, id, value ? (at ?? s.logAt[d]?.[id] ?? null) : null);
};

/** none = nichts geplant, paused = pausiert, full = alles geschafft, part = teilweise, miss = nichts geschafft */
export const dayInfo = (s, d) => {
  const due = dueRoutines(s, d);
  const done = due.filter((r) => mark(s, d, r.id)).length;
  const kind = !due.length ? (s.routines.some((r) => isPlanned(r, d)) ? 'paused' : 'none') : done === due.length ? 'full' : done ? 'part' : 'miss';
  return { kind, due: due.length, done };
};
export const dayState = (s, d) => dayInfo(s, d).kind;
export const missedLast = (s, r, today) => {
  for (let i = 1; i <= 60; i++) {
    const d = addDays(today, -i);
    if (d < r.plan[0].from) return false;
    if (isDue(r, d)) return !mark(s, d, r.id);
  }
  return false;
};

/* ---------- To-dos und Tagesliste ---------- */
export const newTodo = (id, text, o = {}) => ({ id, text, prio: false, date: null, done: null, at: null, dur: null, time: null, due: null, goalId: null, step: '', moves: [], asked: false, ...o });
export const newRoutine = (id, name, from, o = {}) => ({ id, name, min: '', dur: null, minDur: null, hard: '', hardDur: null, trigger: '', prio: false, noPrio: [], goalId: null, past: [], ended: null, pauses: [], plan: [{ from, days: [1, 2, 3, 4, 5, 6, 7] }], ...o });
export const todosOn = (s, d) => s.todos.filter((t) => t.date === d);
export const overdue = (s, today) => s.todos.filter((t) => !t.done && t.date && t.date < today);
export const later = (s) => s.todos.filter((t) => !t.done && !t.date);
export const isPrio = (item, d) => !!item.prio && !(item.noPrio ?? []).includes(d);

/** Höchstens drei wichtige Einträge, alles Weitere rutscht nach unten. */
export const dayItems = (s, d) => {
  const all = [
    ...dueRoutines(s, d).map((r) => ({ kind: 'routine', item: r, prio: isPrio(r, d), done: !!mark(s, d, r.id) })),
    ...todosOn(s, d).map((t) => ({ kind: 'todo', item: t, prio: isPrio(t, d), done: !!t.done })),
  ];
  const main = all.filter((x) => x.prio).slice(0, MAX_PRIO);
  return { all, main, rest: all.filter((x) => !main.includes(x)) };
};
export const prioOn = (s, d, exceptId) => (d ? dayItems(s, d).all.filter((x) => x.prio && x.item.id !== exceptId) : []);
export const canPrioTodo = (s, date, exceptId) => prioOn(s, date, exceptId).length < MAX_PRIO;
/** Routinen, die am vollsten der gewählten Wochentage bereits wichtig sind. */
export const prioRoutines = (s, days, exceptId) => days
  .map((w) => active(s).filter((r) => r.prio && r.id !== exceptId && currentDays(r).includes(w)))
  .reduce((a, b) => (b.length > a.length ? b : a), []);
export const canPrioRoutine = (s, days, exceptId) => prioRoutines(s, days, exceptId).length < MAX_PRIO;
export const dropPrio = (x, d) => {
  if (x.kind === 'todo') x.item.prio = false;
  else x.item.noPrio = [...x.item.noPrio.filter((y) => y >= addDays(d, -7)), d];
};
/** Zählt als Verschiebung, wenn das To-do auf später oder einen kommenden Tag wandert. */
export const moveTodo = (t, date, today) => {
  if (date === t.date) return;
  if (t.date && (!date || (date > today && date > t.date))) t.moves = [...t.moves, today];
  t.date = date;
  t.done = null;
};
export const wantsHelp = (t) => t.moves.length >= 3 && !t.asked && !t.done;

export const removeRoutine = (s, id, today) => {
  const r = s.routines.find((x) => x.id === id);
  if (!r) return;
  for (const f of s.flows) f.ids = f.ids.filter((x) => x !== id);
  if (r.plan[0].from >= today) {
    s.routines = s.routines.filter((x) => x.id !== id);
    for (const d of Object.keys(s.log)) setMark(s, d, id, null);
  } else r.ended = today;
};
export const removeGoal = (s, id) => {
  s.goals = s.goals.filter((g) => g.id !== id);
  for (const x of [...s.routines, ...s.todos]) if (x.goalId === id) x.goalId = null;
};
export const freeColor = (s) => COLORS.find((c) => !s.goals.some((g) => g.color === c)) ?? COLORS[0];

/* ---------- Umzug und Prüfung ---------- */
/** Fassung 1 → 2. Verändert die Vorlage nicht und liefert bei jedem Lauf dasselbe. */
export const migrate = (raw) => {
  if (raw?.v !== 1) return raw;
  const { theme, ...rest } = raw;
  return { ...emptyState(), ...rest, v: 2, settings: { ...emptyState().settings, theme: theme ?? 'auto' } };
};

/** Prüft gespeicherte Daten und Backups streng und übernimmt nur bekannte Felder. Wirft bei ungültigen Daten. */
export const parseState = (input) => {
  const fail = () => { throw new Error('Ungültige Daten'); };
  if (!input || typeof input !== 'object') fail();
  const raw = migrate(input);
  if (raw.v !== 2) fail();
  const str = (x, max = 600) => (x == null ? '' : typeof x === 'string' && x.length <= max ? x : fail());
  const id = (x) => (typeof x === 'string' && /^[\w-]{1,60}$/.test(x) && x !== '__proto__' ? x : fail());
  const day = (x) => (typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(+utc(x)) && addDays(x, 0) === x ? x : fail());
  const time = (x) => (x == null ? null : typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x) ? x : fail());
  const mins = (x) => (x == null ? null : Number.isInteger(x) && x > 0 && x <= 1440 ? x : fail());
  const opt = (x, f) => (x == null || x === '' ? null : f(x));
  const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : fail());
  const must = (x) => (Array.isArray(x) ? x : fail());
  const map = (x, f) => (x != null && (typeof x !== 'object' || Array.isArray(x)) ? fail() : Object.fromEntries(Object.entries(x ?? {}).map(([k, v]) => f(k, v))));
  const pick = (x, list, other) => (list.includes(x) ? x : other);

  // Aus der früheren «Reiseroute» wird die Rakete.
  const motif = (m) => (m === 'route' ? 'rocket' : pick(m, MOTIFS, MOTIFS[0]));
  const goals = must(raw.goals).map((g) => ({
    id: id(g.id), name: str(g.name), why: str(g.why), color: pick(g.color, COLORS, COLORS[0]), icon: pick(g.icon, GOAL_ICONS, GOAL_ICONS[0]),
    message: str(g.message), msgDay: opt(g.msgDay, day),
    journey: g.journey ? { motif: motif(g.journey.motif), from: opt(g.journey.from, day), place: str(g.journey.place), days: opt(g.journey.days, (x) => (Number.isInteger(x) && x >= 1 && x <= 730 ? x : fail())), seen: Number.isInteger(g.journey.seen) && g.journey.seen > 0 ? g.journey.seen : 0 } : null,
  }));
  if (goals.length > MAX_GOALS) fail();
  const goal = (x) => (goals.some((g) => g.id === x) ? x : null);
  const routines = must(raw.routines).map((r) => {
    const plan = must(r.plan).map((p) => ({ from: day(p.from), days: must(p.days).map((w) => (Number.isInteger(w) && w >= 1 && w <= 7 ? w : fail())) }));
    if (!plan.length) fail();
    return {
      id: id(r.id), name: str(r.name), min: str(r.min), dur: mins(r.dur), minDur: mins(r.minDur), hard: str(r.hard), hardDur: mins(r.hardDur),
      trigger: str(r.trigger), prio: !!r.prio, noPrio: arr(r.noPrio).map(day), goalId: goal(r.goalId),
      past: arr(r.past).map((p) => ({ until: day(p.until), goalId: id(p.goalId) })), ended: opt(r.ended, day),
      pauses: arr(r.pauses).map((p) => ({ id: id(p.id), from: day(p.from), to: day(p.to) })), plan,
    };
  });
  const todos = must(raw.todos).map((t) => ({
    id: id(t.id), text: str(t.text), prio: !!t.prio, date: opt(t.date, day), done: opt(t.done, day), at: time(t.at), dur: mins(t.dur), time: time(t.time),
    due: opt(t.due, day), goalId: goal(t.goalId), step: str(t.step), moves: arr(t.moves).map(day), asked: !!t.asked,
  }));
  if (!raw.log || typeof raw.log !== 'object') fail();
  const log = map(raw.log, (d, marks) => [day(d), map(marks, (k, v) => [id(k), v === 'full' || v === 'min' ? v : fail()])]);
  const logAt = map(raw.logAt, (d, marks) => [day(d), map(marks, (k, v) => [id(k), time(v)])]);
  const known = (x) => routines.some((r) => r.id === x);
  const sessions = arr(raw.sessions).map((x) => ({
    id: id(x.id), day: day(x.day), kind: x.kind === 'todo' ? 'todo' : 'routine', ref: id(x.ref), goalId: opt(x.goalId, id),
    ms: Number.isFinite(x.ms) && x.ms >= 0 && x.ms <= 864e5 ? Math.round(x.ms) : fail(), manual: !!x.manual,
  }));
  const flows = arr(raw.flows).map((f) => ({ id: id(f.id), name: str(f.name), when: pick(f.when, ['morning', 'evening', ''], ''), ids: arr(f.ids).map(id).filter(known) }));
  const templates = arr(raw.templates).map((t) => ({ id: id(t.id), text: str(t.text), dur: mins(t.dur) }));
  const trips = arr(raw.trips).map((t) => ({ id: id(t.id), name: str(t.name), motif: motif(t.motif), place: str(t.place), to: day(t.to) }));
  const ids = [...goals, ...routines, ...todos, ...flows, ...templates, ...sessions, ...trips].map((x) => x.id);
  if (new Set(ids).size !== ids.length) fail();
  const n = (x) => (Number.isFinite(x) && x >= 0 ? x : fail());
  const set = raw.settings ?? {};
  const dy = raw.day ?? {};
  return {
    v: 2,
    settings: {
      name: str(set.name, 60), theme: pick(set.theme, ['auto', 'light', 'dark'], 'auto'), budget: mins(set.budget),
      ...Object.fromEntries(Object.entries(SWITCHES).map(([k, v]) => [k, typeof set[k] === 'boolean' ? set[k] : v])),
    },
    goals, routines, todos, log, logAt,
    notes: map(raw.notes, (d, x) => [day(d), str(x)]), good: map(raw.good, (d, x) => [day(d), !!x]),
    sessions, flows, templates, awards: map(raw.awards, (k, d) => [id(k), day(d)]), trips,
    challenges: map(raw.challenges, (w, c) => [day(w), {
      type: pick(c.type, ['time', 'count', 'early', 'moved'], 'count'), ref: opt(c.ref, id), target: n(c.target), text: str(c.text), status: pick(c.status, ['active', 'skipped'], 'skipped'),
    }]),
    reviews: map(raw.reviews, (w, x) => [day(w), pick(x, ['seen', 'taken', 'dropped'], 'seen')]),
    day: { date: opt(dy.date, day), energy: pick(dy.energy, ['low', 'normal', 'high', 'skip'], null), free: mins(dy.free), budget: mins(dy.budget), list: !!dy.list },
  };
};

/* ---------- Widget ---------- */
/** Nur was das Widget braucht: keine Notizen, Begründungen, Nachrichten, Statistiken oder alten To-dos. */
const FILLER = /^(bitte|noch|unbedingt|endlich|dann|auch|einfach|mal)$/i, ARTICLE = /^(der|die|das|den|dem|des|eine?|einen|einem|einer|meine?|meinen|meinem|meiner)$/i;
const DANGLING = /^(&|und|oder|für|mit|von|vom|zu|zum|zur|im|in|ins|am|an|auf|bei|beim|bis|nach|vor|über|unter|aus|wegen|ohne|um)$/i;
const ABBR = { und: '&', Minuten: 'Min.', Minute: 'Min.', Stunden: 'Std.', Stunde: 'Std.', Januar: 'Jan.', Februar: 'Feb.', August: 'Aug.', September: 'Sept.', Oktober: 'Okt.', November: 'Nov.', Dezember: 'Dez.' };
/** Kürzt einen Namen für die Widgets auf höchstens max Zeichen: zuerst Nebensächliches weg, dann an einer Wortgrenze kürzen. */
export function brief(text, max = 30) {
  const s = shorten(text, max), first = text.trim()[0] ?? '';
  return /[A-ZÄÖÜ]/.test(first) ? s[0].toUpperCase() + s.slice(1) : s;
}
function shorten(text, max) {
  const len = (x) => [...x].length;
  let s = text.trim().replace(/\s+/g, ' ');
  if (len(s) <= max) return s;
  s = s.replace(/ ?\([^)]*\)/g, '').trim() || s;
  // Das letzte Wort und Zahlen wie «3 mal» bleiben immer stehen.
  const without = (re) => s.split(' ').filter((w, i, all) => i === all.length - 1 || !re.test(w) || /^\d+$/.test(all[i - 1] ?? '')).join(' ');
  for (const step of [() => without(FILLER), () => without(ARTICLE), () => s.split(' ').map((w) => (Object.hasOwn(ABBR, w) ? ABBR[w] : w)).join(' ')]) {
    if (len(s) <= max) return s;
    s = step();
  }
  if (len(s) <= max) return s;
  const words = s.split(' '), last = words[words.length - 1];
  const head = (room) => {
    const out = [];
    for (const w of words) { if (len([...out, w].join(' ')) > room) break; out.push(w); }
    while (out.length > 1 && DANGLING.test(out[out.length - 1])) out.pop();
    const a = out.join(' ').replace(/[,;:–-]+$/, '');
    // Folgt ein sehr langes Wort, bliebe sonst fast nichts übrig: dann mitten im Wort kürzen.
    return len(a) < room * 0.4 ? { a: [...s].slice(0, room).join('').trim(), cut: true } : { a };
  };
  // Im Deutschen steht die Tätigkeit oft am Schluss: «Geschenk … besorgen».
  if (words.length > 2 && len(last) <= max / 2 && /^[a-zäöü]+(en|ern|eln)$/.test(last)) {
    const { a, cut } = head(max - len(last) - 3);
    return `${a}${cut ? '' : ' '}… ${last}`;
  }
  return `${head(max - 1).a}…`;
}
export const widgetView = (s, today) => ({
  v: 2,
  goals: s.goals.map((g) => ({ id: g.id, name: '', color: g.color })),
  routines: active(s).map((r) => ({ id: r.id, name: r.name, prio: r.prio, noPrio: r.noPrio.filter((d) => d >= today), goalId: r.goalId, pauses: r.pauses.filter((p) => p.to >= today), plan: r.plan.slice(-1) })),
  todos: s.todos.filter((t) => t.date && (!t.done || t.date >= today)).map((t) => ({ id: t.id, text: t.text, prio: t.prio, date: t.date, done: t.done })),
  log: s.log[today] ? { [today]: s.log[today] } : {},
});
/** Haken aus dem Widget. Unbekannte oder gelöschte Einträge werden übergangen. */
export const applyOps = (s, ops) => {
  for (const o of ops) {
    if (!/^\d{4}-\d\d-\d\d$/.test(o.day)) continue;
    const at = /^([01]\d|2[0-3]):[0-5]\d$/.test(o.at) ? o.at : null;
    if (o.kind === 'todo') {
      const t = s.todos.find((x) => x.id === o.id);
      if (t && !!t.done !== !!o.on) { t.done = o.on ? o.day : null; t.at = o.on ? at : null; }
    } else if (o.kind === 'routine' && s.routines.some((r) => r.id === o.id)) {
      setMark(s, o.day, o.id, o.on ? (mark(s, o.day, o.id) ?? 'full') : null, at);
    }
  }
};
