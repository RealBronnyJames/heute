// Gemeinsamer Zustand. Gespeichert wird nur auf diesem Gerät.
import * as L from './logic.js';

const KEY = 'heute.v2', OLD = 'heute.v1', SAFE = 'heute.sicher';
export const S = { state: L.emptyState(), today: L.isoDay(new Date()), tab: 'today', notice: '', migrated: false };
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('');
export const nowTime = () => L.clock(new Date());
export const isKey = (k) => k === KEY;
let onCommit = () => {};
export const setCommit = (f) => { onCommit = f; };

const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const parse = (raw) => { try { return raw ? L.parseState(JSON.parse(raw)) : null; } catch { return null; } };

export function load() {
  const raw = get(KEY);
  let s = parse(raw);
  if (raw && !s) {
    // Unlesbares nie verlieren: beiseitelegen und den letzten guten Stand nehmen.
    put(`${KEY}.defekt`, raw);
    s = parse(get(SAFE));
    S.notice = s ? 'Die Daten waren nicht lesbar. Der letzte gute Stand wurde geladen.' : 'Die Daten waren nicht lesbar. Eine Kopie wurde aufbewahrt.';
  }
  if (!s) {
    // Umzug von der ersten Fassung. Deren Daten bleiben unverändert liegen.
    const old = get(OLD);
    s = parse(old);
    if (s) S.migrated = true;
    else if (old) { put(`${OLD}.defekt`, old); S.notice = 'Die Daten der alten Fassung waren nicht lesbar. Eine Kopie wurde aufbewahrt.'; }
  }
  S.state = s ?? L.emptyState();
  if (s) put(SAFE, JSON.stringify(s));
  freshDay();
  return S.state;
}
export function freshDay() {
  if (S.state.day.date !== S.today) S.state.day = { ...L.emptyState().day, date: S.today };
}
export const save = () => put(KEY, JSON.stringify(S.state)) || (S.notice = 'Speichern nicht möglich. Bitte prüfe den Speicherplatz.', false);
export function commit() { save(); onCommit(); }

/** Abschluss einer Routine. Die Uhrzeit wird nur am selben Tag festgehalten. */
export const setDone = (x, d, value) => {
  const at = d === S.today && value ? nowTime() : null;
  if (x.kind === 'routine') L.setMark(S.state, d, x.item.id, value, at);
  else { x.item.done = value ? d : null; x.item.at = at; }
};
export const goalById = (id) => S.state.goals.find((g) => g.id === id) ?? null;
export const colorOf = (item) => goalById(item.goalId)?.color ?? 'blue';
