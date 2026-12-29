// Auswertungen. Alles wird aus den Einträgen berechnet, nichts doppelt gespeichert.
import { addDays, monday, isDue, mark, goalOn, dayItems, isPrio, currentDays, fullDur, active } from './logic.js';
import { album } from './welten/plan.js';

const range = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
/** Fällige Termine. Der laufende Tag zählt erst, wenn die Einheit erledigt ist. */
export const units = (s, r, from, to, today) => range(from > r.plan[0].from ? from : r.plan[0].from, to < today ? to : today)
  .filter((d) => isDue(r, d) && (d < today || mark(s, d, r.id)))
  .map((day) => ({ day, r, mark: mark(s, day, r.id) }));

/** Serie über geplante Termine, freie und pausierte Tage unterbrechen nicht. */
export const streaks = (s, r, today) => {
  let run = 0, best = 0, bestDay = null;
  for (const u of units(s, r, r.plan[0].from, today, today)) {
    run = u.mark ? run + 1 : 0;
    if (run > best) { best = run; bestDay = u.day; }
  }
  return { current: run, best, bestDay };
};
const sum = (list) => ({ due: list.length, done: list.filter((u) => u.mark).length, short: list.filter((u) => u.mark === 'min').length });
export const consistency = (s, r, today) => sum(units(s, r, addDays(today, -29), today, today));

/** Je Eintrag und Tag gilt die bestätigte Angabe, sonst die gemessene Zeit. So zählt nichts doppelt. */
export const timeMs = (s, test) => {
  const per = {};
  for (const x of s.sessions) {
    if (!test(x)) continue;
    const p = (per[`${x.day}|${x.ref}`] ??= { measured: 0, manual: null });
    if (x.manual) p.manual = x.ms;
    else p.measured += x.ms;
  }
  return Object.values(per).reduce((a, p) => a + (p.manual ?? p.measured), 0);
};
export const goalTime = (s, id, from = '0000', to = '9999') => timeMs(s, (x) => x.goalId === id && x.day >= from && x.day <= to);
export const routineStats = (s, r, today) => {
  const all = Object.entries(s.log).filter(([d, m]) => d <= today && m[r.id]);
  return { ...streaks(s, r, today), last30: consistency(s, r, today), units: all.length, short: all.filter(([, m]) => m[r.id] === 'min').length, ms: timeMs(s, (x) => x.ref === r.id) };
};

/** Tage mit mindestens einer abgeschlossenen Routine des Ziels, aufsteigend. */
export const activeDays = (s, goalId, from) => Object.keys(s.log)
  .filter((d) => (!from || d >= from) && s.routines.some((r) => s.log[d][r.id] && goalOn(r, d) === goalId)).sort();
export const journeyDays = (s, g) => activeDays(s, g.id, g.journey?.from).length;

const between = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
export const DEFAULT_DAYS = 90;
/** Papierwelt eines Ziels: Sie richtet sich nach Kalendertagen, damit nie mehr als 4 Tage bis zum nächsten Bild vergehen. */
export const worldOf = (g, today) => {
  if (!g.journey) return null;
  const from = g.journey.from ?? today, days = g.journey.days ?? DEFAULT_DAYS, list = album(g.journey.motif, days);
  const day = Math.max(1, between(from, today) + 1), due = list.filter((p) => p.day <= day).length, seen = Math.min(g.journey.seen ?? 0, due);
  const next = list[due] ?? null, end = addDays(from, days - 1);
  return { list, from, days, day: Math.min(day, days), due, seen, total: list.length, pic: list[Math.max(0, seen - 1)], nextDay: next && addDays(from, next.day - 1), end, done: due === list.length && seen === due };
};
/** Ergänzt Beginn und Dauer bei Reisen aus älteren Fassungen. Liefert true, wenn sich etwas geändert hat. */
export const startWorlds = (s, today) => {
  let changed = false;
  for (const g of s.goals) if (g.journey && (!g.journey.from || !g.journey.days)) {
    const first = activeDays(s, g.id, addDays(today, -28))[0];
    g.journey.from ??= first && first < today ? first : today;
    g.journey.days ??= DEFAULT_DAYS;
    changed = true;
  }
  return changed;
};
/** Fällige, noch nicht gezeigte Bilder aller Ziele. */
export const newPictures = (s, today) => (s.settings.journeys ? s.goals : []).flatMap((g) => {
  const w = worldOf(g, today);
  return w ? w.list.slice(w.seen, w.due).map((pic, i) => ({ g, pic, no: w.seen + i + 1, total: w.total, day: pic.day, days: w.days, prev: pic.before ? w.list[w.seen + i - 1] : null })) : [];
});

export const weekCount = (s, r, week, today) => units(s, r, week, addDays(week, 6), today).filter((u) => u.mark).length;
const firstDay = (s) => [...s.routines.map((r) => r.plan[0].from), ...Object.keys(s.log), ...s.todos.map((t) => t.done).filter(Boolean), ...s.sessions.map((x) => x.day)].sort()[0] ?? null;
export const isPerfect = (s, week, today) => {
  const end = addDays(week, 6);
  if (end >= today) return false;
  const u = s.routines.flatMap((r) => units(s, r, week, end, today));
  return u.length > 0 && u.every((x) => x.mark);
};
/** Woche bis zum Tag "bis", dazu dieselben Wochentage der Vorwoche. */
export const weekStats = (s, week, today) => {
  const end = addDays(week, 6);
  const to = end < today ? end : today;
  const part = (from, until) => ({
    ...sum(s.routines.flatMap((r) => units(s, r, from, until, today))),
    todos: s.todos.filter((t) => t.done && t.done >= from && t.done <= until).length,
    ms: timeMs(s, (x) => x.day >= from && x.day <= until),
    goals: s.goals.map((g) => ({ id: g.id, name: g.name, ms: goalTime(s, g.id, from, until) })),
  });
  const first = firstDay(s);
  const before = addDays(week, -7);
  return { ...part(week, to), running: end >= today, prev: first && first <= before ? part(before, addDays(to, -7)) : null };
};
/** Schönster Punkt der Woche: neues Bild, Rekord oder als positiv markierte Notiz. */
export const weekHighlight = (s, week, today) => {
  const inWeek = (d) => d && d >= week && d <= addDays(week, 6);
  if (s.settings.journeys) for (const g of s.goals.filter((x) => x.journey)) {
    const w = worldOf(g, today);
    const pic = w.list.slice(0, w.seen).findLast((p) => inWeek(addDays(w.from, p.day - 1)));
    if (pic) return { kind: 'picture', goal: g, pic };
  }
  const rec = s.routines.map((r) => ({ r, ...streaks(s, r, today) })).filter((x) => x.best >= 3 && inWeek(x.bestDay)).sort((a, b) => b.best - a.best)[0];
  if (rec) return { kind: 'record', routine: rec.r, best: rec.best };
  const d = Object.keys(s.good).filter((x) => s.good[x] && s.notes[x] && inWeek(x)).sort().at(-1);
  return d ? { kind: 'note', day: d, text: s.notes[d] } : null;
};

/* ---------- Auszeichnungen ---------- */
export const AWARDS = {
  start: ['Der Anfang', 'Deine erste Routine ist geschafft. So beginnt jede Reise.'],
  comeback: ['Comeback', 'Du bist nach einer Lücke wieder eingestiegen. Genau das zählt.'],
  discipline: ['Disziplin', '30 geplante Einheiten geschafft. Du kannst dich auf dich verlassen.'],
  anyway: ['Trotzdem', 'Fünfmal hast du die Kurzversion gemacht, statt es sein zu lassen.'],
  hundred: ['100 Stunden', '100 Stunden für ein einziges Ziel. Das bleibt.'],
  perfect: ['Perfekte Woche', 'Eine ganze Woche lang alles Geplante geschafft.'],
};
/** Tag, an dem die Bedingung zum ersten Mal erfüllt war. */
export const awardDays = (s, today) => {
  const all = s.routines.flatMap((r) => units(s, r, r.plan[0].from, today, today)).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const done = all.filter((u) => u.mark);
  const back = s.routines.flatMap((r) => { const u = units(s, r, r.plan[0].from, today, today); return u.filter((x, i) => i && x.mark && !u[i - 1].mark).map((x) => x.day); }).sort()[0];
  let hundred = null;
  for (const id of new Set(s.sessions.map((x) => x.goalId).filter(Boolean))) {
    if (goalTime(s, id) < 360e6) continue;
    const day = [...new Set(s.sessions.filter((x) => x.goalId === id).map((x) => x.day))].sort().find((d) => goalTime(s, id, '0000', d) >= 360e6);
    if (!hundred || day < hundred) hundred = day;
  }
  let perfect = null;
  if (all.length) for (let w = monday(all[0].day); addDays(w, 6) < today && !perfect; w = addDays(w, 7)) if (isPerfect(s, w, today)) perfect = addDays(w, 6);
  return { start: Object.keys(s.log).sort()[0], comeback: back, discipline: done[29]?.day, anyway: done.filter((u) => u.mark === 'min')[4]?.day, hundred, perfect };
};
/** Trägt neue Auszeichnungen ein und liefert sie. Einmal erhalten bleibt erhalten. */
export const grantAwards = (s, today) => {
  const fresh = Object.entries(awardDays(s, today)).filter(([k, d]) => d && !s.awards[k]);
  for (const [k, d] of fresh) s.awards[k] = d;
  return fresh.map(([k]) => k);
};

/* ---------- Wochenchallenge ---------- */
export const challengeIdeas = (s, today) => {
  const week = monday(today), end = addDays(week, 6), rest = range(today, end);
  const ideas = [];
  const t = s.todos.filter((x) => !x.done && x.moves.length >= 2).sort((a, b) => b.moves.length - a.moves.length)[0];
  if (t) ideas.push({ type: 'moved', ref: t.id, target: 1, text: `«${t.text}» diese Woche erledigen` });
  for (const g of s.goals) {
    const own = active(s).filter((r) => r.goalId === g.id);
    const mins = own.reduce((a, r) => a + (fullDur(r) ?? 0) * rest.filter((d) => isDue(r, d)).length, 0);
    const target = Math.floor(mins / 15) * 15;
    if (target >= 30) ideas.push({ type: 'time', ref: g.id, target, text: `${target >= 60 ? `${Math.floor(target / 60)} Std.${target % 60 ? ` ${target % 60} Min.` : ''}` : `${target} Min.`} Fokuszeit für «${g.name}»` });
    const r = own.find((x) => rest.filter((d) => isDue(x, d)).length >= 2);
    if (r) { const n = Math.min(5, rest.filter((d) => isDue(r, d)).length); ideas.push({ type: 'count', ref: r.id, target: n, text: `${n}-mal «${r.name}»` }); }
  }
  const days = rest.filter((d) => dayItems(s, d).all.some((x) => x.prio)).length;
  if (days >= 2) ideas.push({ type: 'early', ref: null, target: Math.min(5, days), text: `An ${Math.min(5, days)} Tagen vor 12 Uhr etwas Wichtiges abschliessen` });
  return ideas;
};
export const challengeProgress = (s, week, c, today) => {
  const end = addDays(week, 6), inWeek = (d) => d >= week && d <= end;
  let now = 0;
  if (c.type === 'time') now = Math.floor(goalTime(s, c.ref, week, end) / 60000);
  else if (c.type === 'moved') now = s.todos.some((t) => t.id === c.ref && t.done && inWeek(t.done)) ? 1 : 0;
  else if (c.type === 'count') { const r = s.routines.find((x) => x.id === c.ref); now = r ? weekCount(s, r, week, today) : 0; }
  else now = range(week, end).filter((d) => s.todos.some((t) => t.prio && t.done === d && t.at && t.at < '12:00') || s.routines.some((r) => isPrio(r, d) && mark(s, d, r.id) && s.logAt[d]?.[r.id] < '12:00')).length;
  return { now: Math.min(now, c.target), target: c.target, done: now >= c.target };
};

/* ---------- Ein Vorschlag für die nächste Woche ---------- */
export const weekTip = (s, week, today) => {
  const end = addDays(week, 6);
  const inWeek = (d) => d >= week && d <= end;
  const t = s.todos.filter((x) => !x.done).map((x) => ({ x, n: x.moves.filter(inWeek).length })).filter((y) => y.n >= 2).sort((a, b) => b.n - a.n)[0];
  if (t) return { kind: 'todo', ref: t.x.id, text: `Du hast «${t.x.text}» diese Woche ${t.n}-mal verschoben. Möchtest du am Montag mit nur fünf Minuten beginnen?` };
  const r = active(s).map((x) => ({ x, u: units(s, x, week, end, today) })).map(({ x, u }) => ({ x, due: u.length, miss: u.filter((y) => !y.mark) }))
    .filter((y) => y.miss.length >= 2).sort((a, b) => b.miss.length - a.miss.length)[0];
  if (r && !r.x.trigger) return { kind: 'trigger', ref: r.x.id, text: `«${r.x.name}» ist diese Woche ${r.miss.length} von ${r.due} Mal ausgefallen. Möchtest du nächste Woche fünf Minuten direkt nach dem Frühstück ausprobieren?` };
  if (r && currentDays(r.x).length > 1) {
    const day = new Date(`${r.miss.at(-1).day}T12:00:00Z`).getUTCDay() || 7;
    return { kind: 'days', ref: r.x.id, day, text: `«${r.x.name}» ist diese Woche ${r.miss.length} von ${r.due} Mal ausgefallen. Möchtest du den ${['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'][day - 1]} vorerst freilassen?` };
  }
  const w = weekStats(s, week, today);
  if (w.due >= 3 && w.done / w.due >= 0.8) return { kind: 'keep', text: `Du hast ${w.done} von ${w.due} Einheiten geschafft. Behalte deinen Plan nächste Woche unverändert bei.` };
  return null;
};
