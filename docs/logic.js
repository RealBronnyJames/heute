// Reine Logik ohne DOM und ohne Speicherzugriff. Tage sind Texte der Form "2026-12-28".
export const MAX_PRIO = 3;
export const MAX_GOALS = 3;
export const COLORS = ['blue', 'orange', 'green'];

export const emptyState = () => ({ v: 1, goals: [], routines: [], todos: [], log: {}, theme: 'auto' });

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const utc = (d) => new Date(`${d}T12:00:00Z`);
export const addDays = (d, n) => {
  const x = utc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
/** 1 = Montag bis 7 = Sonntag */
export const weekday = (d) => utc(d).getUTCDay() || 7;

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
export const isDue = (r, d) => (!r.ended || d < r.ended) && daysOn(r, d).includes(weekday(d));
export const active = (s) => s.routines.filter((r) => !r.ended);
export const dueRoutines = (s, d) => s.routines.filter((r) => isDue(r, d));
export const mark = (s, d, id) => s.log[d]?.[id] ?? null;

export const setMark = (s, d, id, value) => {
  const day = { ...s.log[d] };
  if (value) day[id] = value;
  else delete day[id];
  if (Object.keys(day).length) s.log[d] = day;
  else delete s.log[d];
};

/** none = nichts geplant, full = alles geschafft, part = teilweise, miss = nichts geschafft */
export const dayState = (s, d) => {
  const due = dueRoutines(s, d);
  if (!due.length) return 'none';
  const done = due.filter((r) => mark(s, d, r.id)).length;
  return done === due.length ? 'full' : done ? 'part' : 'miss';
};

/** Wurde die Routine beim letzten geplanten Mal ausgelassen? */
export const missedLast = (s, r, today) => {
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, -i);
    if (isDue(r, d)) return !mark(s, d, r.id);
  }
  return false;
};

export const todosOn = (s, d) => s.todos.filter((t) => t.date === d);
export const overdue = (s, today) => s.todos.filter((t) => !t.done && t.date && t.date < today);
export const later = (s) => s.todos.filter((t) => !t.done && !t.date);

/** Höchstens drei wichtige Einträge, alles Weitere rutscht nach unten. */
export const dayItems = (s, d) => {
  const all = [
    ...dueRoutines(s, d).map((r) => ({ kind: 'routine', item: r, done: !!mark(s, d, r.id) })),
    ...todosOn(s, d).map((t) => ({ kind: 'todo', item: t, done: !!t.done })),
  ];
  const main = all.filter((x) => x.item.prio).slice(0, MAX_PRIO);
  return { all, main, rest: all.filter((x) => !main.includes(x)) };
};

export const canPrioTodo = (s, date, exceptId) =>
  !date || dayItems(s, date).all.filter((x) => x.item.prio && x.item.id !== exceptId).length < MAX_PRIO;
export const canPrioRoutine = (s, days, exceptId) =>
  days.every((w) => active(s).filter((r) => r.prio && r.id !== exceptId && currentDays(r).includes(w)).length < MAX_PRIO);

export const removeRoutine = (s, id, today) => {
  const r = s.routines.find((x) => x.id === id);
  if (!r) return;
  if (r.plan[0].from >= today) {
    s.routines = s.routines.filter((x) => x.id !== id);
    for (const d of Object.keys(s.log)) setMark(s, d, id, null);
  } else r.ended = today;
};
export const removeGoal = (s, id) => {
  s.goals = s.goals.filter((g) => g.id !== id);
  for (const r of s.routines) if (r.goalId === id) r.goalId = null;
};
export const freeColor = (s) => COLORS.find((c) => !s.goals.some((g) => g.color === c)) ?? COLORS[0];

/** Prüft ein Backup streng und übernimmt nur bekannte Felder. Wirft bei ungültigen Daten. */
export const parseState = (raw) => {
  const fail = () => { throw new Error('Ungültige Daten'); };
  const str = (x, max = 300) => (typeof x === 'string' && x.length <= max ? x : fail());
  const id = (x) => (typeof x === 'string' && /^[\w-]{1,60}$/.test(x) && x !== '__proto__' ? x : fail());
  const day = (x) => (typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(+utc(x)) && addDays(x, 0) === x ? x : fail());
  const arr = (x) => (Array.isArray(x) ? x : fail());
  if (!raw || typeof raw !== 'object' || raw.v !== 1) fail();
  const goals = arr(raw.goals).map((g) => ({
    id: id(g.id), name: str(g.name), why: str(g.why ?? ''), color: COLORS.includes(g.color) ? g.color : COLORS[0],
  }));
  if (goals.length > MAX_GOALS) fail();
  const routines = arr(raw.routines).map((r) => {
    const plan = arr(r.plan).map((p) => ({
      from: day(p.from),
      days: arr(p.days).map((w) => (Number.isInteger(w) && w >= 1 && w <= 7 ? w : fail())),
    }));
    if (!plan.length) fail();
    return {
      id: id(r.id), name: str(r.name), min: str(r.min ?? ''), prio: !!r.prio, plan,
      goalId: goals.some((g) => g.id === r.goalId) ? r.goalId : null,
      ended: r.ended ? day(r.ended) : null,
    };
  });
  const todos = arr(raw.todos).map((t) => ({
    id: id(t.id), text: str(t.text), prio: !!t.prio,
    date: t.date ? day(t.date) : null, done: t.done ? day(t.done) : null,
  }));
  const ids = [...goals, ...routines, ...todos].map((x) => x.id);
  if (new Set(ids).size !== ids.length) fail();
  if (!raw.log || typeof raw.log !== 'object') fail();
  const log = {};
  for (const [d, marks] of Object.entries(raw.log)) {
    log[day(d)] = Object.fromEntries(
      Object.entries(marks ?? {}).map(([k, v]) => [id(k), v === 'full' || v === 'min' ? v : fail()]),
    );
  }
  return { v: 1, goals, routines, todos, log, theme: ['auto', 'light', 'dark'].includes(raw.theme) ? raw.theme : 'auto' };
};
