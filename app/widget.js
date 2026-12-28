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
const MOTIFS = ['mountain', 'tree', 'island', 'city', 'route'];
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

  const goals = must(raw.goals).map((g) => ({
    id: id(g.id), name: str(g.name), why: str(g.why), color: pick(g.color, COLORS, COLORS[0]), icon: pick(g.icon, GOAL_ICONS, GOAL_ICONS[0]),
    message: str(g.message), msgDay: opt(g.msgDay, day),
    journey: g.journey ? { motif: pick(g.journey.motif, MOTIFS, MOTIFS[0]), from: opt(g.journey.from, day), place: str(g.journey.place) } : null,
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
  const trips = arr(raw.trips).map((t) => ({ id: id(t.id), name: str(t.name), motif: pick(t.motif, MOTIFS, MOTIFS[0]), place: str(t.place), to: day(t.to) }));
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

async function refresh(cfg, local) {
  let error = null;
  let data = null;
  const store = remote(cfg, http, nonce);
  try {
    const got = await store.read('app');
    if (got) { local.box = got.box; data = got.data; }
  } catch (e) { error = e; }
  if (!data && local.box) try { data = JSON.parse(unseal(b64dec(cfg.key), 'app', local.box)); } catch (e) { local.box = null; }
  if (data) local.ops = local.ops.filter((o) => !data.applied.includes(o.op));
  saveLocal(local);
  const ids = local.ops.map((o) => o.op).join();
  if (ids !== local.sent && !(error && error.status === 401)) try {
    local.sha = await store.write('haken', { ops: local.ops }, local.sha);
    local.sent = ids;
    saveLocal(local);
  } catch (e) { error = error || e; }
  const state = data && parseState(data);
  if (state) applyOps(state, local.ops);
  return { state, error };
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
function row(box, x, state, day, tappable) {
  const s = box.addStack();
  s.layoutHorizontally();
  s.centerAlignContent();
  const color = x.kind === 'todo' ? 'gray' : ((state.goals.find((g) => g.id === x.item.goalId) || {}).color || 'blue');
  const sym = SFSymbol.named(x.done ? 'checkmark.circle.fill' : 'circle');
  sym.applyFont(Font.systemFont(20));
  const img = s.addImage(sym.image);
  img.imageSize = new Size(21, 21);
  img.tintColor = x.done ? UI[color] : UI.text2;
  s.addSpacer(8);
  const name = x.kind === 'todo' ? x.item.text : x.item.name;
  label(s, name, 15, x.done ? UI.text2 : UI.text, x.prio && !x.done);
  s.addSpacer();
  const id = [x.kind, x.item.id, day, x.done ? 0 : 1].join('|');
  if (typeof s.setAction === 'function') s.setAction(`${name} ${x.done ? 'wieder öffnen' : 'erledigt'}`, { id });
  else if (tappable) s.url = `scriptable:///run/${encodeURIComponent(Script.name())}?tick=${encodeURIComponent(id)}`;
}
function build(family, { state, error, paired }) {
  const w = new ListWidget();
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 1);
  w.refreshAfterDate = new Date(Math.min(+midnight, +now + 15 * 60000));
  const lock = family.startsWith('accessory');
  if (!lock) w.backgroundColor = UI.bg;
  if (!state) {
    label(w, 'Heute', lock ? 13 : 17, lock ? null : UI.text, true);
    const hint = !paired ? 'In Scriptable öffnen und verbinden' : error && error.status === 401 ? 'GitHub-Zugang erneuern' : error ? 'Keine Verbindung' : 'Öffne zuerst die App';
    const t = label(w, hint, lock ? 12 : 14, lock ? null : UI.text2);
    t.lineLimit = 3;
    return w;
  }
  const day = isoDay(now);
  const items = dayItems(state, day);
  const sorted = [...items.main, ...items.rest];
  const list = [...sorted.filter((x) => !x.done), ...sorted.filter((x) => x.done)];
  const view = { total: list.length, open: list.filter((x) => !x.done).length };
  const old = overdue(state, day).length;
  const calm = view.total ? 'Fertig für heute.' : 'Nichts geplant.';
  const nameOf = (x) => (x.kind === 'todo' ? x.item.text : x.item.name);

  if (family === 'accessoryInline') {
    label(w, view.open ? `${view.open} offen · ${nameOf(list[0])}` : calm, 13);
  } else if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    ring(w, view, 52, true);
  } else if (family === 'accessoryRectangular') {
    const open = list.filter((x) => !x.done);
    if (!open.length) label(w, calm, 15, null, true);
    open.slice(0, 3).forEach((x, i) => label(w, i === 2 && open.length > 3 ? `+ ${open.length - 2} weitere` : `○ ${nameOf(x)}`, 14, null, i === 0));
  } else {
    const warn = error && (error.status === 401 || error.status === 403) ? 'GitHub-Zugang erneuern' : old ? `${old} von früher offen` : '';
    const rows = (box, max) => {
      if (!list.length) label(box, calm, 15, UI.text2);
      list.slice(0, max).forEach((x, i) => { if (i) box.addSpacer(family === 'large' ? 11 : 8); row(box, x, state, day, family !== 'small'); });
    };
    if (family === 'medium') {
      w.setPadding(14, 16, 14, 16);
      const h = w.addStack();
      h.centerAlignContent();
      const left = h.addStack();
      left.layoutVertically();
      left.size = new Size(72, 0);
      label(left, 'Heute', 17, UI.text, true);
      left.addSpacer(10);
      ring(left, view, 58);
      if (warn) { left.addSpacer(8); const t = label(left, warn, 11, UI.text2); t.lineLimit = 2; }
      h.addSpacer(12);
      const right = h.addStack();
      right.layoutVertically();
      rows(right, 4);
    } else {
      const small = family === 'small';
      w.setPadding(14, 14, 14, 14);
      const h = w.addStack();
      h.centerAlignContent();
      label(h, 'Heute', small ? 17 : 24, UI.text, true);
      h.addSpacer();
      if (small) label(h, view.total && !view.open ? '✓' : String(view.open), 17, view.open ? UI.blue : UI.green, true);
      else ring(h, view, 44);
      w.addSpacer(small ? 10 : 14);
      const body = w.addStack();
      body.layoutVertically();
      rows(body, small ? 3 : 8);
      w.addSpacer();
      if (warn && !small) label(w, warn, 12, UI.text2);
    }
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
  if (await ask('Heute verbinden', 'Kopiere zuerst in der App „Heute“ den Kopplungscode. Tippe dann auf Einfügen und erlaube das Einsetzen.', ['Einfügen'], 'Abbrechen') !== 0) return null;
  try {
    const cfg = readCode(Pasteboard.paste());
    if (fm.fileExists(FILE)) fm.remove(FILE);
    Keychain.set(PAIR, JSON.stringify(cfg));
    Pasteboard.copy('');
    return cfg;
  } catch (e) {
    await ask('Das hat nicht geklappt', 'In der Zwischenablage liegt kein Kopplungscode. Kopiere ihn in der App „Heute“ und starte das Skript nochmals.', ['OK']);
    return null;
  }
}
async function main() {
  let cfg = Keychain.contains(PAIR) ? JSON.parse(Keychain.get(PAIR)) : null;
  const inWidget = config.runsInWidget || config.runsInAccessoryWidget;
  const tap = args.widgetAction ? args.widgetAction.id : (args.queryParameters || {}).tick;
  if (!inWidget && !tap) {
    const choice = cfg ? await ask('Heute', 'Das Widget ist verbunden.', ['Vorschau', 'Neu verbinden'], 'Schliessen') : 1;
    if (choice === -1) return;
    if (choice === 1) cfg = await pair();
    if (!cfg) return;
  }
  const local = loadLocal();
  if (cfg && tap) tick(local, tap);
  const result = cfg ? await refresh(cfg, local) : { state: null, error: null };
  const w = build(config.widgetFamily || 'medium', { ...result, paired: !!cfg });
  if (inWidget) Script.setWidget(w);
  else await w.presentMedium();
}
await main();
Script.complete();
