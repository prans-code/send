// Offline copy of Send. The app always opens from the copy on this phone, without waiting for the network.
// After it opens, the server is asked what changed (small "not changed" answers when nothing did). A newer Send is
// fetched as one complete set and used from the next opening on, so old and new files are never mixed.
// Fonts, the sign-in library and the body tracker: saved copy first. Supabase data and the AI never go through here.
const SHELL = ['/', '/style.css', '/bug.js', '/app.js', '/home.js', '/wall.js', '/say.js', '/plan.js', '/session.js', '/beta.js', '/hand.js', '/drills.js', '/wrap.js', '/tries.js', '/focus.js', '/advice.js', '/knows.js', '/progress.js', '/config.js', '/sync.js', '/account.js', '/setup.js', '/hometrain.js', '/share.js', '/remind.js', '/readiness.js', '/fingers.js', '/hangs.js', '/portions.js', '/foodsearch.js', '/data/usda.json', '/coach.js', '/pose.js', '/who.js', '/stab.js', '/health.js', '/manifest.webmanifest',
  '/icon.svg', '/icon-180.png', '/icon-192.png', '/data/fctb.json'];
const SELF = '/sw.js';         // compared too: a changed sw.js can have a longer list, so then its own install fetches the set
const META = 'send-meta';      // '/current' and '/next': the names of the set in use and of the one waiting
const PAGES = 'send-pages';    // privacy, terms, check
const L = 'send-libs-1';       // fonts, sign-in library and body tracker (tens of MB): kept when the app updates
const LIBS = /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|storage\.googleapis\.com\/mediapipe-models)\//;

const named = async k => { const r = await (await caches.open(META)).match(k); return r ? r.text() : null; };
const setName = async (k, v) => { const m = await caches.open(META); return v ? m.put(k, new Response(v)) : m.delete(k); };

// one file: null when it is the same as the saved one, otherwise the new answer
async function fresh(path, saved) {
  const tag = saved?.headers.get('etag'), r = await fetch(path, { cache: 'no-store', headers: tag ? { 'if-none-match': tag } : {} });
  if (saved && (r.status === 304 || (r.ok && tag && r.headers.get('etag') === tag))) return null;
  if (!r.ok || r.redirected) throw new Error(path + ' ' + r.status);
  if (saved && !tag && await r.clone().text() === await saved.clone().text()) return null;
  return r;
}
// Fetches whatever changed and puts it next to the unchanged files as a new set. True when a newer set is waiting.
async function look(installing) {
  const from = await named('/next') || await named('/current'), old = from && await caches.open(from), have = new Map();
  if (old) for (const p of [...SHELL, SELF]) { const r = await old.match(p); if (r) have.set(p, r); }
  if (!installing && have.has(SELF) && await fresh(SELF, have.get(SELF))) { await self.registration.update(); return false; }
  let changed = false;
  for (let turn = 0; ; turn++) {   // until two looks agree: a release can land halfway through
    if (turn > 3) throw new Error('still changing');
    const got = await Promise.all([...SHELL, SELF].map(async p => [p, await fresh(p, have.get(p))])), n = got.filter(x => x[1]);
    for (const [p, r] of n) have.set(p, r);
    if (!n.length) break; changed = true;
  }
  if (!changed) return false;
  const name = 'send-app-' + Date.now(), c = await caches.open(name);
  for (const [p, r] of have) await c.put(p, r.clone());
  await setName(await named('/current') ? '/next' : '/current', name); using = null; await tidy();
  return !!await named('/next');
}
let busy = null;
const check = installing => busy ||= look(installing).then(async newer => { if (newer) for (const w of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) w.postMessage('newer'); }).finally(() => { busy = null; });
async function tidy() { const keep = [await named('/current'), await named('/next'), META, PAGES, L]; for (const k of await caches.keys()) if (!keep.includes(k)) await caches.delete(k); }

// the set this phone is using; the waiting one takes over when Send is opened
let using = null;
const current = () => using ||= named('/current').then(n => n ? caches.open(n) : null);
async function turnOver() { const n = await named('/next'); if (!n) return; await setName('/current', n); await setName('/next', null); using = null; }

self.addEventListener('install', e => { e.waitUntil(check(true).then(() => self.skipWaiting())); });   // offline halfway: the old one stays and it is tried again
self.addEventListener('activate', e => { e.waitUntil(tidy().then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'look') e.waitUntil(check().catch(() => { })); });

self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (LIBS.test(r.url)) {
    // waitUntil: the phone must not stop this worker before a big file is fully saved
    e.respondWith(caches.match(r, { ignoreVary: true }).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); e.waitUntil(caches.open(L).then(c => c.put(r, cp)).catch(() => { })); } return res; })));
    return;
  }
  if (u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === SELF) return;
  const open = r.mode === 'navigate', key = open && u.pathname === '/index.html' ? '/' : u.pathname;   // other pages (/privacy, /check) must never be kept as the app itself
  const opening = open && key === '/';
  if (opening) e.waitUntil(new Promise(ok => setTimeout(ok, 1500)).then(() => check()).catch(() => { }));   // let the app start first
  e.respondWith((async () => {
    if (opening) await turnOver().catch(() => { });
    const mine = await (await current())?.match(key);   // asked of the set, not of SHELL: just after an update the set can hold a file this sw.js does not know
    if (mine) return mine; if (SHELL.includes(key)) return fetch(r);
    // privacy, terms, check, results: the newest, or the saved copy after 3 s
    const net = fetch(r).then(res => { if (res.ok && res.type === 'basic' && !res.redirected) { const cp = res.clone(); caches.open(PAGES).then(c => c.put(key, cp)); } return res; });
    const saved = await (await caches.open(PAGES)).match(key);
    if (!saved) return net;
    return Promise.race([net.catch(() => saved), new Promise(ok => setTimeout(() => ok(saved), 3000))]);
  })());
});

/* ---------- the reminder (remind.js) ---------- */
// The push itself is empty, so nothing about you passes through Apple or Google. The words are here.
self.addEventListener('push', e => { e.waitUntil(self.registration.showNotification('A climbing day', { body: 'Check in to see what your body is ready for.', tag: 'climbing-day', icon: '/icon-192.png' })); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async a => { const w = a.find(c => new URL(c.url).pathname === '/'); if (w) try { return await w.focus(); } catch { } return self.clients.openWindow('/'); }));
});
