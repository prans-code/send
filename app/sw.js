// Offline copy of Send, so it opens on a slow or missing connection.
// App files: try the network for up to 3 s (so updates arrive), otherwise use the saved copy.
// Fonts and the sign-in library: saved copy first. Supabase data and the AI never go through here.
const C = 'send-v22';
const L = 'send-libs-1';   // fonts, sign-in library and body tracker (up to 26 MB): kept when the app updates
const SHELL = ['/', '/style.css', '/app.js', '/home.js', '/plan.js', '/session.js', '/beta.js', '/hand.js', '/drills.js', '/wrap.js', '/tries.js', '/focus.js', '/advice.js', '/knows.js', '/progress.js', '/config.js', '/sync.js', '/account.js', '/setup.js', '/hometrain.js', '/share.js', '/readiness.js', '/fingers.js', '/hangs.js', '/portions.js', '/foodsearch.js', '/data/usda.json', '/coach.js', '/pose.js', '/who.js', '/stab.js', '/health.js', '/manifest.webmanifest',
  '/icon.svg', '/icon-180.png', '/icon-192.png', '/data/fctb.json'];
const LIBS = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|storage\.googleapis\.com\/mediapipe-models)\//;

self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(() => { })); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x !== L).map(x => caches.delete(x)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (LIBS.test(r.url)) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(L).then(c => c.put(r, cp)); } return res; })));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const key = r.mode === 'navigate' && u.pathname === '/index.html' ? '/' : u.pathname;   // other pages (/privacy, /check) must never be kept as the app itself
  e.respondWith((async () => {
    const net = fetch(r).then(res => { if (res.ok && res.type === 'basic' && !res.redirected) { const cp = res.clone(); caches.open(C).then(c => c.put(key, cp)); } return res; });
    const saved = await caches.match(key);
    if (!saved) return net;
    return Promise.race([net.catch(() => saved), new Promise(ok => setTimeout(() => ok(saved), 3000))]);
  })());
});
