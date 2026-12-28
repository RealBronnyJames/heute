// Abgleich der App mit dem privaten Speicher. Läuft nur, wenn das Widget eingerichtet ist.
import { widgetView, applyOps } from './logic.js';
import { remote, b64enc } from './share.js';

const KEY = 'heute.sync';
const nonce = () => crypto.getRandomValues(new Uint8Array(12));
const http = async (method, url, headers, body) => {
  const r = await fetch(url, { method, headers, body, cache: 'no-store', keepalive: !!body && body.length < 60000 });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* nächster Abgleich versucht es erneut */ } };

let cfg = read();
let app = null;
let running = null;
let again = false;
let timer = null;
export const status = { text: '', error: false };

const explain = (e) => (e.status === 401 ? 'Der GitHub-Zugang ist abgelaufen oder ungültig.'
  : e.status === 403 ? 'Der GitHub-Zugang darf hier nicht schreiben, oder GitHub bremst gerade.'
    : e.status === 404 ? 'Der Speicher wurde nicht gefunden.'
      : e.status ? `GitHub meldet Fehler ${e.status}.` : e instanceof TypeError ? 'Keine Verbindung. Der Abgleich folgt später.' : e.message);

export const config = () => cfg;
/** app: { state(), today(), changed() } */
export function start(a) {
  app = a;
  document.addEventListener('visibilitychange', () => (document.hidden ? timer && sync(false) : sync()));
  addEventListener('online', () => sync());
  sync();
}
export function schedule() {
  if (!cfg) return;
  clearTimeout(timer);
  timer = setTimeout(() => sync(false), 1500);
}
export function sync(pull = true) {
  clearTimeout(timer);
  timer = null;
  if (!cfg) return Promise.resolve();
  if (running) { again = true; return running; }
  running = run(pull).finally(() => {
    running = null;
    if (again) { again = false; schedule(); }
  });
  return running;
}
async function run(pull) {
  const mine = cfg;
  try {
    const store = remote(cfg, http, nonce);
    if (pull) {
      const inbox = await store.read('haken');
      if (cfg !== mine) return;
      const fresh = (inbox?.data.ops ?? []).filter((o) => !cfg.applied.includes(o.op));
      if (fresh.length) {
        applyOps(app.state(), fresh);
        cfg.applied = [...cfg.applied, ...fresh.map((o) => o.op)].slice(-300);
        app.changed();
        save();
      }
    }
    const view = { ...widgetView(app.state(), app.today()), applied: cfg.applied.slice(-100) };
    const text = JSON.stringify(view);
    if (text !== cfg.sent) {
      const sha = await store.write('app', view, cfg.sha);
      if (cfg !== mine) return;
      Object.assign(cfg, { sha, sent: text });
      save();
    }
    Object.assign(status, { error: false, text: `Abgeglichen um ${new Date().toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}` });
  } catch (e) {
    Object.assign(status, { error: true, text: explain(e) });
  }
}
export async function connect(repo, token) {
  const r = await http('GET', `https://api.github.com/repos/${repo}`, { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' });
  if (r.status !== 200) throw new Error(explain({ status: r.status }));
  if (r.json?.private !== true) throw new Error('Dieses Repository ist öffentlich. Bitte nimm ein privates.');
  cfg = { repo, token, key: b64enc(crypto.getRandomValues(new Uint8Array(32))), applied: [], sha: null, sent: '' };
  // Haken einer früheren Kopplung sind mit dem neuen Schlüssel nicht mehr lesbar.
  await remote(cfg, http, nonce).write('haken', { ops: [] }).catch((e) => { cfg = null; throw new Error(explain(e)); });
  await sync(false);
  if (status.error) { cfg = null; throw new Error(status.text); }
  save();
}
export function disconnect() {
  cfg = null;
  localStorage.removeItem(KEY);
}
