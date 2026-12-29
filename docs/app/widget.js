// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: blue; icon-glyph: check-circle;
// Automatisch erzeugt mit "npm run widget". Enthält keine persönlichen Daten.

// Gemeinsam für App und Scriptable-Widget: Verschlüsselung (ChaCha20-Poly1305, RFC 8439) und Ablage im privaten GitHub-Repository.
// Scriptable kennt weder TextEncoder noch btoa noch WebCrypto, deshalb ist hier alles in reinem JavaScript.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const b64enc = (b) => {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return out;
};
const b64dec = (s) => {
  const clean = s.replace(/[\s=]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0, n = 0, p = 0;
  for (const c of clean) {
    const v = B64.indexOf(c);
    if (v < 0) throw new Error('Kein Base64');
    n = ((n << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out[p++] = (n >> bits) & 255; }
  }
  return out;
};
const utf8enc = (s) => Uint8Array.from(unescape(encodeURIComponent(s)), (c) => c.charCodeAt(0));
const utf8dec = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return decodeURIComponent(escape(s));
};

const word = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const rotl = (x, n) => (x << n) | (x >>> (32 - n));
function chachaBlock(key, counter, nonce) {
  const s = new Uint32Array(16);
  s.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);
  for (let i = 0; i < 8; i++) s[4 + i] = word(key, i * 4);
  s[12] = counter;
  for (let i = 0; i < 3; i++) s[13 + i] = word(nonce, i * 4);
  const x = Uint32Array.from(s);
  const q = (a, b, c, d) => {
    x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 16);
    x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 12);
    x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 8);
    x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 7);
  };
  for (let i = 0; i < 10; i++) {
    q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15);
    q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14);
  }
  const out = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const v = x[i] + s[i];
    out[i * 4] = v; out[i * 4 + 1] = v >>> 8; out[i * 4 + 2] = v >>> 16; out[i * 4 + 3] = v >>> 24;
  }
  return out;
}
function chacha(key, nonce, data) {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 64) {
    const k = chachaBlock(key, 1 + i / 64, nonce);
    for (let j = i; j < Math.min(i + 64, data.length); j++) out[j] = data[j] ^ k[j - i];
  }
  return out;
}
const little = (b) => {
  let n = 0n;
  for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]);
  return n;
};
function poly1305(key, msg) {
  const r = little(key.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  const P = (1n << 130n) - 5n;
  let a = 0n;
  for (let i = 0; i < msg.length; i += 16) {
    const part = msg.slice(i, i + 16);
    a = ((a + little(part) + (1n << BigInt(8 * part.length))) * r) % P;
  }
  a += little(key.slice(16, 32));
  return Uint8Array.from({ length: 16 }, (_, i) => Number((a >> BigInt(8 * i)) & 255n));
}
function tagOf(key, nonce, aad, ct) {
  const up = (n) => Math.ceil(n / 16) * 16;
  const msg = new Uint8Array(up(aad.length) + up(ct.length) + 16);
  msg.set(aad);
  msg.set(ct, up(aad.length));
  const end = msg.length - 16;
  for (let i = 0; i < 4; i++) { msg[end + i] = aad.length >>> (8 * i); msg[end + 8 + i] = ct.length >>> (8 * i); }
  return poly1305(chachaBlock(key, 0, nonce).slice(0, 32), msg);
}
function seal(key, nonce, name, text) {
  const ct = chacha(key, nonce, utf8enc(text));
  return b64enc([...nonce, ...ct, ...tagOf(key, nonce, utf8enc(name), ct)]);
}
function unseal(key, name, box) {
  const b = b64dec(box);
  if (b.length < 28) throw new Error('Daten beschädigt');
  const nonce = b.slice(0, 12), ct = b.slice(12, -16), tag = b.slice(-16);
  const want = tagOf(key, nonce, utf8enc(name), ct);
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= tag[i] ^ want[i];
  if (diff) throw new Error('Schlüssel passt nicht');
  return utf8dec(chacha(key, nonce, ct));
}

const makeCode = (cfg) => `heute1.${b64enc(utf8enc(JSON.stringify({ repo: cfg.repo, token: cfg.token, key: cfg.key })))}`;
const REPO = /^[A-Za-z0-9-]{1,39}\/[\w.-]{1,100}$/;
function readCode(code) {
  const m = /^heute1\.([A-Za-z0-9+/=]+)$/.exec(String(code ?? '').trim());
  if (!m) throw new Error('Kein Kopplungscode');
  const { repo, token, key } = JSON.parse(utf8dec(b64dec(m[1])));
  if (!REPO.test(repo) || !/^\w{10,300}$/.test(token) || b64dec(key).length !== 32) throw new Error('Kein Kopplungscode');
  return { repo, token, key };
}

/** http(method, url, headers, body) liefert { status, json }. Jede Datei hat genau einen Schreiber: "app" die App, "haken" das Widget. */
function remote(cfg, http, nonce) {
  const key = b64dec(cfg.key);
  const url = (name) => `https://api.github.com/repos/${cfg.repo}/contents/${name}.txt`;
  const headers = { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const check = (r) => {
    if (r.status >= 200 && r.status < 300) return r.json;
    const e = new Error(`GitHub ${r.status}`);
    e.status = r.status;
    throw e;
  };
  const get = async (name) => {
    // Der Zeitstempel umgeht zwischengespeicherte Antworten.
    const r = await http('GET', `${url(name)}?t=${Date.now()}`, headers);
    return r.status === 404 ? null : check(r);
  };
  const box = (file) => utf8dec(b64dec(file.content));
  return {
    async read(name) {
      const f = await get(name);
      return f && { sha: f.sha, box: box(f), data: JSON.parse(unseal(key, name, box(f))) };
    },
    async write(name, data, sha) {
      const content = b64enc(utf8enc(seal(key, nonce(), name, JSON.stringify(data))));
      const put = (s) => http('PUT', url(name), { ...headers, 'Content-Type': 'application/json' }, JSON.stringify({ message: 'Abgleich', content, ...(s ? { sha: s } : {}) }));
      let r = await put(sha);
      if (r.status === 409 || r.status === 422) r = await put((await get(name))?.sha);
      return check(r).content.sha;
    },
  };
}

// Reine Logik ohne DOM und ohne Speicherzugriff. Tage sind Texte der Form "2026-12-28", Uhrzeiten "14:05", Dauern Minuten.
const MAX_PRIO = 3;
const MAX_GOALS = 3;
const COLORS = ['blue', 'orange', 'green', 'purple', 'pink', 'teal'];
const GOAL_ICONS = ['goals', 'sport', 'book', 'money', 'heart', 'moon', 'leaf', 'pencil', 'music', 'work', 'star', 'home'];
const MOTIFS = ['mountain', 'island', 'rocket', 'tree', 'egg', 'city', 'sea', 'truck', 'band'];
const SWITCHES = { energy: true, journeys: true, awards: true, challenges: true, reviews: true, memories: false };

const emptyState = () => ({
  v: 2, settings: { name: '', theme: 'auto', budget: null, ...SWITCHES },
  goals: [], routines: [], todos: [], log: {}, logAt: {}, notes: {}, good: {}, sessions: [],
  flows: [], templates: [], awards: {}, trips: [], challenges: {}, reviews: {}, day: { date: null, energy: null, free: null, budget: null, list: false },
});

/* ---------- Tage ---------- */
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const clock = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const utc = (d) => new Date(`${d}T12:00:00Z`);
// Zwischenspeicher, weil Statistiken viele Tage durchlaufen.
const shifted = new Map(), wdays = new Map();
const addDays = (d, n) => {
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
const weekday = (d) => {
  let w = wdays.get(d);
  if (!w) wdays.set(d, (w = utc(d).getUTCDay() || 7));
  return w;
};
const monday = (d) => addDays(d, 1 - weekday(d));
const timeOfDay = (h) => (h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'night');

/* ---------- Dauer ---------- */
/** Liest "20 Min.", "1 Std. 20 Min." oder "1,5 h" aus einem Text. */
const readDuration = (text) => {
  const m = /(?:(\d+(?:[.,]\d+)?)\s*(?:std\.?|stunden?|h)(?![a-zäöü]))?\s*(?:(\d+)\s*(?:min\.?|minuten?)(?![a-zäöü]))?/gi;
  for (const x of String(text).matchAll(m)) {
    const n = Math.round((x[1] ? parseFloat(x[1].replace(',', '.')) * 60 : 0) + (x[2] ? +x[2] : 0));
    if (n > 0 && n <= 1440) return { min: n, text: x[0].trim() };
  }
  return null;
};
const fullDur = (r) => r.dur ?? readDuration(r.name)?.min ?? null;
const minDur = (r) => r.minDur ?? readDuration(r.min)?.min ?? null;

/* ---------- Routinen ---------- */
/** Wochentage, die am Tag d galten. Spätere Änderungen schreiben die Vergangenheit nicht um. */
const daysOn = (r, d) => {
  let days = [];
  for (const p of r.plan) if (p.from <= d) days = p.days;
  return days;
};
const currentDays = (r) => r.plan[r.plan.length - 1].days;
const setDays = (r, days, today) => {
  if (String(days) === String(currentDays(r))) return;
  r.plan = [...r.plan.filter((p) => p.from < today), { from: today, days }];
};
const isPaused = (r, d) => r.pauses.some((p) => p.from <= d && d <= p.to);
/** Laut Wochenplan vorgesehen, auch wenn pausiert. */
const isPlanned = (r, d) => (!r.ended || d < r.ended) && daysOn(r, d).includes(weekday(d));
const isDue = (r, d) => isPlanned(r, d) && !isPaused(r, d);
const active = (s) => s.routines.filter((r) => !r.ended);
const dueRoutines = (s, d) => s.routines.filter((r) => isDue(r, d));
const mark = (s, d, id) => s.log[d]?.[id] ?? null;
/** Das Ziel, zu dem die Routine am Tag d gehörte. */
const goalOn = (r, d) => r.past.find((p) => d < p.until)?.goalId ?? r.goalId;
const setGoal = (r, goalId, today) => {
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
const setMark = (s, d, id, value, at = null) => {
  setIn(s.log, d, id, value);
  setIn(s.logAt, d, id, value ? (at ?? s.logAt[d]?.[id] ?? null) : null);
};

/** none = nichts geplant, paused = pausiert, full = alles geschafft, part = teilweise, miss = nichts geschafft */
const dayInfo = (s, d) => {
  const due = dueRoutines(s, d);
  const done = due.filter((r) => mark(s, d, r.id)).length;
  const kind = !due.length ? (s.routines.some((r) => isPlanned(r, d)) ? 'paused' : 'none') : done === due.length ? 'full' : done ? 'part' : 'miss';
  return { kind, due: due.length, done };
};
const dayState = (s, d) => dayInfo(s, d).kind;
const missedLast = (s, r, today) => {
  for (let i = 1; i <= 60; i++) {
    const d = addDays(today, -i);
    if (d < r.plan[0].from) return false;
    if (isDue(r, d)) return !mark(s, d, r.id);
  }
  return false;
};

/* ---------- To-dos und Tagesliste ---------- */
const newTodo = (id, text, o = {}) => ({ id, text, prio: false, date: null, done: null, at: null, dur: null, time: null, due: null, goalId: null, step: '', moves: [], asked: false, ...o });
const newRoutine = (id, name, from, o = {}) => ({ id, name, min: '', dur: null, minDur: null, hard: '', hardDur: null, trigger: '', prio: false, noPrio: [], goalId: null, past: [], ended: null, pauses: [], plan: [{ from, days: [1, 2, 3, 4, 5, 6, 7] }], ...o });
const todosOn = (s, d) => s.todos.filter((t) => t.date === d);
const overdue = (s, today) => s.todos.filter((t) => !t.done && t.date && t.date < today);
const later = (s) => s.todos.filter((t) => !t.done && !t.date);
const isPrio = (item, d) => !!item.prio && !(item.noPrio ?? []).includes(d);

/** Höchstens drei wichtige Einträge, alles Weitere rutscht nach unten. */
const dayItems = (s, d) => {
  const all = [
    ...dueRoutines(s, d).map((r) => ({ kind: 'routine', item: r, prio: isPrio(r, d), done: !!mark(s, d, r.id) })),
    ...todosOn(s, d).map((t) => ({ kind: 'todo', item: t, prio: isPrio(t, d), done: !!t.done })),
  ];
  const main = all.filter((x) => x.prio).slice(0, MAX_PRIO);
  return { all, main, rest: all.filter((x) => !main.includes(x)) };
};
const prioOn = (s, d, exceptId) => (d ? dayItems(s, d).all.filter((x) => x.prio && x.item.id !== exceptId) : []);
const canPrioTodo = (s, date, exceptId) => prioOn(s, date, exceptId).length < MAX_PRIO;
/** Routinen, die am vollsten der gewählten Wochentage bereits wichtig sind. */
const prioRoutines = (s, days, exceptId) => days
  .map((w) => active(s).filter((r) => r.prio && r.id !== exceptId && currentDays(r).includes(w)))
  .reduce((a, b) => (b.length > a.length ? b : a), []);
const canPrioRoutine = (s, days, exceptId) => prioRoutines(s, days, exceptId).length < MAX_PRIO;
const dropPrio = (x, d) => {
  if (x.kind === 'todo') x.item.prio = false;
  else x.item.noPrio = [...x.item.noPrio.filter((y) => y >= addDays(d, -7)), d];
};
/** Zählt als Verschiebung, wenn das To-do auf später oder einen kommenden Tag wandert. */
const moveTodo = (t, date, today) => {
  if (date === t.date) return;
  if (t.date && (!date || (date > today && date > t.date))) t.moves = [...t.moves, today];
  t.date = date;
  t.done = null;
};
const wantsHelp = (t) => t.moves.length >= 3 && !t.asked && !t.done;

const removeRoutine = (s, id, today) => {
  const r = s.routines.find((x) => x.id === id);
  if (!r) return;
  for (const f of s.flows) f.ids = f.ids.filter((x) => x !== id);
  if (r.plan[0].from >= today) {
    s.routines = s.routines.filter((x) => x.id !== id);
    for (const d of Object.keys(s.log)) setMark(s, d, id, null);
  } else r.ended = today;
};
const removeGoal = (s, id) => {
  s.goals = s.goals.filter((g) => g.id !== id);
  for (const x of [...s.routines, ...s.todos]) if (x.goalId === id) x.goalId = null;
};
const freeColor = (s) => COLORS.find((c) => !s.goals.some((g) => g.color === c)) ?? COLORS[0];

/* ---------- Umzug und Prüfung ---------- */
/** Fassung 1 → 2. Verändert die Vorlage nicht und liefert bei jedem Lauf dasselbe. */
const migrate = (raw) => {
  if (raw?.v !== 1) return raw;
  const { theme, ...rest } = raw;
  return { ...emptyState(), ...rest, v: 2, settings: { ...emptyState().settings, theme: theme ?? 'auto' } };
};

/** Prüft gespeicherte Daten und Backups streng und übernimmt nur bekannte Felder. Wirft bei ungültigen Daten. */
const parseState = (input) => {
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
function brief(text, max = 30) {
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
const widgetView = (s, today) => ({
  v: 2,
  goals: s.goals.map((g) => ({ id: g.id, name: '', color: g.color })),
  routines: active(s).map((r) => ({ id: r.id, name: r.name, prio: r.prio, noPrio: r.noPrio.filter((d) => d >= today), goalId: r.goalId, pauses: r.pauses.filter((p) => p.to >= today), plan: r.plan.slice(-1) })),
  todos: s.todos.filter((t) => t.date && (!t.done || t.date >= today)).map((t) => ({ id: t.id, text: t.text, prio: t.prio, date: t.date, done: t.done })),
  log: s.log[today] ? { [today]: s.log[today] } : {},
});
/** Haken aus dem Widget. Unbekannte oder gelöschte Einträge werden übergangen. */
const applyOps = (s, ops) => {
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

/* ---------- Scriptable-Widget ---------- */
const PAIR = 'heute.kopplung';
const fm = FileManager.local();
const FILE = fm.joinPath(fm.libraryDirectory(), 'heute-widget.json');
const dyn = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const UI = {
  bg: dyn('#ffffff', '#1c1c1e'), text: dyn('#000000', '#ffffff'), text2: dyn('#636368', '#a1a1a8'), track: dyn('#e5e5ea', '#3a3a3c'),
  blue: dyn('#007aff', '#0a84ff'), orange: dyn('#f08300', '#ff9f0a'), green: dyn('#28a745', '#30d158'), purple: dyn('#8944d6', '#bf5af2'), pink: dyn('#e0245e', '#ff375f'), teal: dyn('#0a8fa8', '#40c8e0'), gray: dyn('#8e8e93', '#8e8e93'),
};
const SPACE = { bg: new Color('#05070f'), text: new Color('#ffffff'), text2: new Color('#d6cfc4') };
// Dunkles Rauchglas: lässt das Bild durchscheinen und den weissen Rand leuchten.
const GLASS = '#141118';
const uuidBytes = () => UUID.string().replace(/-/g, '').match(/../g).map((h) => parseInt(h, 16));
// Bytes 6 bis 9 einer UUID sind teilweise fest, deshalb werden sie ausgelassen.
const nonce = () => { const b = uuidBytes(); return Uint8Array.from([...b.slice(0, 6), ...b.slice(10, 16)]); };
const http = async (method, url, headers, body) => {
  const r = new Request(url);
  r.method = method;
  r.headers = headers;
  r.timeoutInterval = 8;
  if (body) r.body = body;
  const text = await r.loadString();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { /* keine JSON-Antwort */ }
  return { status: r.response.statusCode, json };
};

/** Lokal gemerkt: letzter Stand der App (verschlüsselt), noch nicht übernommene Haken, zuletzt gesendete Haken. */
function loadLocal() {
  const empty = { box: null, ops: [], sent: '', sha: null };
  try { return Object.assign(empty, JSON.parse(fm.readString(FILE))); } catch (e) { return empty; }
}
const saveLocal = (l) => fm.writeString(FILE, JSON.stringify(l));

async function refresh(cfg, local, quick) {
  let error = null;
  let data = null;
  const store = remote(cfg, http, nonce);
  // Beim Umschalten der Ansicht zählt Tempo, nicht der neueste Stand.
  if (!quick || !local.box) try {
    const got = await store.read('app');
    if (got) { local.box = got.box; data = got.data; }
  } catch (e) { error = e; }
  if (!data && local.box) try { data = JSON.parse(unseal(b64dec(cfg.key), 'app', local.box)); } catch (e) { local.box = null; }
  if (data) local.ops = local.ops.filter((o) => !data.applied.includes(o.op));
  saveLocal(local);
  const ids = local.ops.map((o) => o.op).join();
  if (!quick && ids !== local.sent && !(error && error.status === 401)) try {
    local.sha = await store.write('haken', { ops: local.ops }, local.sha);
    local.sent = ids;
    saveLocal(local);
  } catch (e) { error = error || e; }
  const state = data && parseState(data);
  if (state) applyOps(state, local.ops);
  return { state, error };
}
const ownFile = (family) => fm.joinPath(fm.libraryDirectory(), `heute-eigen-${family}.jpg`);
const SIZES = { small: [158, 158], medium: [338, 158], large: [338, 354] };
/** Eigenes Bild aus Fotos, zugeschnitten und auf Wunsch abgedunkelt. Es bleibt auf dem iPhone. */
async function chooseBackground() {
  let photo;
  try { photo = await Photos.fromLibrary(); } catch (e) { return; }
  if (!photo) return;
  const part = await ask('Ausschnitt', 'Das Widget ist breiter als die meisten Fotos. Welcher Teil des Bildes soll zu sehen sein?', ['Mitte', 'Oben', 'Unten'], 'Abbrechen');
  if (part === -1) return;
  const dark = await ask('Abdunkeln', 'Auf hellen Bildern ist die weisse Schrift sonst schlecht lesbar.', ['Bild ist schon dunkel', 'Abdunkeln'], 'Abbrechen');
  if (dark === -1) return;
  for (const family of Object.keys(SIZES)) {
    const [w, h] = SIZES[family].map((x) => x * 2);
    const k = Math.max(w / photo.size.width, h / photo.size.height);
    const pw = photo.size.width * k, ph = photo.size.height * k;
    const c = new DrawContext();
    c.size = new Size(w, h);
    c.opaque = true;
    c.respectScreenScale = false;
    c.drawImageInRect(photo, new Rect((w - pw) / 2, (h - ph) * [0.5, 0, 1][part], pw, ph));
    if (dark) { c.setFillColor(new Color('#000000', 0.4)); c.fillRect(new Rect(0, 0, w, h)); }
    fm.writeImage(ownFile(family), c.getImage());
  }
}
/** Nachtbild von der eigenen App-Seite, danach vom Gerät. Ohne Netz und ohne Bild bleibt der Hintergrund dunkel. */
async function backdrop(cfg, family) {
  if (fm.fileExists(ownFile(family))) try { return fm.readImage(ownFile(family)); } catch (e) { /* dann das Nachtbild */ }
  const name = `nacht-${family}.jpg`;
  const file = fm.joinPath(fm.libraryDirectory(), `heute-2-${name}`);
  try {
    if (fm.fileExists(file)) return fm.readImage(file);
    const r = new Request(`https://${cfg.repo.split('/')[0]}.github.io/heute/app/bild/${name}`);
    r.timeoutInterval = 8;
    const img = await r.loadImage();
    if (r.response.statusCode !== 200) return null;
    fm.writeImage(file, img);
    return img;
  } catch (e) { return null; }
}
const stateFile = (name) => fm.joinPath(fm.libraryDirectory(), `heute-${name}.json`);
const readState = (name) => { try { return JSON.parse(fm.readString(stateFile(name))); } catch (e) { return null; } };
const writeState = (name, x) => { try { fm.writeString(stateFile(name), JSON.stringify(x)); } catch (e) { /* nur die Anzeige */ } };
/** Welches offene To-do vorne steht. step: um so viele Plätze weiterdrehen. */
function nextIndex(name, ids, step = 1) {
  const last = readState(name);
  const at = last ? ids.indexOf(last.id) : -1;
  // Wurde das letzte abgehakt, steht sein Nachfolger jetzt an derselben Stelle.
  const i = (at >= 0 ? at + step : last ? last.i : 0) % ids.length;
  writeState(name, { id: ids[i], i });
  return i;
}
/** Angetippte Liste bleibt 10 Minuten offen, danach kommt wieder das Karussell. */
function openList(view, family) {
  if (view) writeState(`ansicht-${family}`, { list: view === 'liste' ? Date.now() : 0 });
  const v = readState(`ansicht-${family}`);
  return !!v && Date.now() - v.list < 10 * 60000;
}
/** id: "todo|<id>|<Tag>|1" */
function tick(local, action) {
  const [kind, id, day, on] = String(action).split('|');
  // Ein Widget von gestern soll nicht den falschen Tag abhaken.
  if (day !== isoDay(new Date()) || !id) return;
  local.ops = [...local.ops.filter((o) => !(o.kind === kind && o.id === id && o.day === day && local.sent.indexOf(o.op) < 0)), { op: UUID.string(), kind, id, day, on: on === '1', at: clock(new Date()) }];
  saveLocal(local);
}

const label = (box, text, size, color, bold) => {
  const t = box.addText(text);
  t.font = bold ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  if (color) t.textColor = color;
  t.lineLimit = 1;
  return t;
};
function ring(box, view, size, accessory) {
  const share = view.total ? (100 * (view.total - view.open)) / view.total : 0;
  const text = view.total && !view.open ? '✓' : String(view.open);
  const full = view.total && !view.open;
  const r = typeof box.addProgress === 'function'
    ? box.addProgress(share, accessory ? { thickness: 5 } : { thickness: Math.round(size / 9), progressColor: full ? UI.green : UI.blue, trackColor: UI.track })
    : box.addStack();
  r.size = new Size(size, size);
  r.centerAlignContent();
  label(r, text, Math.round(size * 0.36), accessory ? null : UI.text, true);
}
/** Freie Fläche, die beim Antippen das Karussell zeigt. Ganz durchsichtige Flächen nehmen kein Antippen an. */
function flipArea(box, width, height) {
  const f = box.addStack();
  f.size = new Size(width, height);
  f.backgroundColor = new Color('#05070f', 0.02);
  f.setAction('Karussell zeigen', { id: 'ansicht|karussell' });
  return f;
}
/** wide: Breite, wenn der Rest der Zeile umschaltet, sonst 0. high: Höhe der Zeile. */
function row(box, x, state, day, tappable, small, pad, wide, high) {
  const line = box.addStack();
  line.centerAlignContent();
  if (wide) line.size = new Size(wide, high);
  // Nur Kreis und Text haken ab. Der Rest der Zeile ist eine eigene Fläche daneben: Verschachtelt reagiert die äussere nicht.
  const s = line.addStack();
  s.centerAlignContent();
  s.setPadding(3, pad, 3, 0);
  const sym = SFSymbol.named(x.done ? 'checkmark.circle.fill' : 'circle');
  sym.applyFont(Font.systemFont(20));
  const img = s.addImage(sym.image);
  img.imageSize = new Size(21, 21);
  img.tintColor = SPACE.text;
  s.addSpacer(8);
  const name = x.kind === 'todo' ? x.item.text : x.item.name;
  const short = brief(name), two = small && widthOf(short, 15) > 98;
  // Im kleinen Widget selbst umbrechen, damit nichts über den Rand läuft.
  const { size, lines } = two ? fit(short, 12, 9, 99, () => 2) : { size: 15, lines: [short] };
  const t = label(s, lines.join('\n'), size, x.done ? SPACE.text2 : SPACE.text, x.prio && !x.done);
  t.lineLimit = two ? 2 : 1;
  t.minimumScaleFactor = 0.8;
  // Schmale Reste gehören zum To-do: iOS vergrössert kleine Flächen, sie würden sonst dem Text das Antippen wegnehmen.
  if (wide && wide - pad - 29 - Math.max(...lines.map((l) => widthOf(l, size))) >= 60) flipArea(line, 0, high).addSpacer();
  else (wide ? s : line).addSpacer();
  const id = [x.kind, x.item.id, day, x.done ? 0 : 1].join('|');
  if (typeof s.setAction === 'function') s.setAction(`${name} ${x.done ? 'wieder öffnen' : 'erledigt'}`, { id });
  else if (tappable) s.url = `scriptable:///run/${encodeURIComponent(Script.name())}?tick=${encodeURIComponent(id)}`;
}
const WIDE = 'mwMWÄÖÜ@%', SLIM = "iljtfrI.,:;!'|()- ";
const widthOf = (text, size) => [...text].reduce((n, c) => n + (c > '\u2000' ? 1.2 : WIDE.includes(c) ? 0.88 : SLIM.includes(c) ? 0.34 : c >= 'A' && c <= 'Z' ? 0.7 : 0.59), 0) * size;
/** Bricht auf höchstens max Zeilen um und kürzt mit … (die Zeichenfläche kann das nicht selbst). */
function wrap(text, size, width, max) {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const cur = lines[lines.length - 1];
    const both = cur ? `${cur} ${word}` : word;
    if (!cur || lines.length === max || widthOf(both, size) <= width) lines[lines.length - 1] = both; else lines.push(word);
  }
  const cut = lines.map((l) => {
    if (widthOf(l, size) <= width) return l;
    const c = [...l];
    while (c.length && widthOf(`${c.join('')}…`, size) > width) c.pop();
    return `${c.join('').trim()}…`;
  });
  return cut.filter((l, i) => !(l === '…' && i && cut[i - 1].endsWith('…')));
}
/** Grösste Schrift, bei der der ganze Text passt. rows(size): so viele Zeilen sind bei dieser Schriftgrösse erlaubt. */
function fit(text, from, to, width, rows) {
  for (let size = from; ; size -= 0.5) {
    const lines = wrap(text, size, width, rows(size));
    if (size <= to || lines.join(' ') === text) return { size, lines };
  }
}
/** Plätze im Kreis, von oben gesehen gegen den Uhrzeigersinn: das nächste To-do kommt von links nach vorne. */
function places(count, front) {
  const n = Math.min(count, 7);
  return Array.from({ length: n }, (_, k) => {
    const w = n === 2 ? -1.75 * k : (-2 * Math.PI * k) / n;
    return { at: (front + (k > n / 2 ? count - n + k : k)) % count, x: Math.sin(w), z: Math.cos(w), alpha: k === 0 ? 1 : k === 1 || k === n - 1 ? 0.6 : 0.3 };
  }).sort((a, b) => a.z - b.z);
}
/** Nach oben heller, wie Licht auf Glas. */
function sheen(c, x, y, w, h, radius) {
  for (let part = 1; part > 0.25; part -= 0.05) {
    const p = new Path(), r = Math.min(radius, (h * part) / 2);
    p.addRoundedRect(new Rect(x, y, w, h * part), r, r);
    c.addPath(p);
    c.setFillColor(new Color('#ffffff', 0.017));
    c.fillPath();
  }
}
/** Leuchtende Kapsel mit dem Tagesstand in Prozent; sie füllt sich von links. */
function percent(box, count) {
  if (!count.total) return;
  const share = (count.total - count.open) / count.total, w = 46, h = 19, m = 6;
  const c = new DrawContext();
  c.size = new Size(w + 2 * m, h + 2 * m);
  c.opaque = false;
  c.respectScreenScale = true;
  const path = (width) => { const p = new Path(); p.addRoundedRect(new Rect(m, m, width, h), h / 2, h / 2); c.addPath(p); };
  [[11, 0.07], [7.5, 0.13], [4.5, 0.26]].forEach(([width, a]) => { path(w); c.setStrokeColor(new Color('#ffffff', a)); c.setLineWidth(width); c.strokePath(); });
  path(w); c.setFillColor(new Color(GLASS, 0.7)); c.fillPath();
  if (share) { path(Math.max(h, w * share)); c.setFillColor(new Color('#ffffff', 0.34)); c.fillPath(); }
  path(w); c.setStrokeColor(new Color('#ffffff', 1)); c.setLineWidth(1.5); c.strokePath();
  c.setFont(Font.semiboldSystemFont(12));
  c.setTextColor(SPACE.text);
  c.setTextAlignedCenter();
  // Ziffern sind 0.705 hoch und stehen 0.952 unter der Oberkante (San Francisco), daraus folgt die genaue Mitte.
  c.drawTextInRect(`${Math.round(share * 100)}\u2009%`, new Rect(m, m + h / 2 - 12 * (0.952 - 0.705 / 2), w, h));
  box.addImage(c.getImage()).imageSize = new Size(w + 2 * m, h + 2 * m);
}
/** Leuchtender Ring für den Sperrbildschirm: füllt sich im Uhrzeigersinn, in der Mitte steht der Tagesstand in Prozent. */
function glowRing(box, count) {
  const share = (count.total - count.open) / count.total, size = 34, mid = size / 2, r = 13;
  const c = new DrawContext();
  c.size = new Size(size, size);
  c.opaque = false;
  c.respectScreenScale = true;
  const at = (part) => new Point(mid + r * Math.sin(2 * Math.PI * part), mid - r * Math.cos(2 * Math.PI * part));
  const arc = (to, width, a) => {
    const p = new Path(), n = Math.max(2, Math.ceil(72 * to));
    p.move(at(0));
    for (let k = 1; k <= n; k++) p.addLine(at((to * k) / n));
    c.addPath(p);
    c.setStrokeColor(new Color('#ffffff', a));
    c.setLineWidth(width);
    c.strokePath();
  };
  arc(1, 2.8, 0.25);
  if (share) {
    [[8, 0.09], [6, 0.16], [4.5, 0.3]].forEach(([width, a]) => arc(share, width, a));
    arc(share, 2.8, 1);
    // Runde Enden
    c.setFillColor(new Color('#ffffff', 1));
    for (const p of [at(0), at(share)]) c.fillEllipse(new Rect(p.x - 1.4, p.y - 1.4, 2.8, 2.8));
  }
  c.setFont(Font.semiboldSystemFont(8.5));
  c.setTextColor(new Color('#ffffff', 1));
  c.setTextAlignedCenter();
  c.drawTextInRect(`${Math.round(share * 100)}\u2009%`, new Rect(0, mid - 8.5 * (0.952 - 0.705 / 2), size, 12));
  box.addImage(c.getImage()).imageSize = new Size(size, size);
}
/** Leuchtendes Zeichen für den Sperrbildschirm: Haken im vollen Ring oder Mond mit Sternen. */
function glowSign(box, done) {
  const size = 42, mid = size / 2, c = new DrawContext();
  c.size = new Size(size, size);
  c.opaque = false;
  c.respectScreenScale = true;
  const line = (pts) => { const p = new Path(); pts.forEach(([x, y], i) => (i ? p.addLine(new Point(x, y)) : p.move(new Point(x, y)))); return p; };
  const stroke = (pts, width, a) => { c.addPath(line(pts)); c.setStrokeColor(new Color('#ffffff', a)); c.setLineWidth(width); c.strokePath(); };
  const fill = (pts) => { c.addPath(line(pts)); c.setFillColor(new Color('#ffffff', 1)); c.fillPath(); };
  const circle = (x, y, r, from = 0, to = 2 * Math.PI, n = 72) => Array.from({ length: n + 1 }, (_, i) => { const w = from + ((to - from) * i) / n; return [x + r * Math.cos(w), y + r * Math.sin(w)]; });
  const HALO = [[8, 0.09], [6, 0.16], [4.5, 0.3]];
  if (done) {
    const ring = circle(mid, mid, 13), tick = [[mid - 5.5, mid + 0.5], [mid - 1.6, mid + 4.4], [mid + 6, mid - 4.4]];
    HALO.forEach(([width, a]) => stroke(ring, width, a));
    stroke(ring, 2.8, 1);
    stroke(tick, 2.8, 1);
    // Runde Enden wie beim Prozent-Ring
    c.setFillColor(new Color('#ffffff', 1));
    for (const [x, y] of tick) c.fillEllipse(new Rect(x - 1.4, y - 1.4, 2.8, 2.8));
    for (let i = 0; i < 8; i++) { const w = (Math.PI * (i + 0.5)) / 4; stroke([[mid + 17.5 * Math.cos(w), mid + 17.5 * Math.sin(w)], [mid + 20 * Math.cos(w), mid + 20 * Math.sin(w)]], 1.6, 0.85); }
  } else {
    // Sichel: aussen ein Kreis, innen der Bogen eines zweiten, nach rechts oben verschobenen Kreises
    const x = 19, y = 23, r = 12, d = 7.5, turn = -Math.PI / 5, far = 10.2, half = Math.acos((r * r + d * d - far * far) / (2 * r * d)), inner = Math.acos((far * far + d * d - r * r) / (2 * far * d));
    const moon = [...circle(x, y, r, turn + half, turn + 2 * Math.PI - half), ...circle(x + d * Math.cos(turn), y + d * Math.sin(turn), far, turn - Math.PI + inner, turn - Math.PI - inner)];
    HALO.forEach(([width, a]) => stroke(moon, width, a));
    fill(moon);
    for (const [sx, sy, s] of [[29.5, 15, 5], [36.5, 24.5, 3.2], [35, 7, 2.6]]) fill(Array.from({ length: 8 }, (_, i) => { const w = (Math.PI * i) / 4, q = i % 2 ? s * 0.3 : s; return [sx + q * Math.sin(w), sy - q * Math.cos(w)]; }));
  }
  box.addImage(c.getImage()).imageSize = new Size(size, size);
}
/** Karte aus Glas, deren Rand wie ein weisser LED-Streifen leuchtet. */
function card(c, cx, cy, w, h, alpha, side, text, room) {
  const radius = h * 0.3;
  const path = (grow) => { const p = new Path(); p.addRoundedRect(new Rect(cx - w / 2 - grow, cy - h / 2 - grow, w + 2 * grow, h + 2 * grow), radius + grow, radius + grow); return p; };
  const stroke = (width, a) => { c.addPath(path(0)); c.setStrokeColor(new Color('#ffffff', a * alpha)); c.setLineWidth(width); c.strokePath(); };
  const fill = (grow, color, a) => { c.addPath(path(grow)); c.setFillColor(new Color(color, a)); c.fillPath(); };
  [[20, 0.04], [15, 0.06], [11, 0.09], [7.5, 0.14], [4.5, 0.26]].forEach(([width, a]) => stroke(width, a));
  if (side) fill(0, '#ffffff', 0.13 * alpha);
  else {
    // Durchscheinend: Bild und hintere Karten schimmern durch, der Text bleibt lesbar.
    fill(0, GLASS, 0.72);
    sheen(c, cx - w / 2 + 2, cy - h / 2 + 2, w - 4, h - 4, radius - 2);
  }
  stroke(side ? 1.2 : 2, 1);
  if (!text) return;
  const pad = side ? 10 : 8;
  const { size, lines } = fit(text, side ? 11.5 : 15, 9, side ? room - pad : w - 2 * pad, (z) => (z < 12.5 ? 3 : 2)), line = size * 1.22;
  c.setFont(side ? Font.mediumSystemFont(size) : Font.semiboldSystemFont(size));
  c.setTextColor(new Color('#ffffff', side ? Math.min(1, alpha + 0.25) : 1));
  if (!side) c.setTextAlignedCenter(); else if (side < 0) c.setTextAlignedLeft(); else c.setTextAlignedRight();
  lines.forEach((l, i) => c.drawTextInRect(l, new Rect(cx - w / 2 + pad - (side > 0 ? 6 : side ? 0 : 3), cy - (lines.length * line) / 2 + i * line, w - 2 * pad + 6, line + 3)));
}
function carousel(names, front, small) {
  const W = small ? 158 : 338, H = 112;
  const c = new DrawContext();
  c.size = new Size(W, H);
  c.opaque = false;
  c.respectScreenScale = true;
  const cw = small ? 118 : 146, ch = 60, rx = small ? 24 : 97;
  for (const p of places(names.length, front)) {
    const k = 0.82 + 0.18 * p.z;
    const side = p.z > 0.99 ? 0 : p.x < 0 ? -1 : 1;
    // Weiter hinten liegende Karten schauen nur als leuchtender Rand hervor.
    card(c, W / 2 + p.x * rx, 42 + 15 * p.z, cw * k, ch * k, p.alpha, side, side && (small || p.alpha < 0.6) ? '' : names[p.at], Math.abs(p.x) * rx + (cw * k) / 2 - cw / 2 - 5);
  }
  return c.getImage();
}
function build(family, { state, error, paired, image, view }) {
  const w = new ListWidget();
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 1);
  w.refreshAfterDate = new Date(Math.min(+midnight, +now + 15 * 60000));
  const lock = family.startsWith('accessory');
  if (!lock) { w.backgroundColor = SPACE.bg; if (image) w.backgroundImage = image; }
  if (!state) {
    label(w, 'Day One', lock ? 13 : 17, lock ? null : SPACE.text, true);
    const hint = !paired ? 'In Scriptable öffnen und verbinden' : error && error.status === 401 ? 'GitHub-Zugang erneuern' : error ? 'Keine Verbindung' : 'Öffne zuerst die App';
    const t = label(w, hint, lock ? 12 : 14, lock ? null : SPACE.text2);
    t.lineLimit = 3;
    return w;
  }
  const day = isoDay(now);
  const items = dayItems(state, day);
  const sorted = [...items.main, ...items.rest];
  const list = [...sorted.filter((x) => !x.done), ...sorted.filter((x) => x.done)];
  const count = { total: list.length, open: list.filter((x) => !x.done).length };
  const old = overdue(state, day).length;
  // Ist alles erledigt, bleibt das Widget auf dem Home-Bildschirm bewusst leer.
  const calm = count.total ? '' : 'Nichts geplant.';
  const nameOf = (x, max) => brief(x.kind === 'todo' ? x.item.text : x.item.name, max);

  if (family === 'accessoryInline') {
    label(w, count.open ? `${count.open} offen · ${nameOf(list[0])}` : calm || 'Alles geschafft', 13);
  } else if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    ring(w, count, 52, true);
  } else if (family === 'accessoryRectangular') {
    // Ganz durchsichtig: nur Schrift und Ring auf dem Hintergrundbild.
    const open = list.filter((x) => !x.done);
    w.addAccessoryWidgetBackground = false;
    if (!open.length) {
      const main = fit(count.total ? 'Alles geschafft' : 'Nichts geplant', 17, 13, 100, () => 2);
      const under = fit(old ? `${old} von früher offen` : count.total ? `${count.total} von ${count.total} erledigt` : 'Geniess den Tag', 11.5, 9, 100, () => 1);
      const all = w.addStack();
      all.centerAlignContent();
      const left = all.addStack();
      left.layoutVertically();
      const t = label(left, main.lines.join('\n'), main.size, null, true);
      t.lineLimit = 2;
      t.minimumScaleFactor = 0.8;
      left.addSpacer(3);
      const b = label(left, under.lines.join('\n'), under.size);
      b.textOpacity = 0.6;
      b.lineLimit = 1;
      b.minimumScaleFactor = 0.8;
      all.addSpacer(2);
      all.addSpacer();
      glowSign(all, !!count.total);
    } else {
      const i = nextIndex('sperre', open.map((x) => `${x.kind}|${x.item.id}`));
      // Das aktuelle To-do hat immer Vorrang: bis 50 Zeichen, mehr Zeilen und grössere Schrift als das vorherige darunter.
      // Beide werden hier umgebrochen, damit der Ring rechts immer seinen Platz behält.
      const main = fit(nameOf(open[i], 50), 17, 10, 105, (z) => (z > 14 ? 2 : z > 11 ? 3 : 4));
      const before = open.length > 1 ? `→ ${nameOf(open[(i + open.length - 1) % open.length], 20)}` : '';
      const small = Math.min(11.5, main.size - 1.5), under = fit(before, small, Math.min(9, small), 105, () => 1);
      const all = w.addStack();
      all.centerAlignContent();
      const left = all.addStack();
      left.layoutVertically();
      const t = label(left, main.lines.join('\n'), main.size, null, true);
      t.lineLimit = main.lines.length;
      t.minimumScaleFactor = 0.8;
      if (before) {
        // Darunter klein und halb durchsichtig das To-do, das vorher oben stand.
        left.addSpacer(3);
        const b = label(left, under.lines.join('\n'), under.size);
        b.textOpacity = 0.5;
        b.lineLimit = 1;
        b.minimumScaleFactor = 0.8;
      }
      all.addSpacer(2);
      all.addSpacer();
      const right = all.addStack();
      right.layoutVertically();
      right.centerAlignContent();
      glowRing(right, count);
      const at = label(right, `${i + 1}/${open.length}`, 9.5, null, true);
      at.lineLimit = 1;
      at.textOpacity = 0.8;
    }
  } else {
    const warn = error && (error.status === 401 || error.status === 403) ? 'GitHub-Zugang erneuern' : old ? `${old} von früher offen` : '';
    const small = family === 'small', large = family === 'large';
    const pad = small ? 14 : 16;
    w.setPadding(0, 0, 0, 0);
    const root = w.addStack();
    root.layoutVertically();
    // Umschalten geht nur, wo Scriptable das Antippen im Widget kennt (iOS 17). Sonst und im grossen Widget steht immer die Liste.
    const canTap = !large && typeof root.setAction === 'function';
    const showList = !canTap || openList(view, family);
    const wide = small ? 158 : 338, flip = canTap && showList;
    // Unter der letzten Zeile braucht die Umschaltfläche Abstand und Höhe, sonst fängt sie deren Antippen ab. Reicht der Platz nicht, werden die Zeilen höher.
    const rows = Math.min(list.length || 1, small ? 3 : 4), rest = 116 - 27 * rows, high = rest < 35 ? Math.floor(116 / rows) : 27;
    if (canTap) root.size = new Size(wide, 158);
    if (canTap && !showList) {
      root.backgroundColor = new Color('#05070f', 0.02);
      root.setAction('Liste zum Abhaken zeigen', { id: 'ansicht|liste' });
    }
    const h = flip ? flipArea(root, wide, 39) : root.addStack();
    h.setPadding(8, pad, 0, pad);
    h.centerAlignContent();
    label(h, 'Day One', large ? 24 : 17, SPACE.text, true);
    if (warn && !small) { h.addSpacer(8); label(h, warn, 11, SPACE.text2); }
    h.addSpacer();
    percent(h, count);
    const open = list.filter((x) => !x.done);
    if (showList) {
      root.addSpacer(large ? 10 : 3);
      const box = root.addStack();
      box.layoutVertically();
      if (!list.length) { const c = box.addStack(); c.setPadding(3, pad, 3, pad); label(c, calm, 15, SPACE.text2); }
      list.slice(0, small ? 3 : large ? 8 : 4).forEach((x, i) => { if (i && large) box.addSpacer(5); row(box, x, state, day, !small, small, pad, flip ? wide : 0, high); });
    } else {
      root.addSpacer();
      const front = open.length ? nextIndex(`karussell-${family}`, open.map((x) => `${x.kind}|${x.item.id}`)) : 0;
      const img = root.addImage(carousel(open.length ? open.map((x) => nameOf(x)) : calm ? [calm] : [], front, small));
      img.imageSize = new Size(small ? 158 : 338, 112);
    }
    if (flip) { if (high === 27) { root.addSpacer(9); flipArea(root, wide, rest - 9).addSpacer(); } }
    else if (showList) root.addSpacer();
  }
  return w;
}

async function ask(title, message, actions, cancel) {
  const a = new Alert();
  a.title = title;
  a.message = message;
  actions.forEach((x) => a.addAction(x));
  if (cancel) a.addCancelAction(cancel);
  return a.presentAlert();
}
async function pair() {
  if (await ask('Day One verbinden', 'Kopiere zuerst in der App „Day One“ den Kopplungscode. Tippe dann auf Einfügen und erlaube das Einsetzen.', ['Einfügen'], 'Abbrechen') !== 0) return null;
  try {
    const cfg = readCode(Pasteboard.paste());
    if (fm.fileExists(FILE)) fm.remove(FILE);
    Keychain.set(PAIR, JSON.stringify(cfg));
    Pasteboard.copy('');
    return cfg;
  } catch (e) {
    await ask('Das hat nicht geklappt', 'In der Zwischenablage liegt kein Kopplungscode. Kopiere ihn in der App „Day One“ und starte das Skript nochmals.', ['OK']);
    return null;
  }
}
async function main() {
  let cfg = Keychain.contains(PAIR) ? JSON.parse(Keychain.get(PAIR)) : null;
  const inWidget = config.runsInWidget || config.runsInAccessoryWidget;
  const tap = args.widgetAction ? args.widgetAction.id : (args.queryParameters || {}).tick;
  if (!inWidget && !tap) {
    const own = fm.fileExists(ownFile('medium'));
    const menu = ['Vorschau', 'Eigenes Hintergrundbild', ...(own ? ['Wieder Nacht-Skyline'] : []), 'Neu verbinden'];
    const choice = cfg ? menu[await ask('Day One', 'Das Widget ist verbunden.', menu, 'Schliessen')] : 'Neu verbinden';
    if (!choice) return;
    if (choice === 'Eigenes Hintergrundbild') await chooseBackground();
    if (choice === 'Wieder Nacht-Skyline') Object.keys(SIZES).forEach((f) => { if (fm.fileExists(ownFile(f))) fm.remove(ownFile(f)); });
    if (choice === 'Neu verbinden') cfg = await pair();
    if (!cfg) return;
  }
  const local = loadLocal();
  const view = /^ansicht\|(\w+)$/.exec(tap || '');
  if (cfg && tap && !view) tick(local, tap);
  const result = cfg ? await refresh(cfg, local, !!view) : { state: null, error: null };
  const family = config.widgetFamily || 'medium';
  const image = cfg && !family.startsWith('accessory') ? await backdrop(cfg, ['small', 'large'].includes(family) ? family : 'medium') : null;
  const w = build(family, { ...result, paired: !!cfg, image, view: view ? view[1] : tap ? 'liste' : null });
  if (inWidget) Script.setWidget(w);
  else await w.presentMedium();
}
await main();
Script.complete();
