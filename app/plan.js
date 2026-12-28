// Vorschlag, Zeitplanung und Schnellerfassung. Einfache, nachvollziehbare Regeln, alles lokal.
import { addDays, weekday, monday, dayItems, fullDur, minDur, readDuration, active, isDue, mark } from './logic.js';
import { weekCount } from './stats.js';

const minutesOf = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
export const say = (m) => (m == null ? 'Dauer unbekannt' : m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`);

export const variants = (x) => (x.kind === 'routine'
  ? [{ v: 'full', label: x.item.name, dur: fullDur(x.item) }, ...(x.item.min ? [{ v: 'min', label: x.item.min, dur: minDur(x.item) }] : []), ...(x.item.hard ? [{ v: 'hard', label: x.item.hard, dur: x.item.hardDur }] : [])]
  : [{ v: 'full', label: x.item.text, dur: x.item.dur }]);
/** Kürzester bekannter Wert für die Zeitplanung ist die reguläre Dauer. */
export const durOf = (x) => variants(x)[0].dur;

/**
 * Genau ein Vorschlag. Reihenfolge: passt in die Zeit, Frist, wichtig, Tagesform, offenes Wochenziel, eigene Reihenfolge.
 * Ergebnis { x, variant, why } oder { x, none: true }, wenn nichts passt, oder null, wenn nichts offen ist.
 */
export const suggest = (s, { today, now, free = null, energy = null, skip = [] }) => {
  const n = minutesOf(now);
  const open = dayItems(s, today).all.filter((x) => !x.done && !(x.item.time && minutesOf(x.item.time) > n + 60));
  if (!open.length) return null;
  const rows = open.map((x, i) => {
    const vs = variants(x);
    const fits = (v) => free == null || (v.dur != null && v.dur <= free);
    const ok = vs.filter(fits);
    const by = (k) => ok.find((v) => v.v === k);
    const plain = ok.filter((v) => v.v !== 'hard');
    let variant = energy === 'low' ? by('min') ?? by('full') : energy === 'high' ? by('hard') ?? by('full') ?? by('min') : by('full') ?? by('min');
    if (energy === 'low' && plain.length > 1) variant = [...plain].sort((a, b) => (a.dur ?? 999) - (b.dur ?? 999) || (a.v === 'min' ? -1 : 1))[0];
    const unknown = !variant && vs.some((v) => v.dur == null);
    if (unknown) variant = vs.find((v) => v.dur == null);
    const t = x.item;
    const soon = t.time ? minutesOf(t.time) <= n + 60 : false;
    const due = t.due && t.due <= addDays(today, 1);
    const units = x.kind === 'routine' ? weekCount(s, t, monday(today), today) : 0;
    const light = variant && (variant.v === 'min' || (variant.dur != null && variant.dur <= 10));
    return { x, i, variant, soon, due, units,
      key: [variant ? (unknown ? 1 : 0) : 2, soon || due ? 0 : 1, x.prio ? 0 : 1, energy === 'low' ? (light ? 0 : 1) : energy === 'high' ? (variant?.v === 'hard' ? 0 : 1) : 0, x.kind === 'routine' && t.goalId ? 0 : 1, i] };
  }).sort((a, b) => { const k = a.key.findIndex((v, j) => v !== b.key[j]); return k < 0 ? 0 : a.key[k] - b.key[k]; });
  const usable = rows.filter((r) => r.variant);
  const pool = usable.length ? usable : rows;
  // «Andere Aufgabe» geht der Reihe nach durch und beginnt danach von vorn.
  const r = pool.find((y) => !skip.includes(y.x.item.id)) ?? pool[0];
  const wrapped = pool.every((y) => skip.includes(y.x.item.id));
  if (!usable.length) return { x: r.x, none: true, wrapped, count: pool.length };
  const t = r.x.item;
  const why = [];
  if (r.soon) why.push(`Geplant um ${t.time} Uhr.`);
  else if (r.due) why.push(t.due < today ? 'Die Frist ist vorbei.' : t.due === today ? 'Die Frist ist heute.' : 'Die Frist ist morgen.');
  if (r.x.prio) why.push('Das ist heute wichtig.');
  if (r.variant.v === 'min') why.push(energy === 'low' ? 'Die Kurzversion passt zu wenig Energie.' : 'Die Kurzversion passt in deine Zeit.');
  if (r.variant.v === 'hard') why.push('Heute ist Energie für mehr da.');
  if (r.x.kind === 'routine') why.push(`Damit schaffst du deine ${r.units ? `${r.units + 1}.` : 'erste'} Einheit dieser Woche.`);
  if (r.variant.dur == null && free) why.push('Die Dauer ist nicht hinterlegt.');
  if (!why.length) why.push(free && r.variant.dur != null ? `Das passt in deine ${free} Minuten.` : 'Das ist als Nächstes an der Reihe.');
  return { x: r.x, variant: r.variant, why: why.slice(0, 2).join(' '), wrapped, count: pool.length };
};

/** Geplante Restdauer und passende Verschiebungen, wenn es zu viel ist. */
export const workload = (s, today, budget) => {
  const open = dayItems(s, today).all.filter((x) => !x.done);
  const planned = open.reduce((a, x) => a + (durOf(x) ?? 0), 0);
  const over = budget == null ? 0 : Math.max(0, planned - budget);
  const movable = open.filter((x) => x.kind === 'todo' && x.item.dur && !x.prio && !x.item.time && !(x.item.due && x.item.due <= today)).sort((a, b) => b.item.dur - a.item.dur);
  const picks = [];
  let left = over;
  const one = [...movable].reverse().find((x) => x.item.dur >= over);
  if (over && one) { picks.push(one.item.id); left = 0; }
  else for (const x of movable) if (left > 0) { picks.push(x.item.id); left -= x.item.dur; }
  return { open: open.length, planned, unknown: open.filter((x) => durOf(x) == null).length, over, movable: movable.map((x) => x.item), picks, left: Math.max(0, left) };
};

/* ---------- Schnellerfassung ---------- */
const WD = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'];
const MON = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const B = '(?<![\\wäöüÄÖÜ])', E = '(?![\\wäöüÄÖÜ])';
const DATE = `(übermorgen|(?<!(?:heute|am|jeden|guten|diesen)\\s)morgen|heute(?!\\s+morgen${E})|(?:nächsten\\s+)?(?:${WD.join('|')})|in\\s+\\d{1,3}\\s+tagen|\\d{1,2}\\.\\s?(?:\\d{1,2}\\.(?:\\s?\\d{4})?|(?:${MON.join('|')})(?:\\s+\\d{4})?))`;
const readDate = (word, today) => {
  const w = word.toLowerCase().replace(/\s+/g, ' ');
  if (w === 'heute') return today;
  if (w === 'morgen') return addDays(today, 1);
  if (w === 'übermorgen') return addDays(today, 2);
  let m = /^in (\d+) tagen$/.exec(w);
  if (m) return addDays(today, +m[1]);
  m = /^(nächsten )?([a-z]+)$/.exec(w);
  if (m && WD.includes(m[2])) {
    const diff = (WD.indexOf(m[2]) + 1 - weekday(today) + 7) % 7;
    return addDays(today, diff || (m[1] ? 7 : 0));
  }
  m = /^(\d{1,2})\. ?(?:(\d{1,2})\.|([a-zä]+))(?: ?(\d{4}))?$/.exec(w);
  if (!m) return null;
  const mo = m[2] ? +m[2] : MON.indexOf(m[3]) + 1;
  const make = (y) => {
    const d = new Date(Date.UTC(y, mo - 1, +m[1], 12));
    return d.getUTCMonth() === mo - 1 && d.getUTCDate() === +m[1] ? d.toISOString().slice(0, 10) : null;
  };
  const y = +today.slice(0, 4);
  const d = make(m[4] ? +m[4] : y);
  return m[4] ? d : !d || d < today ? make(y + 1) ?? d : d;
};
/** Erkennt Tag, Frist («bis Freitag»), Uhrzeit, Dauer und «wichtig». Unklares bleibt im Text stehen. */
export const readQuick = (input, today) => {
  const out = { text: input.trim(), date: null, due: null, time: null, dur: null, prio: false, found: [] };
  let rest = ` ${out.text} `;
  const cut = (part) => { rest = rest.replace(part, ' '); };
  const due = [...rest.matchAll(new RegExp(`${B}bis\\s+(?:am\\s+|zum\\s+)?${DATE}${E}`, 'gi'))];
  if (due.length === 1) {
    const d = readDate(due[0][1], today);
    if (d) { out.due = d; out.found.push('due'); cut(due[0][0]); }
  }
  const dates = [...rest.matchAll(new RegExp(`${B}(?:am\\s+)?${DATE}(?![\\wäöüÄÖÜ])`, 'gi'))].filter((m) => !/bis\s+(?:am\s+|zum\s+)?$/i.test(rest.slice(0, m.index)));
  if (dates.length === 1) {
    const d = readDate(dates[0][1], today);
    if (d) { out.date = d; out.found.push('date'); cut(dates[0][0]); }
  }
  const dur = readDuration(rest);
  if (dur) { out.dur = dur.min; out.found.push('dur'); cut(new RegExp(`(?:für\\s+)?${dur.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')); }
  const times = [...rest.matchAll(new RegExp(`${B}(?:um\\s+|ab\\s+)?([01]?\\d|2[0-3])(?:[:.]([0-5]\\d))?\\s*uhr${E}|${B}(?:um\\s+|ab\\s+)?([01]?\\d|2[0-3]):([0-5]\\d)${E}`, 'gi'))];
  if (times.length === 1) {
    const m = times[0];
    out.time = `${(m[1] ?? m[3]).padStart(2, '0')}:${m[2] ?? m[4] ?? '00'}`;
    out.found.push('time');
    cut(m[0]);
  }
  const prio = /(?<![\wäöü])wichtig(?::|(?![\wäöü]))|\s!+(?=\s)/i.exec(rest);
  if (prio) { out.prio = true; out.found.push('prio'); cut(prio[0]); }
  const text = rest.replace(/\s+/g, ' ').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '');
  // Bliebe nichts übrig, war es keine Angabe, sondern der Inhalt selbst.
  if (!text) return { ...out, date: null, due: null, time: null, dur: null, prio: false, found: [] };
  return { ...out, text };
};

export const TASKS = [['Einkaufen', 30], ['Aufräumen', 15], ['Rechnungen bezahlen', 15], ['E-Mails beantworten', 20], ['Wäsche waschen', 10], ['Jemanden anrufen', 10]];
export const FLOWS = [
  { name: 'Morgenroutine', when: 'morning', items: [['Glas Wasser trinken', 1, 'nach dem Aufstehen'], ['Bett machen', 2, ''], ['10 Min. Bewegung', 10, ''], ['Tag planen', 1, 'nach dem Frühstück']] },
  { name: 'Abendroutine', when: 'evening', items: [['Küche aufräumen', 10, 'nach dem Abendessen'], ['Kleider bereitlegen', 3, ''], ['10 Min. lesen', 10, 'im Bett']] },
];
export const flowOpen = (s, f, today) => f.ids.map((id) => active(s).find((r) => r.id === id)).filter((r) => r && isDue(r, today) && !mark(s, today, r.id));
