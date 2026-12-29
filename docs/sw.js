// Jede Fassung liegt vollständig in einem eigenen Speicher. So mischen sich alte und neue Dateien nie.
const VERSION = '37be30db1f'; // wird von "npm run build" gesetzt
const CACHE = `heute-${VERSION}`;
const FILES = ['./', 'app/style.css', 'app/app.js', 'app/store.js', 'app/ui.js', 'app/logic.js', 'app/stats.js', 'app/plan.js', 'app/journey.js', 'app/film.js', 'app/welten/plan.js', 'app/welten/berg.js', 'app/welten/story.js', 'app/welten/wachsen.js', 'app/welten/rakete.js', 'app/welten/ei.js', 'app/welten/stadt.js', 'app/welten/meer.js', 'app/welten/wagen.js', 'app/welten/band.js', 'app/welten/wow.js', 'app/welten/korn.png', 'app/focus.js', 'app/today.js', 'app/goals.js', 'app/calendar.js', 'app/settings.js', 'app/share.js', 'app/sync.js', 'app/widget.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('heute-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? self.registration.scope : e.request.url;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit ?? fetch(e.request)));
});
