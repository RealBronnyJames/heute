// Welche Bilder ein Ziel bekommt und an welchem Tag. Ohne Oberfläche, mit Tests.
import { STORY } from './story.js';
import { INSEL, BAUM } from './wachsen.js';
import { RAKETE } from './rakete.js';
import { EI } from './ei.js';
import { STADT } from './stadt.js';
import { MEER } from './meer.js';
import { WAGEN } from './wagen.js';
import { BAND } from './band.js';
// Geschichten und wachsende Orte wechseln sich ab.
const WELT = { mountain: STORY, island: INSEL, rocket: RAKETE, tree: BAUM, egg: EI, city: STADT, sea: MEER, truck: WAGEN, band: BAND }, FOLGE = Object.keys(WELT), LETZTES = 45;
/** Orte, die Bild für Bild weiterwachsen. Alle anderen Welten erzählen eine Geschichte. */
export const growing = (motif) => ['island', 'tree', 'city', 'truck'].includes(motif);
export const MAX_DAYS = 730;
/** Höchstens 4 Tage bis zum nächsten Bild, kurze Ziele bekommen mindestens 4 bzw. 6 Bilder. */
export const pictures = (days) => Math.max(days < 4 ? days : days <= 9 ? 4 : days <= 21 ? 6 : 1, Math.ceil((days - 1) / 4) + 1);
/** Eine Welt über höchstens 180 Tage. Die Geschichte wählt ihre wichtigsten Szenen, die anderen Welten wachsen gleichmässig. */
function part(motif, days, offset) {
  const n = pictures(days), all = WELT[motif], even = (i) => (n === 1 ? LETZTES : Math.round((i * LETZTES) / (n - 1)));
  const pick = !growing(motif) ? all.map((x, i) => [x[2], i]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]).sort((a, b) => a - b) : Array.from({ length: n }, (_, i) => even(i));
  return pick.map((scene, i) => ({ motif, scene, before: i ? pick[i - 1] + 1 : 0, day: offset + (n === 1 ? 1 : 1 + Math.round((i * (days - 1)) / (n - 1))), title: all[scene][0], effect: all[scene][1], grows: growing(motif) && i > 0 }));
}
const cache = new Map();
/** Alle Bilder einer Reise. Nach 180 Tagen beginnt die nächste Welt. */
export function album(motif, days) {
  const key = `${motif}${days}`;
  if (!cache.has(key)) {
    const parts = Math.ceil(days / 180), list = [];
    for (let i = 0, used = 0; i < parts; i++) {
      const len = Math.ceil((days - used) / (parts - i));
      list.push(...part(FOLGE[(FOLGE.indexOf(motif) + i) % FOLGE.length], len, used));
      used += len;
    }
    cache.set(key, list);
  }
  return cache.get(key);
}
/** Das Bild als SVG-Text. Er entsteht nur aus festen Formen und enthält nie Eingaben. */
export const drawing = (p) => `<svg viewBox="0 0 360 220" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${WELT[p.motif][p.scene][3](p.before)}</svg>`;
