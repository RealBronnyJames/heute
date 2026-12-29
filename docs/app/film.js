// Papierbilder und die Vollbild-Geschichte, die jedes neue Bild einmal zeigt.
import { el, icon, fullscreen } from './ui.js';
import { drawing } from './welten/plan.js';
import { zeige } from './welten/wow.js';

export function paper(pic, label = pic.title) {
  const box = el('div', { cls: 'papier', role: 'img', 'aria-label': label });
  box.innerHTML = drawing(pic);
  return box;
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** items: { pic, prev, goal, color, sub }. Neue Bilder lassen sich nicht wegtippen, bevor sie sich gezeigt haben. */
export function openFilm(items, { free = false, onSeen, onDone, end = 'Fertig' } = {}) {
  let i = -1, t = 0, shown = false, held = false, paused = false, last = performance.now();
  const bars = items.map(() => el('i', {}, el('b')));
  const name = el('b'), sub = el('small'), title = el('h2', { 'aria-live': 'polite' });
  const frame = el('div', { cls: 'rahmen' }, el('div', { cls: 'bild papier' }), el('div', { cls: 'licht' }), el('canvas', { 'aria-hidden': 'true' }));
  const stop = el('button', { cls: 'x', 'aria-label': 'Anhalten', onclick: () => { paused = !paused; stop.setAttribute('aria-label', paused ? 'Weiterlaufen' : 'Anhalten'); stop.replaceChildren(icon(paused ? 'right' : 'pause')); } }, icon('pause'));
  const done = el('button', { cls: 'main', onclick: () => dlg.close() }, end);
  const back = el('button', { cls: 'tapback', 'aria-label': 'Vorheriges Bild', onclick: () => go(Math.max(0, i - 1)) });
  const next = el('button', { cls: 'tapnext', 'aria-label': 'Nächstes Bild', onclick: () => { if ((free || ready()) && i < items.length - 1) go(i + 1); } });
  const box = el('div', { cls: 'filmbox' }, back, next, el('div', { cls: 'bars', 'aria-hidden': 'true' }, bars), el('div', { cls: 'who' }, el('div', {}, name, sub), stop, free && el('button', { cls: 'x', 'aria-label': 'Schliessen', onclick: () => dlg.close() }, icon('close'))), frame, title, el('div', { cls: 'foot' }, done));
  const lead = () => (items[i].prev && !calm() ? 1000 : 150), ready = () => shown && t > lead() + (calm() ? 300 : 1500), TOTAL = 5600;
  function go(n) {
    const x = items[n], same = shown && n === i + 1 && i >= 0 && x.prev === items[i].pic;
    i = n; t = 0; shown = false;
    dlg.className = `film ${x.color}`;
    name.textContent = x.goal; sub.textContent = x.sub;
    // Zuerst das alte Bild, damit die Veränderung sichtbar wird.
    if (!same) { if (x.prev) zeige(frame, drawing(x.prev)); else frame.querySelector('.bild').replaceChildren(); }
    title.textContent = '';
    done.hidden = true; back.disabled = !n; next.disabled = n === items.length - 1;
    paint();
  }
  const paint = () => bars.forEach((b, k) => { b.firstChild.style.transform = `scaleX(${k < i ? 1 : k > i ? 0 : Math.min(1, t / TOTAL)})`; });
  const tick = setInterval(() => {
    const now = performance.now(), dt = Math.min(250, now - last);
    last = now;
    if (document.hidden || held || paused) return;
    t += dt;
    const x = items[i];
    if (!shown && t >= lead()) {
      shown = true;
      zeige(frame, drawing(x.pic), x.pic.effect, x.pic.grows);
      title.textContent = x.pic.title;
      onSeen?.(x);
    }
    if (i === items.length - 1) { if (ready() && done.hidden) { done.hidden = false; done.focus({ preventScroll: true }); } } else if (t >= TOTAL) return go(i + 1);
    paint();
  }, 50);
  const dlg = fullscreen('film', 'Neues Bild deiner Reise', box, () => { clearInterval(tick); onDone?.(); });
  // Escape schliesst erst, wenn alles gezeigt wurde. Halten hält die Geschichte an.
  dlg.addEventListener('cancel', (e) => { if (!free && done.hidden) e.preventDefault(); });
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !free && done.hidden) e.preventDefault(); if (e.key === 'ArrowRight') next.click(); if (e.key === 'ArrowLeft') back.click(); });
  for (const b of [back, next]) b.addEventListener('pointerdown', () => { held = true; });
  for (const ev of ['pointerup', 'pointercancel']) dlg.addEventListener(ev, () => { held = false; });
  dlg.addEventListener('contextmenu', (e) => e.preventDefault());
  go(0);
  return dlg;
}
