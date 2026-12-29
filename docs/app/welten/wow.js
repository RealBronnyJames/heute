// Wow-Effekte: Teilchen auf einer Zeichenfläche über dem Bild. Alles läuft rund zwei Sekunden und endet dann.
const Z = (a, b) => a + Math.random() * (b - a), BUNT = ['#ff6b9a', '#ffd23f', '#5ad1ff', '#7bd66b', '#ffffff', '#b06be0', '#ff9a3c'], w = (l) => l[Math.floor(Math.random() * l.length)];
const stern = (c, r) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * 0.628 - 1.57, q = i % 2 ? r * 0.42 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); };
const herz = (c, r) => { c.beginPath(); c.moveTo(0, r); c.bezierCurveTo(-r * 1.7, -r * 0.2, -r * 0.8, -r * 1.4, 0, -r * 0.45); c.bezierCurveTo(r * 0.8, -r * 1.4, r * 1.7, -r * 0.2, 0, r); c.fill(); };
const kreis = (c, r) => { c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); };
const FORM = { stern, herz, kreis, ring: (c, r) => { c.lineWidth = 1.6; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }, zettel: (c, r) => c.fillRect(-r, -r * 0.6, 2 * r, r * 1.2), note: (c, r) => { c.font = `800 ${r * 4}px sans-serif`; c.fillText('♪', -r, r); } };
const stoss = (n, x, y, v, o) => Array.from({ length: n }, () => { const a = Z(0, 6.28), q = Z(0.25, 1) * v; return { x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, g: 130, r: Z(2.5, 5), t: 0, l: Z(0.9, 1.7), d: 0, dr: Z(-6, 6), form: 'zettel', c: w(BUNT), ...(typeof o === 'function' ? o() : o) }; });
const ART = {
  sterne: () => stoss(46, 180, 110, 230, () => ({ form: 'stern', g: 20, c: w(['#ffe98a', '#ffd23f', '#fff']), r: Z(3, 8) })),
  herzen: () => Array.from({ length: 30 }, () => ({ x: Z(20, 340), y: Z(200, 260), vx: Z(-14, 14), vy: Z(-190, -100), g: 0, r: Z(4, 9), t: 0, l: Z(1.2, 2), d: Z(0, 0.4), dr: Z(-0.6, 0.6), form: 'herz', c: w(['#ff4d79', '#ff8fb0', '#ffc3d6']) })),
  konfetti: () => [...stoss(60, 0, 215, 1, () => ({ vx: Z(40, 230), vy: Z(-330, -140), g: 260, l: Z(1.4, 2.2) })), ...stoss(60, 360, 215, 1, () => ({ vx: Z(-230, -40), vy: Z(-330, -140), g: 260, l: Z(1.4, 2.2) }))],
  blasen: () => Array.from({ length: 34 }, () => ({ x: Z(10, 350), y: Z(210, 270), vx: Z(-12, 12), vy: Z(-190, -80), g: -10, r: Z(3, 11), t: 0, l: Z(1.2, 2.1), d: Z(0, 0.5), dr: 0, form: 'ring', c: '#ffffff' })),
  glut: () => Array.from({ length: 70 }, () => ({ x: Z(60, 300), y: Z(150, 225), vx: Z(-45, 45), vy: Z(-230, -60), g: -20, r: Z(1.2, 3.6), t: 0, l: Z(0.9, 2), d: Z(0, 0.5), dr: 0, form: 'kreis', c: w(['#ffd23f', '#ff9a3c', '#ff5a2f', '#fff3a0']) })),
  noten: () => Array.from({ length: 20 }, () => ({ x: Z(20, 320), y: Z(170, 230), vx: Z(-30, 30), vy: Z(-150, -70), g: 0, r: Z(4, 8), t: 0, l: Z(1.2, 2), d: Z(0, 0.6), dr: Z(-0.8, 0.8), form: 'note', c: w(['#4c2f7a', '#e2483d', '#fff', '#ffd23f']) })),
  schnee: () => Array.from({ length: 110 }, () => ({ x: Z(-60, 360), y: Z(-90, 60), vx: Z(20, 90), vy: Z(90, 210), g: 0, r: Z(1.4, 4.4), t: 0, l: Z(1.4, 2.2), d: Z(0, 0.4), dr: 0, form: 'kreis', c: '#fff' })),
  wackeln: () => stoss(34, 180, 190, 200, () => ({ form: 'kreis', c: w(['#d9c7a3', '#c4b08a', '#fff']), g: -20, r: Z(3, 11), l: Z(0.5, 1) })),
  blitz: () => stoss(26, 180, 100, 300, () => ({ form: 'stern', c: w(['#fff', '#ffe23f', '#bdf0ff']), g: 0, l: Z(0.4, 0.9) })),
  feuerwerk: () => [[90, 60, 0], [270, 50, 0.35], [180, 90, 0.7], [60, 110, 1], [300, 100, 1.2], [180, 40, 1.5]].flatMap(([x, y, d]) => { const c = w(BUNT); return stoss(38, x, y, 150, () => ({ d, form: Math.random() < 0.3 ? 'stern' : 'kreis', c, r: Z(1.6, 3.6), g: 60, l: Z(0.8, 1.4) })); }),
};
const sanft = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let lauf = 0;
/** Wechselt das Bild im Rahmen. Bei wachsenden Welten springen nur die neuen Teile herein. */
export function zeige(rahmen, svg, art, waechst) {
  const c = rahmen.querySelector('canvas'), b = rahmen.querySelector('.bild'), x = c.getContext('2d'), id = ++lauf;
  c.width = 1080; c.height = 660; x.clearRect(0, 0, 1080, 660);
  if (!art || sanft()) { b.innerHTML = svg; return; }
  const neu = () => {
    if (id !== lauf) return;
    b.innerHTML = svg;
    const licht = rahmen.querySelector('.licht'); licht.animate([{ opacity: waechst ? 0.55 : 1 }, { opacity: 0 }], { duration: art === 'blitz' ? 750 : 420, easing: 'ease-out' });
    if (waechst) b.querySelectorAll('.neu').forEach((g, i) => { g.style.transformBox = 'fill-box'; g.style.transformOrigin = '50% 100%'; g.animate([{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.18,1.25)', opacity: 1, offset: 0.55 }, { transform: 'scale(.95,.9)', offset: 0.75 }, { transform: 'scale(1)' }], { duration: 850, delay: Math.min(i * 60, 500), easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }); });
    else b.animate([{ transform: 'scale(1.35) rotate(-3deg)' }, { transform: 'scale(.97) rotate(.6deg)', offset: 0.6 }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' });
    if (art === 'wackeln') b.animate([0, -7, 7, -6, 5, -3, 2, 0].map((d) => ({ translate: `${d}px ${-Math.abs(d) / 2}px` })), { duration: 700, delay: waechst ? 100 : 350 });
    const teile = ART[art](); let vor = performance.now();
    const tick = (jetzt) => { if (id !== lauf) return; const dt = Math.min(0.05, (jetzt - vor) / 1000); vor = jetzt; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1080, 660); let da = 0;
      for (const p of teile) { p.t += dt; const t = p.t - p.d; if (t < 0) { da++; continue; } if (t > p.l) continue; da++; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; x.setTransform(3, 0, 0, 3, p.x * 3, p.y * 3); x.rotate(p.dr * t); x.globalAlpha = Math.min(1, (1 - t / p.l) * 2.2); x.fillStyle = x.strokeStyle = p.c; FORM[p.form](x, p.r); }
      x.globalAlpha = 1; if (da) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  // Spannung: das alte Bild zittert kurz, dann kommt das neue.
  if (b.firstChild) b.animate([0, 2, -2, 3, -3, 4, -4, 0].map((d) => ({ transform: `rotate(${d / 3}deg) scale(${1 + Math.abs(d) / 160})` })), { duration: 380 }).finished.then(neu, () => {}); else neu();
}
