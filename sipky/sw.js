// Offline režim: při instalaci uloží celou aplikaci, pak nejdřív zkusí síť a bez ní jede z telefonu.
const V = 'sipkomat-9';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'fonts/saira-latin.woff2', 'fonts/saira-latin-ext.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'audio/caller-cs.json', 'audio/caller-cs.bin',
  ...['app', 'board', 'boardnet', 'bot', 'calibrate', 'camera', 'checkout', 'detect', 'engine', 'flight', 'games', 'homography', 'learn', 'online', 'relay', 'room', 'send', 'shots', 'store', 'tipnet', 'tracker', 'ui', 'voice', 'worker'].map((f) => `js/${f}.js`), 'js/tipnet.json', 'js/boardnet.json'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== V).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const heavy = /\.(bin|woff2|png)$/.test(u.pathname); // velké soubory se nemění, berou se rovnou z telefonu
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const net = () => fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then((k) => k.put(e.request, c))); } return r; });
  e.respondWith(heavy ? cached().then((r) => r || net()) : net().catch(() => cached().then((r) => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
