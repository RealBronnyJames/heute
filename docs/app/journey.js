// Namen der Papierwelten und der Himmel der Tageskarte.
import { svg as s, fmt } from './ui.js';
import { addDays } from './logic.js';

export const TRIPS = {
  mountain: { name: 'Der kleine Stern', text: 'Ein Stern ist vom Himmel gefallen. Du bringst ihn zurück.' },
  island: { name: 'Die Insel', text: 'Aus einem Haufen Sand wird ein verrücktes Paradies.' },
  rocket: { name: 'Die Rakete', text: 'Aus Schrott gebaut, und dann von Planet zu Planet.' },
  tree: { name: 'Der Baum', text: 'Ein kleiner Samen hat grosse Pläne.' },
  egg: { name: 'Das Monster-Ei', text: 'Im Garten liegt ein Ei. Und es wackelt.' },
  city: { name: 'Die Stadt', text: 'Vom Zelt zur Grossstadt, mit einigen Pannen.' },
  sea: { name: 'Die Tiefsee', text: 'Immer tiefer, immer seltsamer.' },
  truck: { name: 'Der Imbisswagen', text: 'Alles beginnt mit einer einzigen Wurst.' },
  band: { name: 'Die Band', text: 'Vom Keller auf die ganz grosse Bühne.' },
};
/** Ein Satz zum Stand einer Papierwelt. */
export const worldLine = (w, today) => (w.nextDay ? `Bild ${w.seen || 1} von ${w.total}, das nächste kommt ${w.nextDay === addDays(today, 1) ? 'morgen' : `am ${fmt(w.nextDay, { weekday: 'long', day: 'numeric', month: 'long' })}`}.` : 'Alle Bilder sind da. Die Reise ist geschafft.');
const c = (x, y, r, fill, more) => s('circle', { cx: x, cy: y, r, fill, ...more });
const e = (x, y, rx, ry, fill, more) => s('ellipse', { cx: x, cy: y, rx, ry, fill, ...more });
const p = (d, fill, more) => s('path', { d, fill, ...more });
const cloud = (x, y, k, o = 0.9, cls = 'drift') => s('g', { transform: `translate(${x} ${y}) scale(${k})` }, s('g', { class: cls, opacity: o }, e(0, 0, 26, 9, '#fff'), c(-10, -6, 10, '#fff'), c(6, -9, 13, '#fff')));
/** Himmel der Tageskarte: Morgensonne, Tag, Abend und Sterne. */
export function sky(time) {
  const star = [[24, 20], [70, 44], [120, 16], [168, 38], [214, 14], [262, 46], [296, 10], [340, 62], [300, 84], [40, 88], [190, 76]];
  return s('svg', { class: 'sky', viewBox: '0 0 360 200', preserveAspectRatio: 'xMaxYMin slice', 'aria-hidden': 'true' },
    time === 'morning' ? [c(342, 18, 74, '#ffd27a', { opacity: 0.1 }), c(342, 18, 42, '#ffd98f', { opacity: 0.12 }), c(342, 18, 10, '#ffe7b0', { opacity: 0.85 })]
      : time === 'day' ? [c(342, 18, 42, '#fff', { opacity: 0.08 }), c(342, 18, 10, '#fff', { opacity: 0.6 }), cloud(262, 58, 1.2, 0.16), cloud(330, 92, 0.9, 0.12)]
        : [star.slice(0, time === 'night' ? 11 : 7).map(([x, y], i) => c(x, y, i % 3 ? 1.2 : 1.9, '#fff', { opacity: 0.75, class: i % 2 ? 'twinkle' : null })), p('M341 11A9.5 9.5 0 1 0 349 24.500A8 8 0 0 1 341 11Z', '#fff4d6', { opacity: 0.9 })],
    p('M0 176Q80 146 170 172T360 156V200H0Z', '#000', { opacity: 0.1 }), p('M0 190Q120 164 230 188T360 180V200H0Z', '#000', { opacity: 0.12 }));
}
