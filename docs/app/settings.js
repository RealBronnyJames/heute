// Einstellungen, Backup und Einrichtung des Widgets.
import * as L from './logic.js';
import * as Sync from './sync.js';
import { REPO, makeCode } from './share.js';
import { S, commit, save } from './store.js';
import { el, short, toast, sheet, field, segment, toggle, deleteButton, errorLine } from './ui.js';

const st = () => S.state;
const apply = { theme: () => {} };
export const setTheme = (f) => { apply.theme = f; };

export function settingsSheet() {
  const err = errorLine(), confirmBox = el('div');
  const name = field('Dein Name für die Begrüssung', st().settings.name, 'leer lassen, wenn du keinen möchtest', { max: 40 });
  name.input.addEventListener('input', () => { st().settings.name = name.input.value.trim(); save(); });
  const file = el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Backup-Datei', onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    err.textContent = '';
    confirmBox.replaceChildren();
    try {
      if (f.size > 20e6) throw new Error('zu gross');
      const next = L.parseState(JSON.parse(await f.text()));
      const last = [...Object.keys(next.log), ...next.todos.map((t) => t.done).filter(Boolean)].sort().at(-1);
      const count = (x) => `${x.goals.length} ${x.goals.length === 1 ? 'Ziel' : 'Ziele'}, ${L.active(x).length} Routinen, ${x.todos.length} To-dos, ${Object.keys(x.log).length} Tage mit Routinen, ${Object.keys(x.notes).length} Notizen`;
      confirmBox.replaceChildren(el('section', { cls: 'card quiet' }, el('small', {}, 'Im Backup'), el('p', {}, count(next)), last && el('small', {}, `Letzter Eintrag am ${short(last)}`), el('hr'), el('small', {}, 'Jetzt in der App, wird ersetzt'), el('p', {}, count(st()))),
        el('button', { cls: 'btn soft', onclick: exportData }, 'Zuerst aktuellen Stand sichern'),
        el('button', { cls: 'btn', onclick: () => {
          const before = st();
          S.state = next;
          if (next.day.date !== S.today) next.day = { ...L.emptyState().day, date: S.today };
          apply.theme();
          commit();
          s.close();
          toast('Backup geladen', () => { S.state = before; apply.theme(); commit(); });
        } }, 'Daten ersetzen'));
      confirmBox.scrollIntoView({ block: 'center' });
    } catch { err.textContent = 'Diese Datei ist kein gültiges Backup. Deine Daten sind unverändert.'; }
  } });
  const flip = (key, text, sub) => toggle(text, sub, st().settings[key], (v) => { st().settings[key] = v; commit(); });
  const s = sheet('Einstellungen', [
    el('section', { cls: 'card' }, name.node),
    el('h2', {}, 'Darstellung'), segment('Darstellung', [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']], st().settings.theme, (v) => { st().settings.theme = v; apply.theme(); commit(); }),
    el('h2', {}, 'Was die App zeigt'),
    el('section', { cls: 'card' }, flip('energy', 'Tagesform', 'Fragt einmal am Tag nach deiner Energie'), flip('journeys', 'Reisen', 'Bilderwelten, die mit deinen Zielen wachsen'), flip('awards', 'Auszeichnungen', 'Kleine Überraschungen bei Meilensteinen'), flip('challenges', 'Wochenchallenge', 'Ein freiwilliger Vorschlag am Wochenanfang'), flip('reviews', 'Wochenrückblick', 'Am Sonntag oder beim nächsten Öffnen'), flip('memories', 'Schöne Momente', 'Zeigt gelegentlich eine Notiz, die du mit einem Stern markiert hast')),
    el('h2', {}, 'Widget'), el('section', { cls: 'card' }, el('button', { cls: 'rt link', onclick: () => { s.close(); widgetSheet(); } }, Sync.config() ? 'Widget verwalten' : 'Widget einrichten')),
    Sync.config() && Sync.status.text && el('p', { cls: Sync.status.error ? 'err' : 'small' }, Sync.status.text),
    el('h2', {}, 'Backup'), el('section', { cls: 'card' }, el('button', { cls: 'rt link', onclick: exportData }, 'Backup sichern'), el('button', { cls: 'rt link', onclick: () => file.click() }, 'Backup laden')), file, err, confirmBox,
    el('p', { cls: 'small' }, 'Deine Daten liegen auf diesem Gerät. Wenn du die App oder die Browserdaten löschst, sind sie ohne Backup weg.'),
  ], { onClose: commit });
}
async function exportData() {
  const f = new File([JSON.stringify(st(), null, 1)], `day-one-backup-${S.today}.json`, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { return await navigator.share({ files: [f] }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = el('a', { href: URL.createObjectURL(f), download: f.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const link = (text, href) => el('a', { cls: 'rt link', href, target: '_blank', rel: 'noopener' }, text);
async function widgetSheet() {
  if (!Sync.config()) return connectSheet();
  // Vorher laden: iOS erlaubt das Kopieren nur direkt beim Antippen.
  let script = '';
  const copy = async (text, done) => {
    try { if (!text) throw new Error(); await navigator.clipboard.writeText(text); toast(done); }
    catch { toast('Kopieren hat nicht geklappt. Bitte nochmals versuchen.'); }
  };
  const s = sheet('Widget', [
    el('p', { cls: Sync.status.error ? 'err' : 'small' }, Sync.status.text || 'Verbunden'),
    el('h2', {}, '1. Skript in Scriptable einfügen'),
    el('section', { cls: 'card' }, link('Scriptable laden', 'https://apps.apple.com/app/scriptable/id1405459188'),
      el('button', { cls: 'rt link', onclick: () => copy(script, 'Skript kopiert') }, 'Skript kopieren')),
    el('p', { cls: 'small' }, 'In Scriptable auf + tippen, einfügen und das Skript „Heute“ nennen.'),
    el('h2', {}, '2. Verbinden'),
    el('section', { cls: 'card' }, el('button', { cls: 'rt link', onclick: () => copy(makeCode(Sync.config()), 'Kopplungscode kopiert') }, 'Kopplungscode kopieren')),
    el('p', { cls: 'small' }, 'Danach das Skript in Scriptable einmal starten und auf Einfügen tippen. Den Code niemandem weitergeben.'),
    el('h2', {}, '3. Widget hinzufügen'),
    el('p', { cls: 'small' }, 'Füge auf dem Home- oder Sperrbildschirm ein Scriptable-Widget hinzu. Halte es gedrückt, tippe auf „Widget bearbeiten“ und wähle bei Script „Heute“.'),
    el('h2', {}, '4. Skyline als Hintergrundbild'),
    el('section', { cls: 'card' }, link('Bild öffnen', 'app/bild/sperrbildschirm.jpg')),
    el('p', { cls: 'small' }, 'Halte das Bild gedrückt, sichere es in Fotos und wähle es dort als Hintergrundbild. Ein eigenes Foto für das Widget wählst du in Scriptable: Skript „Heute“ starten, dann „Eigenes Hintergrundbild“.'),
    deleteButton('Verbindung trennen', () => { Sync.disconnect(); s.close(); toast('Verbindung getrennt'); }),
  ]);
  script = await fetch('app/widget.js').then((r) => (r.ok ? r.text() : '')).catch(() => '');
}
function connectSheet() {
  const owner = /^([a-z0-9-]+)\.github\.io$/.exec(location.hostname)?.[1];
  const repo = field('Repository', owner ? `${owner}/heute-daten` : '', 'benutzername/heute-daten');
  const token = field('Zugangsschlüssel', '', 'github_pat_…', { max: 300, type: 'password' });
  for (const f of [repo, token]) { f.input.setAttribute('autocapitalize', 'off'); f.input.setAttribute('spellcheck', 'false'); }
  const err = errorLine();
  let busy = false;
  const button = el('button', { cls: 'btn', onclick: async () => {
    if (busy) return;
    const r = repo.input.value.trim(), t = token.input.value.trim();
    err.textContent = !REPO.test(r) ? 'Das Repository hat die Form benutzername/heute-daten.' : !/^\w{10,300}$/.test(t) ? 'Füge den Zugangsschlüssel von GitHub ein.' : '';
    if (err.textContent) return;
    busy = true;
    button.textContent = 'Verbinde …';
    try { await Sync.connect(r, t); s.close(); widgetSheet(); }
    catch (e) { err.textContent = e instanceof TypeError ? 'Keine Verbindung zu GitHub.' : e.message; }
    busy = false;
    button.textContent = 'Verbinden';
  } }, 'Verbinden');
  const s = sheet('Widget einrichten', [
    el('p', { cls: 'small' }, 'Damit das Widget deine To-dos sieht, legt die App sie verschlüsselt in einem privaten Bereich deines GitHub-Kontos ab.'),
    el('h2', {}, '1. Privaten Speicher anlegen'),
    el('section', { cls: 'card' }, link('Auf GitHub anlegen', 'https://github.com/new?name=heute-daten&visibility=private')),
    el('p', { cls: 'small' }, 'Name: heute-daten. Wähle Private und schalte „Add README“ ein.'),
    el('h2', {}, '2. Zugangsschlüssel erstellen'),
    el('section', { cls: 'card' }, link('Auf GitHub erstellen', 'https://github.com/settings/personal-access-tokens/new?name=Heute-Widget&expires_in=366&contents=write')),
    el('p', { cls: 'small' }, 'Wähle „Only select repositories“ und nur heute-daten. Unter Permissions muss „Contents“ auf „Read and write“ stehen.'),
    el('h2', {}, '3. Hier einfügen'),
    el('section', { cls: 'card' }, repo.node, token.node), err, button,
  ]);
}
