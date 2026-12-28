// Eigene kleine Landschaften als SVG. Alles entsteht hier aus Formen, ohne Bilder und ohne Netz.
import { svg as s } from './ui.js';
import { STAGES } from './stats.js';

export const TRIPS = {
  mountain: { name: 'Bergtour', steps: ['Wanderweg', 'Hütte', 'Sonnenaufgang über den Wolken', 'Gipfel'] },
  tree: { name: 'Baum', steps: ['Keimling', 'Junger Baum', 'Blüte', 'Grosser Baum'] },
  island: { name: 'Insel', steps: ['Erste Palme', 'Hütte am Strand', 'Leuchtturm', 'Lebendige Insel'] },
  city: { name: 'Stadt', steps: ['Erstes Haus', 'Belebte Strasse', 'Park und Brücke', 'Leuchtende Stadt'] },
  route: { name: 'Reiseroute', steps: ['Abfahrt', 'Erste Stadt', 'Küste', 'Am Ziel'] },
};
const FRAC = [0, 0.1, 0.4, 0.72, 1];
/** Fortschritt 0 bis 1, auch zwischen den Etappen stetig. */
export const fraction = (days) => {
  const at = [0, ...STAGES];
  for (let i = 1; i < at.length; i++) if (days < at[i]) return FRAC[i - 1] + ((FRAC[i] - FRAC[i - 1]) * (days - at[i - 1])) / (at[i] - at[i - 1]);
  return 1;
};
let no = 0;
const grad = (id, stops, horizontal) => s('linearGradient', { id, x1: 0, y1: 0, x2: horizontal ? 1 : 0, y2: horizontal ? 0 : 1 }, stops.map(([o, c, a]) => s('stop', { offset: o, 'stop-color': c, 'stop-opacity': a ?? 1 })));
const c = (x, y, r, fill, more) => s('circle', { cx: x, cy: y, r, fill, ...more });
const e = (x, y, rx, ry, fill, more) => s('ellipse', { cx: x, cy: y, rx, ry, fill, ...more });
const p = (d, fill, more) => s('path', { d, fill, ...more });
const r = (x, y, w, h, fill, rx = 0, more = {}) => s('rect', { x, y, width: w, height: h, fill, rx, ...more });
const cloud = (x, y, k, o = 0.9, cls = 'drift') => s('g', { transform: `translate(${x} ${y}) scale(${k})` }, s('g', { class: cls, opacity: o }, e(0, 0, 26, 9, '#fff'), c(-10, -6, 10, '#fff'), c(6, -9, 13, '#fff')));
const pine = (x, y, k, a = '#2f6b4f', b = '#24553f') => s('g', { transform: `translate(${x} ${y}) scale(${k})` }, r(-1.5, -3, 3, 5, '#6b4a33'), p('M0-26L9-11H4L12-2H-12L-4-11H-9Z', a), p('M0-26L9-11H4L12-2H0Z', b));
const birds = (x, y) => p(`M${x} ${y}q4-5 8 0q4-5 8 0M${x + 22} ${y + 8}q3-4 6 0q3-4 6 0`, 'none', { stroke: '#3a4a63', 'stroke-width': 1.6, 'stroke-linecap': 'round' });
const house = (x, y, wall, roof, k = 1) => s('g', { transform: `translate(${x} ${y}) scale(${k})` }, r(-13, -16, 26, 16, wall), r(1, -16, 12, 16, '#000', 0, { opacity: 0.1 }), p('M-17-15L0-28L17-15Z', roof), r(-8, -11, 6, 6, '#ffe39a', 1), r(3, -10, 6, 10, '#5b4032', 1));
/** Punkt auf einem Linienzug bei Anteil t der Länge. */
const along = (pts, t) => {
  const len = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  let rest = t * len.reduce((a, b) => a + b, 0);
  for (let i = 0; i < len.length; i++) {
    if (rest <= len[i] || i === len.length - 1) { const k = Math.min(1, rest / len[i]); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]; }
    rest -= len[i];
  }
  return pts[0];
};
const trail = (pts, f, done, todo, w = 4) => {
  const line = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', points: pts.map((q) => q.join()).join(' ') };
  const total = pts.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
  return [s('polyline', { ...line, stroke: todo, 'stroke-width': w * 0.7, 'stroke-dasharray': '1 7' }), f > 0 && s('polyline', { ...line, stroke: done, 'stroke-width': w, 'stroke-dasharray': `${total * f} ${total}` })];
};
const marker = ([x, y], color = '#ff5a36') => s('g', { transform: `translate(${x} ${y})` }, c(0, 0, 10, color, { opacity: 0.28, class: 'pulse' }), p('M0 0C-8-9-8-12-8-15A8 8 0 0 1 8-15C8-12 8-9 0 0Z', color, { stroke: '#fff', 'stroke-width': 1.8 }), c(0, -14.5, 3, '#fff'));

function mountain(f, st, id) {
  const pts = [[24, 206], [96, 192], [150, 197], [196, 178], [150, 164], [118, 150], [160, 138], [204, 126], [176, 111], [160, 98], [192, 84], [186, 68], [181, 48]];
  const dawn = st >= 3;
  return [
    grad(`${id}s`, dawn ? [[0, '#5a6fc4'], [0.45, '#f29b88'], [1, '#ffe0a8']] : [[0, '#6fb4ee'], [1, '#e4f3fb']]), grad(`${id}m`, [[0, '#8290ac'], [1, '#4e7a6d']]), grad(`${id}d`, [[0, '#5f6d8c'], [1, '#376053']]),
    r(0, 0, 360, 220, `url(#${id}s)`), c(286, dawn ? 74 : 40, dawn ? 27 : 17, dawn ? '#fff1b8' : '#fff6cf'), c(286, dawn ? 74 : 40, dawn ? 46 : 30, '#fff', { opacity: 0.22 }),
    p('M0 150L44 96L80 128L122 78L170 140L232 88L276 126L318 92L360 134V220H0Z', dawn ? '#b98ba6' : '#a9c4dc', { opacity: 0.75 }), p('M0 172L54 128L104 160L152 118L250 156L304 118L360 158V220H0Z', dawn ? '#94799f' : '#86a9bf', { opacity: 0.85 }),
    p('M60 220L181 46L318 220Z', `url(#${id}m)`), p('M181 46L318 220H206L188 150L200 104Z', `url(#${id}d)`), p('M181 46L152 88L166 82L176 94L188 80L202 92L212 86Z', '#fff'), p('M181 46L188 80L202 92L212 86Z', '#d8e2f0'),
    dawn && s('g', {}, cloud(70, 128, 1.5, 0.92), cloud(292, 136, 1.7, 0.92), cloud(238, 116, 0.8, 0.8)), !dawn && s('g', {}, cloud(74, 48, 1), cloud(230, 34, 0.7, 0.8)),
    p('M0 188Q80 168 170 192T360 184V220H0Z', '#5d9a63'), p('M0 202Q100 186 200 206T360 200V220H0Z', '#437c50'),
    trail(pts, f, '#fff3cf', 'rgba(255,255,255,.75)'),
    [[40, 0.04], [66, 0.07], [300, 0.14], [330, 0.2], [272, 0.27], [346, 0.33]].map(([x, t], i) => f >= t && pine(x, 200 + (i % 3) * 5, 0.9 + (i % 2) * 0.25)),
    f >= 0.4 && s('g', {}, house(132, 152, '#a5673f', '#7a3d2b', 0.72)), f >= 0.72 && house(172, 101, '#b87a4e', '#8a3b32', 0.5), [0.48, 0.56, 0.64].map((t, i) => f >= t && pine(96 + i * 12, 168 - i * 5, 0.5)),
    f >= 1 && s('g', {}, r(180, 22, 2.4, 26, '#5b4032'), p('M182 23L203 29L182 36Z', '#e23b3b', { class: 'wave' }), birds(98, 40)),
    f > 0 && f < 1 && marker(along(pts, f)),
  ];
}
function tree(f, st, id) {
  const bloom = st >= 3, full = f >= 1;
  const k = 0.22 + f * 0.78;
  const leaves = [[0, -98, 25], [-24, -84, 22], [24, -86, 22], [-42, -66, 19], [42, -68, 19], [0, -74, 24], [-20, -112, 18], [20, -114, 18], [-58, -82, 15], [58, -84, 15], [0, -128, 17], [-38, -102, 16], [38, -104, 16], [0, -54, 17]];
  const n = Math.max(3, Math.ceil(f * leaves.length));
  return [
    grad(`${id}s`, bloom ? [[0, '#8fc6f2'], [1, '#ffe9ef']] : [[0, '#8ccbf0'], [1, '#f1f9e6']]), grad(`${id}g`, [[0, '#8bc26d'], [1, '#4f8f4c']]),
    r(0, 0, 360, 220, `url(#${id}s)`), c(62, 46, 18, '#fff3bf'), c(62, 46, 32, '#fff', { opacity: 0.25 }), cloud(284, 44, 1.1), cloud(222, 72, 0.7, 0.75),
    p('M0 150Q90 118 190 148T360 132V220H0Z', '#b4d9a0'), p('M0 170Q110 138 220 166T360 156V220H0Z', '#9bcb85'), p('M0 194Q180 146 360 194V220H0Z', `url(#${id}g)`), e(180, 180, 20 + f * 56, 4 + f * 5, '#2f6137', { opacity: 0.28 }),
    f <= 0 && s('g', {}, e(180, 178, 11, 4, '#7a5636'), e(180, 175, 4, 3, '#c89b5f')),
    f > 0 && f < 0.14 && s('g', { class: 'sway' }, p('M180 179Q181 168 179 158', 'none', { stroke: '#4f8f4c', 'stroke-width': 3, 'stroke-linecap': 'round' }), p('M179 160Q164 158 160 147Q176 146 179 160Z', '#6db35a'), p('M179 163Q193 160 197 149Q182 149 179 163Z', '#8bcb70')),
    f >= 0.14 && s('g', { transform: `translate(180 181) scale(${k})` },
      p('M-9 2Q-4-30-7-62L-30-86L-26-90L-3-72L0-104L4-72L26-92L30-88L8-60Q5-28 10 2Q0-3-9 2Z', '#80563a'), p('M2 0Q3-34 4-72L26-92L30-88L8-60Q5-28 10 2Z', '#5f3e2a'),
      s('g', { class: 'sway' }, leaves.slice(0, n).map(([x, y, q], i) => c(x, y, q, ['#4f9c55', '#5fae5f', '#73bd68'][i % 3])), leaves.slice(0, n).map(([x, y, q]) => c(x - q * 0.25, y - q * 0.3, q * 0.5, '#a5d986', { opacity: 0.5 })),
        bloom && leaves.slice(0, n).map(([x, y], i) => [c(x + 6, y - 5, 3.4, '#ffd3e2'), c(x - 8, y + 4, 2.8, i % 2 ? '#fff' : '#ffb3cd')]), full && [[-30, -72], [28, -78], [4, -96], [-50, -80], [46, -90], [-8, -120]].map(([x, y]) => c(x, y, 5, '#e84b3c')))),
    [[70, 0.2], [92, 0.3], [276, 0.36], [300, 0.5], [118, 0.58], [252, 0.66], [324, 0.8], [44, 0.88]].map(([x, t], i) => f >= t && s('g', {}, p(`M${x} 204v-9`, 'none', { stroke: '#3a7442', 'stroke-width': 1.6 }), c(x, 193, 3.4, ['#ff8a65', '#ffd54f', '#ba68c8'][i % 3]), c(x, 193, 1.2, '#fff'))),
    full && s('g', {}, r(258, 176, 34, 3.5, '#8a5a3a', 1), r(262, 179, 3, 10, '#6b442b'), r(285, 179, 3, 10, '#6b442b'), birds(262, 88)),
  ];
}
function island(f, st, id) {
  const palm = (x, y, k) => s('g', { transform: `translate(${x} ${y}) scale(${k})` }, p('M-3 0Q2-22-3-44L3-44Q8-20 4 0Z', '#94683f'), s('g', { class: 'sway' }, ['M0-44Q-18-56-30-40Q-14-46 0-44', 'M0-44Q18-58 32-42Q14-48 0-44', 'M0-44Q-10-66-26-62Q-10-56 0-44', 'M0-44Q12-66 26-60Q12-56 0-44', 'M0-44Q4-30 16-26Q10-38 0-44'].map((d, i) => p(d, i % 2 ? '#3f9a5c' : '#2f8550'))));
  return [
    grad(`${id}s`, st >= 4 ? [[0, '#6b6fc9'], [0.6, '#ff9f8a'], [1, '#ffe1a6']] : [[0, '#69bdf0'], [1, '#e2f6fb']]), grad(`${id}w`, [[0, '#46b7cf'], [1, '#1c6f9c']]),
    r(0, 0, 360, 130, `url(#${id}s)`), c(74, st >= 4 ? 92 : 44, 19, '#fff3bf'), c(74, st >= 4 ? 92 : 44, 34, '#fff', { opacity: 0.22 }), cloud(270, 36, 1), cloud(176, 58, 0.65, 0.75), p('M0 124Q30 104 66 120T120 124V132H0Z', '#8bb8c9', { opacity: 0.8 }),
    r(0, 122, 360, 98, `url(#${id}w)`), [[40, 146], [300, 140], [70, 196], [286, 204], [20, 172], [330, 176]].map(([x, y]) => p(`M${x} ${y}q7-4 14 0t14 0`, 'none', { stroke: '#fff', 'stroke-width': 1.6, opacity: 0.5, 'stroke-linecap': 'round' })),
    e(182, 176, 122, 25, '#fff', { opacity: 0.28 }), e(182, 172, 114, 23, '#f3d99a'), e(182, 166, 98, 18, '#e6c57d', { opacity: 0.5 }), p('M100 164Q128 126 178 134Q226 116 262 162Q180 178 100 164Z', '#69b36a'), p('M150 152Q190 122 236 146Q256 152 262 162Q206 172 160 166Z', '#4d9a58'),
    f >= 0.1 && palm(126, 162, 0.95), f >= 0.2 && palm(142, 166, 0.65), f >= 0.28 && [c(108, 171, 3, '#8f8577'), c(115, 173, 2.2, '#a59a8b')],
    f >= 0.4 && s('g', {}, house(182, 160, '#d9a566', '#a9552f', 0.95), p('M182 162Q178 172 170 178', 'none', { stroke: '#f3d99a', 'stroke-width': 4, 'stroke-linecap': 'round' })), f >= 0.5 && palm(212, 158, 0.72),
    f >= 0.56 && s('g', {}, r(244, 172, 38, 3.5, '#8a5a3a'), [250, 262, 276].map((x) => r(x, 174, 2.4, 11, '#6b442b'))), f >= 0.63 && s('g', { class: 'float' }, p('M288 180H322Q317 190 305 190Q293 190 288 180Z', '#c8493a'), r(304, 156, 2, 24, '#6b442b'), p('M307 158L321 177H307Z', '#fff')),
    f >= 0.72 && s('g', {}, p('M232 150L235 106H247L250 150Z', '#fff'), r(234, 118, 14, 8, '#e2483d'), r(233, 134, 16, 8, '#e2483d'), r(235, 98, 12, 9, '#ffe27a'), p('M233 98L241 90L249 98Z', '#b5352d'), p('M247 102L330 82V120Z', '#fff3b0', { opacity: 0.35 })),
    f >= 0.8 && [[150, 160, '#ff7aa2'], [158, 163, '#ffd54f'], [204, 164, '#fff'], [220, 163, '#ff7aa2']].map(([x, y, q]) => c(x, y, 2.6, q)), f >= 0.88 && s('g', {}, p('M160 176L164 168L168 176Z', '#ff9a3c'), p('M162 176L164 171L166 176Z', '#ffe27a')), f >= 0.94 && birds(120, 68),
    f >= 1 && s('g', {}, p('M126 120Q154 134 182 134T242 116', 'none', { stroke: '#6b442b', 'stroke-width': 1 }), [138, 152, 167, 196, 212, 228].map((x, i) => c(x, [126, 130, 134, 134, 130, 124][i], 2.6, ['#ffe27a', '#ff9f8a', '#fff'][i % 3])), house(156, 156, '#e8c08a', '#4a7fa5', 0.55), c(200, 166, 3, '#f0c39b'), r(197.500, 168, 5, 7, '#3f7fc4', 2), c(209, 167, 2.800, '#a9704c'), r(206.600, 169, 4.800, 6.500, '#e2483d', 2)),
  ];
}
function city(f, st, id) {
  const night = st >= 4;
  const all = [[164, 40, 34, '#e08b5a', 0.1], [128, 54, 30, '#d9b26a', 0.17], [204, 62, 30, '#7f9cc0', 0.24], [96, 44, 28, '#c97b7b', 0.31], [238, 82, 32, '#8f86bd', 0.4], [62, 70, 30, '#6fa3a0', 0.48], [274, 58, 30, '#d99a6c', 0.56], [150, 104, 30, '#5f7fae', 0.64], [30, 52, 28, '#b68fb5', 0.8], [308, 92, 32, '#5f8f9f', 0.88], [216, 124, 26, '#6f74b3', 0.95]];
  const order = [...all].sort((a, b) => b[1] - a[1]);
  return [
    grad(`${id}s`, night ? [[0, '#1c2350'], [0.65, '#6a4c93'], [1, '#f2916f']] : [[0, '#86c3ef'], [1, '#fdeedd']]), grad(`${id}w`, night ? [[0, '#5b4a8a'], [1, '#1f2a5a']] : [[0, '#7cc0dc'], [1, '#4b93b8']]),
    r(0, 0, 360, 180, `url(#${id}s)`), night ? s('g', {}, [[40, 24], [90, 40], [150, 18], [210, 34], [270, 20], [330, 44], [120, 60]].map(([x, y]) => c(x, y, 1.3, '#fff')), c(304, 34, 13, '#fff3cf')) : s('g', {}, c(300, 40, 17, '#fff3bf'), cloud(80, 40, 1), cloud(210, 30, 0.7, 0.8)),
    p('M0 158Q70 128 150 150T360 138V190H0Z', night ? '#3d3a70' : '#a9c9a0'), r(0, 166, 360, 24, night ? '#33416a' : '#8cbf84'),
    order.map(([x, h, w, col, t]) => f >= t && s('g', {}, r(x, 176 - h, w, h, col, 2), r(x + w * 0.62, 176 - h, w * 0.38, h, '#000', 2, { opacity: 0.14 }), h < 48 && p(`M${x - 3} ${176 - h}L${x + w / 2} ${164 - h}L${x + w + 3} ${176 - h}Z`, '#9b4a3a'),
      Array.from({ length: Math.floor((h - 10) / 13) }, (_, i) => [0, 1, 2].map((j) => r(x + 5 + j * 8, 184 - h + i * 13, 4.5, 6.5, night || (i + j) % 3 === 0 ? '#ffe39a' : '#dbeaf5', 1))))),
    r(0, 175, 360, 7, night ? '#4c4a63' : '#8f959e'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => r(12 + i * 40, 178, 18, 1.4, '#fff', 0, { opacity: 0.7 })), r(0, 182, 360, 38, `url(#${id}w)`), [[30, 194], [120, 206], [220, 198], [300, 210]].map(([x, y]) => p(`M${x} ${y}q7-3 14 0t14 0`, 'none', { stroke: '#fff', 'stroke-width': 1.4, opacity: 0.45 })),
    f <= 0 && s('g', {}, r(164, 158, 34, 18, '#c9a46f'), r(170, 150, 2, 26, '#8a5a3a'), r(170, 150, 24, 10, '#fff', 1)),
    f >= 0.4 && s('g', { class: 'float' }, r(60, 167, 26, 9, '#e2483d', 3), r(65, 162, 14, 6, '#bfe0f2', 2), c(66, 176, 2.800, '#222'), c(80, 176, 2.800, '#222')), [[118, 0.36], [200, 0.45], [262, 0.52], [54, 0.6], [340, 0.68], [20, 0.76]].map(([x, t]) => f >= t && s('g', {}, r(x - 1, 164, 2, 12, '#6b4a33'), c(x, 160, 7, '#4f9c55'), c(x - 2, 158, 3.500, '#86c775'))),
    f >= 0.72 && s('g', {}, p('M110 214Q180 170 250 214', 'none', { stroke: '#8a3f33', 'stroke-width': 4 }), r(92, 200, 176, 5, '#a9523f'), [130, 155, 180, 205, 230].map((x) => r(x, 190, 1.600, 12, '#8a3f33'))), f >= 1 && s('g', {}, p('M130 206Q134 212 128 218M206 206Q202 212 208 219', 'none', { stroke: '#ffe39a', 'stroke-width': 2, opacity: 0.6 }), [[70, 62, '#ffb74d'], [250, 54, '#f48fb1']].map(([x, y, q]) => s('g', { class: 'float' }, c(x, y, 9, q), p(`M${x - 5} ${y + 8}L${x} ${y + 15}L${x + 5} ${y + 8}Z`, '#8a5a3a')))),
  ];
}
function route(f, st, id, place) {
  const pts = [[36, 178], [82, 160], [116, 172], [150, 134], [196, 146], [226, 112], [262, 124], [288, 86], [320, 62]];
  const stops = FRAC.slice(1).map((t) => along(pts, t));
  return [
    grad(`${id}w`, [[0, '#8fd3e6'], [1, '#4fa3c7']]), grad(`${id}l`, [[0, '#f4e6b8'], [1, '#bcd98f']]),
    r(0, 0, 360, 220, `url(#${id}w)`), [[20, 30], [300, 196], [40, 70], [320, 160], [120, 26]].map(([x, y]) => p(`M${x} ${y}q7-4 14 0t14 0`, 'none', { stroke: '#fff', 'stroke-width': 1.600, opacity: 0.6 })),
    p('M10 192Q0 150 48 134Q70 96 128 98Q160 56 214 64Q250 28 312 30Q356 40 346 84Q350 122 300 138Q276 178 214 176Q170 208 104 200Q50 214 10 192Z', '#fff', { opacity: 0.45, transform: 'translate(0 5)' }), p('M10 192Q0 150 48 134Q70 96 128 98Q160 56 214 64Q250 28 312 30Q356 40 346 84Q350 122 300 138Q276 178 214 176Q170 208 104 200Q50 214 10 192Z', `url(#${id}l)`), p('M124 200Q140 170 180 166Q220 160 246 176Q200 180 170 194Q150 204 124 200Z', '#8fc27a', { opacity: 0.7 }),
    [[176, 92], [196, 86], [214, 94]].map(([x, y], i) => f >= 0.12 + i * 0.07 && s('g', {}, p(`M${x - 16} ${y + 14}L${x} ${y - 14}L${x + 16} ${y + 14}Z`, '#93a0b5'), p(`M${x} ${y - 14}L${x + 16} ${y + 14}H${x + 3}Z`, '#74819a'), p(`M${x} ${y - 14}L${x - 5} ${y - 5}L${x} ${y - 7}L${x + 5} ${y - 5}Z`, '#fff'))), [[64, 184, 0.05], [96, 142, 0.16], [112, 190, 0.3], [240, 146, 0.5], [262, 60, 0.6], [286, 116, 0.8]].map(([x, y, t]) => f >= t && pine(x, y, 0.62, '#4f9c55', '#3f8248')),
    trail(pts, f, '#e2563f', '#a8794e', 3.600), stops.map(([x, y], i) => s('g', {}, c(x, y, 5.500, f >= FRAC[i + 1] ? '#e2563f' : '#fff', { stroke: f >= FRAC[i + 1] ? '#fff' : '#a8794e', 'stroke-width': 2 }))),
    f >= 0.4 && s('g', {}, house(stops[1][0] - 20, stops[1][1] - 6, '#fff3e0', '#c8593f', 0.7), house(stops[1][0] - 2, stops[1][1] - 13, '#ffe0b2', '#7f9cc0', 0.6)), f >= 0.72 && s('g', { class: 'float' }, p('M272 160H304Q299 169 288 169Q277 169 272 160Z', '#e2563f'), r(287, 138, 2, 22, '#6b442b'), p('M290 140L303 157H290Z', '#fff')),
    f >= 1 && s('g', {}, r(311, 34, 18, 22, '#fff3e0', 1), p('M307 35L320 24L333 35Z', '#c8593f'), r(306, 44, 28, 4, '#e2563f'), r(317, 48, 6, 8, '#7a4a35'), birds(250, 40)),
    place && s('g', {}, r(14, 14, Math.min(200, 26 + place.length * 8.200), 26, '#fff', 13, { opacity: 0.92 }), s('text', { x: 27, y: 32, 'font-size': 14, 'font-weight': 600, fill: '#2b3a4a' }, document.createTextNode(place.length > 20 ? `${place.slice(0, 19)}…` : place))),
    f > 0 && f < 1 && marker(along(pts, f), '#2f6fd6'),
  ];
}
const ART = { mountain, tree, island, city, route };
/** Landschaft für eine Anzahl aktiver Tage. label ist der Text für VoiceOver. */
export function scene(motif, days, { label, place = '' } = {}) {
  const id = `j${++no}`;
  const f = fraction(days);
  const stage = STAGES.filter((n) => days >= n).length;
  return s('svg', { viewBox: '0 0 360 220', class: 'scene', role: 'img', 'aria-label': label ?? TRIPS[motif].name, preserveAspectRatio: 'xMidYMid slice' }, ART[motif](f, stage, id, place));
}
/** Himmel der Tageskarte: Morgensonne, Tag, Abend und Sterne. */
export function sky(time) {
  const star = [[24, 20], [70, 44], [120, 16], [168, 38], [214, 14], [262, 46], [296, 10], [340, 62], [300, 84], [40, 88], [190, 76]];
  return s('svg', { class: 'sky', viewBox: '0 0 360 200', preserveAspectRatio: 'xMaxYMin slice', 'aria-hidden': 'true' },
    time === 'morning' ? [c(342, 18, 74, '#ffd27a', { opacity: 0.1 }), c(342, 18, 42, '#ffd98f', { opacity: 0.12 }), c(342, 18, 10, '#ffe7b0', { opacity: 0.85 })]
      : time === 'day' ? [c(342, 18, 42, '#fff', { opacity: 0.08 }), c(342, 18, 10, '#fff', { opacity: 0.6 }), cloud(262, 58, 1.2, 0.16), cloud(330, 92, 0.9, 0.12)]
        : [star.slice(0, time === 'night' ? 11 : 7).map(([x, y], i) => c(x, y, i % 3 ? 1.2 : 1.9, '#fff', { opacity: 0.75, class: i % 2 ? 'twinkle' : null })), p('M341 11A9.5 9.5 0 1 0 349 24.500A8 8 0 0 1 341 11Z', '#fff4d6', { opacity: 0.9 })],
    p('M0 176Q80 146 170 172T360 156V200H0Z', '#000', { opacity: 0.1 }), p('M0 190Q120 164 230 188T360 180V200H0Z', '#000', { opacity: 0.12 }));
}
