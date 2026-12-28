// Fokus: eine Sache auf dem ganzen Bildschirm. Der Timer rechnet mit gespeicherten Zeitpunkten und übersteht Neuladen und Hintergrund.
import * as L from './logic.js';
import { journeyOf, weekCount } from './stats.js';
import { S, commit, setDone, uid } from './store.js';
import { el, svg, icon, fullscreen } from './ui.js';
import { scene, TRIPS } from './journey.js';
import { say } from './plan.js';

const KEY = 'heute.timer';
const MIN = 60000;
let t = null;
let hooks = { next: () => null, start: () => {} };
export const setFocusHooks = (h) => { hooks = h; };
const keep = () => { try { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); } catch { /* Timer läuft weiter, nur nicht über Neuladen hinweg */ } };
const itemOf = (x) => (x.kind === 'routine' ? S.state.routines : S.state.todos).find((y) => y.id === x.id) ?? null;
export function loadTimer() {
  try {
    const x = JSON.parse(localStorage.getItem(KEY));
    const ok = x && ['routine', 'todo'].includes(x.kind) && /^\d{4}-\d\d-\d\d$/.test(x.day) && [x.planned, x.elapsed].every((n) => Number.isFinite(n) && n >= 0) && (x.started === null || Number.isFinite(x.started)) && Array.isArray(x.queue);
    t = ok && itemOf(x) ? x : null;
  } catch { t = null; }
  keep();
}
const elapsed = () => (t ? Math.min(t.planned || Infinity, t.elapsed + (t.started === null ? 0 : Math.max(0, Date.now() - t.started))) : 0);
const left = () => Math.max(0, t.planned - elapsed());
const face = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** Für die Rückkehr-Karte auf «Heute». */
export const timerInfo = () => {
  if (t && !itemOf(t)) { t = null; keep(); }
  return t && { label: t.label, flow: t.flow, running: t.started !== null && left() > 0, over: t.planned > 0 && left() === 0, face: t.planned ? face(left()) : '' };
};
/** Hält die gemessene Zeit fest. Danach beginnt die Messung bei null, so zählt nichts doppelt. */
function record() {
  const ms = elapsed();
  const x = itemOf(t);
  if (ms >= 20000 && x) S.state.sessions.push({ id: uid(), day: t.day, kind: t.kind, ref: t.id, goalId: t.kind === 'routine' ? L.goalOn(x, t.day) : x.goalId, ms: Math.round(ms), manual: false });
  t.elapsed = 0;
  t.started = null;
}

let audio = null;
function chime() {
  if (!audio) return;
  [660, 880].forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.25;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.2, at + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, at + 1.2);
    o.connect(g).connect(audio.destination);
    o.start(at);
    o.stop(at + 1.3);
  });
}
const unlock = () => {
  try { const Ctx = window.AudioContext ?? window.webkitAudioContext; audio ??= Ctx ? new Ctx() : null; audio?.resume()?.catch?.(() => {}); } catch { audio = null; }
};

const make = (spec) => ({ kind: spec.kind, id: spec.id, day: S.today, variant: spec.variant ?? 'full', label: spec.label, planned: (spec.minutes ?? 0) * MIN, elapsed: 0, started: spec.minutes ? Date.now() : null, queue: spec.queue ?? [], flow: spec.flow ?? null, step: !!spec.step });
/** spec: { kind, id, variant, label, minutes, queue, flow, step } */
export function startFocus(spec) {
  unlock();
  if (t && itemOf(t)) record();
  t = make(spec);
  keep();
  commit();
  openFocus();
}
export function startFlow(flow, routines) {
  const [first, ...rest] = routines;
  startFocus({ ...stepOf(first), queue: rest.map((r) => r.id), flow: flow.name });
}
const stepOf = (r) => {
  const low = S.state.day.energy === 'low' && r.min;
  return { kind: 'routine', id: r.id, variant: low ? 'min' : 'full', label: low ? r.min : r.name, minutes: low ? L.minDur(r) : L.fullDur(r) };
};

export function openFocus() {
  if (!t || document.querySelector('dialog.focus')) return;
  const C = 2 * Math.PI * 92;
  let mode = 'work', result = null, lock = null, wasOver = t.planned > 0 && left() === 0;
  const awake = async () => {
    const on = mode === 'work' && t?.started && left() > 0 && !document.hidden;
    try {
      if (on && !lock) { lock = await navigator.wakeLock?.request('screen') ?? null; lock?.addEventListener('release', () => { lock = null; }); }
      else if (!on) await lock?.release();
    } catch { /* Bildschirm darf dann ausgehen */ }
  };
  const box = el('div', { cls: 'focusbox' });
  const val = svg('circle', { cx: 100, cy: 100, r: 92, class: 'val', 'stroke-dasharray': C });
  const time = el('span', { cls: 'time', role: 'timer' });
  const paint = () => {
    if (mode !== 'work' || !t) return;
    time.textContent = t.planned ? face(left()) : '–:––';
    val.setAttribute('stroke-dashoffset', t.planned ? C * (1 - left() / t.planned) : 0);
  };
  const tick = () => {
    if (mode !== 'work' || !t) return;
    const over = t.planned > 0 && left() === 0;
    if (over && !wasOver) {
      wasOver = true;
      t.elapsed = t.planned;
      t.started = null;
      keep();
      if (!document.hidden) { chime(); navigator.vibrate?.([80, 60, 80]); }
      draw();
      awake();
    } else paint();
  };
  const run = (min) => { unlock(); if (min) { t.planned = min * MIN; t.elapsed = 0; } t.started = Date.now(); wasOver = false; keep(); draw(); awake(); };
  const pause = () => { t.elapsed = elapsed(); t.started = null; keep(); draw(); awake(); };
  const more = () => { t.elapsed = elapsed(); t.planned += 5 * MIN; t.started = Date.now(); wasOver = false; keep(); draw(); awake(); };
  const goOn = () => {
    const id = t.queue.shift();
    const r = id && S.state.routines.find((x) => x.id === id);
    if (id && (!r || L.mark(S.state, S.today, id) || !L.isDue(r, S.today))) return goOn();
    if (!r) return false;
    t = make({ ...stepOf(r), queue: t.queue, flow: t.flow });
    wasOver = false;
    keep();
    commit();
    draw();
    awake();
    return true;
  };
  const finish = (what) => { mode = 'result'; result = what; t = null; keep(); commit(); draw(); awake(); };
  /** whole: Aufgabe erledigt. Bei einem Teilschritt entscheidet das die Rückfrage. */
  const done = (whole) => {
    const item = itemOf(t), ms = elapsed(), info = { item, kind: t.kind, label: t.label, day: t.day, flow: t.flow, ms, whole };
    record();
    if (whole) setDone({ kind: t.kind, item }, t.day, t.kind === 'todo' ? true : t.variant === 'min' && L.mark(S.state, t.day, item.id) !== 'full' ? 'min' : 'full');
    navigator.vibrate?.(10);
    if (whole && t.flow && goOn()) return;
    finish(info);
  };
  const skip = () => {
    record();
    if (goOn()) return;
    t = null;
    keep();
    commit();
    dlg.close();
  };
  const close = () => dlg.close();
  const x = () => el('button', { cls: 'x', 'aria-label': t ? 'Zur Übersicht, Fokus bleibt offen' : 'Schliessen', onclick: close }, icon('close'));

  function drawResult() {
    const { item, kind, label, day, ms, whole, flow } = result;
    const goal = S.state.goals.find((g) => g.id === (kind === 'routine' ? L.goalOn(item, day) : item.goalId));
    const lines = [];
    let art = null;
    if (goal && kind === 'routine' && whole) {
      const j = journeyOf(S.state, goal);
      if (goal.journey && S.state.settings.journeys) {
        art = scene(goal.journey.motif, j.days, { place: goal.journey.place });
        const steps = TRIPS[goal.journey.motif].steps;
        lines.push(j.reached.includes(day) ? `Etappe erreicht: ${steps[j.reached.lastIndexOf(day)]}.` : j.next ? `Aktiver Tag ${j.days}. Noch ${j.left} bis «${steps[j.stage]}».` : `Aktiver Tag ${j.days}. Die Reise ist geschafft.`);
      } else lines.push(`${j.days}. aktiver Tag für «${goal.name}».`);
    }
    if (kind === 'routine' && whole) {
      const week = L.monday(S.today), n = weekCount(S.state, item, week, S.today);
      const all = [0, 1, 2, 3, 4, 5, 6].filter((i) => L.isDue(item, L.addDays(week, i))).length;
      if (n && all) lines.push(`${n} von ${all} Einheiten diese Woche.`);
    }
    if (ms >= 20000) lines.push(`${ms < MIN ? 'Unter 1 Min.' : say(Math.round(ms / MIN))} Fokuszeit.`);
    const next = hooks.next();
    box.replaceChildren(x(),
      el('div', { cls: 'mid', role: 'status' }, art ? el('div', { cls: 'art' }, art) : el('span', { cls: 'big' }, icon('check')),
        el('h2', {}, flow && whole ? `${flow} beendet` : whole ? 'Geschafft.' : 'Guter Anfang.'), el('p', {}, whole ? label : `«${item.name ?? item.text}» bleibt offen. Der erste Schritt ist gemacht.`), lines.map((l) => el('p', { cls: 'line' }, l))),
      el('div', { cls: 'foot' }, el('button', { cls: 'main', onclick: close }, 'Fertig'), next && el('button', { cls: 'skip', onclick: () => { close(); hooks.start(next); } }, `Weiter: ${next.variant.label}`)));
  }
  function draw() {
    if (mode === 'result') return drawResult();
    const item = itemOf(t);
    if (!item) { t = null; keep(); return close(); }
    if (mode === 'ask') {
      box.replaceChildren(x(), el('div', { cls: 'mid' }, el('h2', {}, 'Ist die ganze Aufgabe erledigt?'), el('p', {}, item.name ?? item.text)),
        el('div', { cls: 'foot' }, el('button', { cls: 'main', onclick: () => done(false) }, 'Nein, nur ein Anfang'), el('button', { cls: 'skip', onclick: () => done(true) }, 'Ja, ganz erledigt')));
      return;
    }
    const goal = S.state.goals.find((g) => g.id === item.goalId);
    const over = t.planned > 0 && left() === 0;
    const running = t.started !== null && !over;
    const fresh = !t.planned;
    const name = item.name ?? item.text;
    const sub = t.label !== name ? `${t.step ? 'Erster Schritt für' : t.variant === 'min' ? 'Kurzversion von' : 'Heute mehr bei'} «${name}»` : goal ? goal.why || goal.name : '';
    box.replaceChildren(x(),
      el('div', { cls: 'mid' }, t.flow && el('p', { cls: 'line' }, `${t.flow} · ${t.queue.length ? `danach noch ${t.queue.length}` : 'letzter Schritt'}`), el('h2', {}, t.label), sub && el('p', {}, sub),
        el('div', { cls: 'dial' }, svg('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, svg('circle', { cx: 100, cy: 100, r: 92 }), val), time, el('small', { 'aria-live': 'polite' }, over ? 'Zeit um' : running ? 'Läuft' : fresh ? 'Dauer wählen' : 'Pause')),
        fresh ? el('div', { cls: 'mins', role: 'group', 'aria-label': 'Timer in Minuten starten' }, [5, 15, 25, 45].map((m) => el('button', { 'aria-label': `${m} Minuten starten`, onclick: () => run(m) }, String(m))))
          : el('button', { cls: 'timer', onclick: over ? more : running ? pause : () => run() }, over ? '5 Min. mehr' : running ? 'Pause' : 'Weiter')),
      el('div', { cls: 'foot' }, el('button', { cls: 'main', onclick: () => { if (t.step) { if (running) { t.elapsed = elapsed(); t.started = null; keep(); } mode = 'ask'; draw(); awake(); } else done(true); } }, t.step ? 'Schritt geschafft' : 'Erledigt'),
        el('button', { cls: 'skip', onclick: skip }, t.flow ? 'Überspringen, bleibt offen' : 'Beenden, bleibt offen')));
    paint();
  }
  const dlg = fullscreen('focus', 'Fokus', box, () => { clearInterval(beat); document.removeEventListener('visibilitychange', back); mode = 'closed'; awake(); hooks.closed?.(); });
  const beat = setInterval(tick, 250);
  const back = () => { tick(); awake(); };
  document.addEventListener('visibilitychange', back);
  draw();
  awake();
}
