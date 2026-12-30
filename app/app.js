// Send — bouldering training app. Plain ES module, no build step.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { initSync, pushSoon, syncState, google, signIn, signOut, allSent, deleteAccount, token, aiOn, signedIn, shareInfo, setShare, sendWeek, nudgeApi } from './sync.js';
import * as RM from './remind.js';
import { SHARE_V, lastWeek, weekSummary, askShareHtml, sharingHtml } from './share.js';
import { CONSENT_V, consentHtml, joinHtml } from './account.js';
import { STAGE, WHERE, GEAR, TIMES, gearText, gentleOf, noMaxWhy, GENTLE_RESEARCH, levelHtml, steps as beginSteps, beginHtml } from './setup.js';
import { buildHome, howTo } from './hometrain.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => ymd(new Date());
const dayAdd = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
const fmtD = s => new Date(s + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const round = (n, d = 0) => { const f = 10 ** d; return Math.round((+n || 0) * f) / f; };
// undo: when given, the message carries an Undo button and stays a little longer. label: another button instead, such as a new version
function toast(msg, undo, label) {
  const t = $('toast'); t.textContent = msg; t.classList.add('on'); t.classList.toggle('act', !!undo); clearTimeout(toast.h);
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label || 'Undo'; b.onclick = () => { undo(); if (!label) toast('Undone'); }; t.append(b); }
  toast.h = setTimeout(() => t.classList.remove('on', 'act'), undo ? 6000 : 2200);
}

const GR = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10', 'V11', 'V12', 'V13', 'V14', 'V15', 'V16', 'V17'];
const EFFORT = ['', 'very easy', 'easy', 'easy', 'moderate', 'moderate', 'hard', 'hard', 'very hard', 'very hard', 'maximal'];
const nearRate = r => +r <= 3 ? 2 : +r <= 5 ? 4 : +r <= 7 ? 6 : 8;
const RATE = [[2, 'easy'], [4, 'moderate'], [6, 'hard'], [8, 'very hard']];

/* ================= data store ================= */
// Every record: {id, kind, day, upd, deleted?, ...fields}. Kept in localStorage, synced to Supabase when signed in.
const LS = 'send.v2';
export const db = { items: [], me: {}, owner: null };   // owner: the account this log belongs to, null before the first sign-in
// Two copies on the phone: IndexedDB (large) and localStorage (small, about 5 MB). On start both are merged,
// newest version of each entry wins, so losing either copy loses nothing.
let idbP = null, merged = Promise.resolve();   // merged: done reading the second copy
const idb = () => idbP ||= new Promise((ok, no) => { const r = indexedDB.open('send', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idbDo = (mode, f) => idb().then(d => new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }));
export const store = { ls: true, idb: true, persisted: null };
const readJSON = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
// Start instantly from localStorage; IndexedDB is merged in afterwards (on some iPhones it can be slow or never answer).
function loadLocal() {
  const a = readJSON(localStorage.getItem(LS));
  db.items = a?.items || []; db.me = a?.me || {}; db.pulledAt = a?.pulledAt || 0; db.fullPullAt = a?.fullPullAt || 0; db.owner = a?.owner || null;
}
// Clearing this phone: what must go is noted first (send.wipe), so a clear that fails is finished at the next start
// and the old log is never merged back in.
async function finishWipe() {
  const w = readJSON(localStorage.getItem('send.wipe')); if (!w) return;
  await withTimeout(idbDo('readwrite', o => { w.forEach(k => o.delete(k)); return o.put(JSON.stringify(db), LS); }), 8000);
  localStorage.removeItem('send.wipe');
}
async function mergeIdb() {
  try { await finishWipe(); } catch { store.idb = false; return; }
  let b; try { b = readJSON(await withTimeout(idbDo('readonly', o => o.get(LS)), 4000)); } catch { store.idb = false; return; }
  if (b?.owner && db.owner && b.owner !== db.owner) { saveLocal(); return; }   // an older copy that belongs to someone else
  if (b?.owner && !db.owner) db.owner = b.owner;
  let changed = false; const by = new Map(db.items.map(x => [x.id, x]));
  for (const x of b?.items || []) { const o = by.get(x.id); if (!o || x.upd > o.upd) { by.set(x.id, x); changed = true; } }
  if (changed) { db.items = [...by.values()]; db.me = { ...(b?.me || {}), ...db.me }; db.pulledAt = Math.min(db.pulledAt || 0, b?.pulledAt || 0); db.fullPullAt = 0; render(); }
  if (changed || db.items.length) saveLocal();
}
export function saveLocal() {
  const s = JSON.stringify(db);
  try { localStorage.setItem(LS, s); store.ls = true; } catch { store.ls = false; }
  withTimeout(idbDo('readwrite', o => o.put(s, LS)), 8000).then(() => { store.idb = true; }, () => { store.idb = false; if (!store.ls) toast('Could not save on this phone: download a backup in Settings'); });
}
const live = k => db.items.filter(x => x.kind === k && !x.deleted);
function put(rec) {
  rec.id ||= (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  rec.upd = Date.now(); rec.dirty = true;
  const i = db.items.findIndex(x => x.id === rec.id); if (i >= 0) db.items[i] = rec; else db.items.push(rec);
  saveLocal(); pushSoon(); render();
}
function remove(id) { const r = db.items.find(x => x.id === id); if (!r) return; r.deleted = true; r.upd = Date.now(); r.dirty = true; saveLocal(); pushSoon(); render(); }
// Runs a change and offers to take it back. Only the entries that the change touched are restored.
function undoable(msg, change, after) { const back = tracked(change); toast(msg, () => { back(); after?.(); }); }
// makes a change and returns the way back. A check-in is only taken back when the change was about it (checks).
function tracked(change, checks = false) {
  const before = new Map(db.items.map(x => [x.id, JSON.stringify(x)])); change();
  const touched = db.items.filter(x => before.get(x.id) !== JSON.stringify(x) && (checks || x.kind !== 'check') && x.id !== 'me').map(x => x.id);
  return () => {
    for (const id of touched) {
      const i = db.items.findIndex(x => x.id === id), old = before.get(id); if (i < 0) continue;
      db.items[i] = { ...(old ? JSON.parse(old) : { ...db.items[i], deleted: true }), upd: Date.now(), dirty: true };
    }
    saveLocal(); pushSoon(); render();
  };
}
// what Send has adjusted to you (advice.js), and what you said is not you
let TUNE = { ...TUNE0, facts: [] };
const isOff = k => (db.me.notme || []).includes(k);
const mySuits = () => { const s = suits(live('climb'), dayAdd(today(), -84)); return s.weak && isOff('weak:' + s.weak) ? { ...s, weak: null } : s; };
const dullDrills = () => isOff('drills') ? [] : Object.keys(db.me.dskip || {}).filter(id => db.me.dskip[id] >= 3);
// a gentle start (new, or back from a break) and why there are no max hangs for now; null when neither applies
const gentle = () => isOff('gentle') ? null : gentleOf(db.me, today(), dayAdd);
const noMax = () => noMaxWhy(gentle(), db.me, fmtD);
const trainsHome = () => !!db.me.where?.includes('home'), onlyHome = () => trainsHome() && !db.me.where.includes('gym');
function setMe(patch) { Object.assign(db.me, patch); put({ id: 'me', kind: 'me', day: null, ...db.me }); }
export function afterSync() { const m = db.items.find(x => x.id === 'me'); if (m) { const { id, kind, day, upd, dirty, deleted, ...rest } = m; db.me = rest; } render(); }

/* ================= small UI builders ================= */
// few: { keep: () => values shown at first (null = all), label } keeps a rarely used row down to one quiet button
function chips(el, opts, get, set, few) {
  // opts can be a function, for choices that change with the date
  const draw = () => { const keep = few && !el.dataset.open ? few.keep() : null; el.classList.toggle('shut', !!keep && !keep.length); el.innerHTML = (typeof opts === 'function' ? opts() : opts).filter(([v]) => !keep || keep.includes(v)).map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(get()) === String(v)}">${esc(l)}</button>`).join('') + (keep ? `<button type="button" class="morec" data-more>${esc(few.label)}</button>` : ''); };
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('more' in b.dataset) { el.dataset.open = '1'; draw(); el.querySelector('button').focus({ preventScroll: true }); return; } delete el.dataset.open; const v = b.dataset.v; set(v); draw(); if (!document.activeElement || document.activeElement === document.body) el.querySelector(`[data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }); };
  draw(); return draw;
}
// the same row of buttons, for picking any number of them
function ticks(el, opts, get, set) {
  const draw = () => { el.innerHTML = opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${(get() || []).includes(v)}">${esc(l)}</button>`).join(''); };
  el.onclick = e => { const v = e.target.closest('button')?.dataset.v; if (!v) return; const a = get() || []; set(a.includes(v) ? a.filter(x => x !== v) : [...a, v]); draw(); el.querySelector(`[data-v="${v}"]`).focus({ preventScroll: true }); };
  draw(); return draw;
}
function steppers(el, defs) {
  // −/+ for quick changes; tap the number to type an exact value
  el.innerHTML = defs.map(d => `<div class="step"><label for="st-${d.id}">${esc(d.label)}</label><div><button type="button" data-s="${d.id}" data-d="-1" aria-label="Less ${esc(d.label)}">−</button><input id="st-${d.id}" data-st="${d.id}" inputmode="decimal" enterkeyhint="done" autocomplete="off"><button type="button" data-s="${d.id}" data-d="1" aria-label="More ${esc(d.label)}">+</button></div></div>`).join('');
  const fmt = d => (d.fmt || (v => v))(d.get());
  const show = () => defs.forEach(d => { const i = $('st-' + d.id); if (document.activeElement !== i) i.value = fmt(d); });
  const clamp = (d, v) => Math.max(d.min ?? -1e9, Math.min(d.max ?? 1e9, round(v, 2)));
  el.onclick = e => { const b = e.target.closest('button[data-s]'); if (!b) return; const d = defs.find(x => x.id === b.dataset.s); d.set(clamp(d, +d.get() + d.step * +b.dataset.d)); show(); };
  el.addEventListener('focusin', e => { const i = e.target.closest('[data-st]'); if (i) { i.value = defs.find(x => x.id === i.dataset.st).get(); setTimeout(() => i.select(), 0); } });
  el.addEventListener('change', e => { const i = e.target.closest('[data-st]'); if (!i) return; const d = defs.find(x => x.id === i.dataset.st), v = parseFloat(i.value.replace(',', '.').replace(/[^\d.-]/g, '')); if (!isNaN(v)) d.set(clamp(d, v)); i.blur(); show(); });
  el.addEventListener('focusout', () => setTimeout(show, 0));
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-st]')) e.target.blur(); });
  show(); return show;
}
const fewDays = get => ({ keep: () => get() === today() ? [] : null, label: 'Log for another day' });
const whenOpts = () => { const t = today(); return [[t, 'Today'], [dayAdd(t, -1), 'Yesterday'], [dayAdd(t, -2), new Date(dayAdd(t, -2) + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' })], [dayAdd(t, -3), new Date(dayAdd(t, -3) + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' })]]; };
const minOpts = [[30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [150, '2 h 30'], [180, '3 h']];

/* ================= routing ================= */
const VIEWS = ['knows', 'home', 'climb', 'wall', 'project', 'hand', 'share', 'session', 'hang', 'train', 'food', 'move', 'set', 'plan', 'progress'];
const TITLES = { knows: 'You and Send', home: 'Send', climb: 'Climbing', wall: 'At the wall', project: 'Project', hand: 'Sore finger', share: 'Your picture', session: 'One session', hang: 'Fingers', train: 'Training', food: 'Food', move: 'Movement', set: 'Settings', plan: 'Your week', progress: 'You' };
const XI = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-x"/></svg>';
let part = null; // the body part tapped on Home
const current = (el, on) => { if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); };
// the pages you came through and how far down you were: going back from a page that opens from a list lands you where you left the list
const SUB = ['session', 'project', 'hand', 'share', 'plan', 'progress', 'knows']; let trail = [];
history.scrollRestoration = 'manual';
function place(h) {
  const from = trail.at(-1), back = trail.at(-2); if (from?.h === h) return 0; if (from) from.y = window.scrollY;
  if (back?.h === h && SUB.includes(from.h.split('/')[0])) { trail.pop(); return back.y; }
  trail = [...trail.slice(-9), { h, y: 0 }]; return 0;
}
function route() {
  const [hv, hid] = location.hash.slice(1).split('/'), v = VIEWS.includes(hv) ? hv : 'home'; route.id = null; try { route.id = hid ? decodeURIComponent(hid) : null; } catch { }
  const y = place(route.id ? v + '/' + route.id : v);
  VIEWS.forEach(x => $('v-' + x).hidden = x !== v);
  document.querySelectorAll('#tabs a').forEach(a => current(a, a.dataset.v === (['progress', 'plan', 'knows', 'share', 'set'].includes(v) ? 'progress' : v === 'home' ? 'home' : '')));
  $('title').textContent = TITLES[v]; document.title = v === 'home' ? 'Send' : TITLES[v] + ' · Send'; window.scrollTo(0, 0);
  $('h-date').hidden = v !== 'home'; document.body.dataset.view = v; $('gear').hidden = v !== 'progress'; heard = null; tint();
  // lines, scores and the wall draw themselves in when a screen opens (CSS does the work; skipped with reduced motion)
  document.body.classList.remove('enter'); void document.body.offsetWidth; document.body.classList.add('enter');
  clearTimeout(route.t); route.t = setTimeout(() => document.body.classList.remove('enter'), 1600);
  const ha = $('hd-art'); if (v !== 'home') ha.firstElementChild.setAttribute('href', '#art-' + (v === 'wall' || v === 'project' || v === 'session' ? 'climb' : v === 'hand' ? 'hang' : v === 'share' || v === 'knows' ? 'progress' : v));
  if ($('toast').classList.contains('act') && !toast.keep) $('toast').classList.remove('on', 'act'); toast.keep = false;
  if (part) { part = null; drawYou(); } drawHeard();
  if (v === 'climb' || v === 'home') { closeStale(); drawStart(); } if (v === 'set' && setupNew()) { try { localStorage.setItem('send.setup', '1'); } catch { } drawData(); } if (v === 'plan') drawPlan(); if (v === 'progress') drawProgress(); if (v === 'knows') drawKnows(); if (v === 'wall') openWall(); else stopWall(); if (v === 'project') openProject(route.id); else stopPlay(); if (v === 'hand') drawHand(true); if (v === 'share') drawShare(); if (v === 'session') drawSession(); if (v === 'food') loadFoods(); if (v === 'move') trackerNote(); if (v === 'set') drawRemind();
  if (v !== 'move') import('./pose.js').then(m => m.stopAll()).catch(() => { });
  if (y) window.scrollTo(0, y);
}
addEventListener('hashchange', route);
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (!g) return; if (g.dataset.go === 'start') { closeStale(); $('c-start').click(); } else location.hash = g.dataset.go; });
$('gear').onclick = () => location.hash = 'set';
$('tabs').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.hash === (location.hash || '#home')) { e.preventDefault(); window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } });   // the tab you are on takes you to the top
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('#l-food [data-edit], .results [role=button]')) { e.preventDefault(); e.target.click(); } });

/* ================= CLIMB ================= */
// One session per day: tapping a grade saves straight away, so a long session can be logged problem by problem.
// A climbing workout from the watch (Apple Health) and the problems you tapped are joined into one session:
// the manual record keeps its own id and is hidden (deleted: true, joinedTo: watch id), and its sends are copied
// onto the watch record with a note in 'joined', so Split can undo it. Load is then counted once, with the watch's minutes.
// After a Split, 'apart' on the manual record lists that watch id, so the next paste does not join them again (the Join button still can).
const C = { day: today(), type: 'Gym bouldering', min: 90, rpe: 6 };
const isWatch = x => x.src === 'Apple Health';
const startOf = x => x.start || /^health-(\d{4}-\d\d-\d\dT\d\d:\d\d)/.exec(x.id || '')?.[1] || null;
const hm = ms => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const durTxt = m => m >= 60 ? Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : '') : m + ' min';
function sessOf(d) {
  const xs = live('climb').filter(x => x.day === d), w = xs.filter(isWatch).sort((a, b) => String(startOf(b)).localeCompare(String(startOf(a))))[0];
  return w || xs.sort((a, b) => b.upd - a.upd)[0] || null;
}
function joinable(w) {
  const s = startOf(w); if (!s) return [];
  const a = new Date(s).getTime(), b = a + (+w.min || 0) * 6e4;
  return live('climb').filter(m => !isWatch(m) && m.day === w.day && !(m.apart || []).includes(w.id) && m.t0 && m.t0 >= a - 18e5 && m.t0 <= b + 18e5);
}
function joinInto(w, m) {
  if ((w.joined || []).some(j => j.id === m.id)) return;
  const sends = [...(w.sends || []), ...(m.sends || [])], probs = [...(w.probs || []), ...(m.probs || [])];
  put({ ...m, deleted: true, joinedTo: w.id, apart: (m.apart || []).filter(id => id !== w.id) });
  put({ ...w, wType: w.wType || w.type, type: m.type || w.type, sends, probs, hard: sends.length ? Math.max(...sends) : null, rpe: w.rpe ?? m.rpe ?? null, ...(m.after && !w.after ? { after: m.after } : {}), ...(m.drill && !w.drill ? { drill: m.drill } : {}),
    notes: [w.notes, m.notes].filter(Boolean).join(' · '), joined: [...(w.joined || []), { id: m.id, sends: m.sends || [], notes: m.notes || '', probs: (m.probs || []).map(p => p.id) }] });
}
// Undo the joining. Each manual record gets back those of its sends that are still on the session (not ones you took off since).
// deleting: the watch workout is about to go, so whatever was added after joining moves to the manual record too.
function splitJoin(w, deleting = false) {
  let sends = [...(w.sends || [])], notes = w.notes || '', probs = [...(w.probs || [])];
  const back = [];
  for (const j of w.joined || []) {
    const mine = [];
    for (const g of j.sends) { const i = sends.lastIndexOf(g); if (i >= 0) mine.push(...sends.splice(i, 1)); }
    if (j.notes) notes = notes.replace(j.notes, '').replace(/^ · | · $/g, '').replace(' ·  · ', ' · ');
    const m = db.items.find(x => x.id === j.id); if (m) back.push({ ...m, sends: mine, probs: probs.filter(p => (j.probs || []).includes(p.id)), deleted: false, joinedTo: null, apart: deleting ? m.apart || [] : [...(m.apart || []), w.id] });
    probs = probs.filter(p => !(j.probs || []).includes(p.id));
  }
  if (deleting && back.length) {
    const m = back[0]; m.sends.push(...sends); m.notes = [m.notes, notes].filter(Boolean).join(' · '); m.type = w.type; m.rpe = w.rpe ?? m.rpe; m.probs = [...(m.probs || []), ...probs];
    sends = []; notes = ''; probs = [];
  }
  for (const m of back) put({ ...m, hard: m.sends.length ? Math.max(...m.sends) : null });
  put({ ...w, type: w.wType || w.type, sends, probs, hard: sends.length ? Math.max(...sends) : null, notes, joined: [] });
}
// look the watch record up again each time: joining replaces it, and an old copy would drop the sends joined just before
function autoJoin() { for (const { id } of live('climb').filter(isWatch)) for (const m of joinable(db.items.find(x => x.id === id))) joinInto(db.items.find(x => x.id === id), m); }
function editSess(patch, day = C.day) {
  const x = sessOf(day);
  put(x ? { ...x, ...patch } : { kind: 'climb', day, type: C.type, min: C.min, rpe: C.rpe, sends: [], hard: null, notes: '', t0: Date.now(), ...patch });
}
const cWhen = chips($('c-when'), () => { const o = whenOpts(); return o.some(([d]) => d === C.day) ? o : [[C.day, fmtD(C.day)], ...o]; }, () => C.day, v => { C.day = v; drawClimb(); }, fewDays(() => C.day));
const cType = chips($('c-type'), ['Gym bouldering', 'Outdoor bouldering', 'Board', 'Limit bouldering', 'Volume', 'Technique'].map(x => [x, x]), () => sessOf(C.day)?.type || C.type, v => { C.type = v; if (sessOf(C.day)) editSess({ type: v }); });
const cMin = chips($('c-min'), minOpts, () => sessOf(C.day)?.min ?? C.min, v => { C.min = +v; if (sessOf(C.day)) editSess({ min: +v }); });
$('c-grades').innerHTML = GR.map((g, i) => `<button type="button" data-g="${i}">${g}</button>`).join('');
function logSend(g, el, day) { const sends = [...(sessOf(day)?.sends || []), g], first = newBest(g, day); puff(el); undoable(GR[g] + ' sent', () => editSess({ sends, hard: Math.max(...sends) }, day)); if (first) cheer(GR[g]); }
$('c-grades').onclick = e => { const b = e.target.closest('[data-g]'); if (b) logSend(+b.dataset.g, b, C.day); };
$('c-harder').onclick = () => { drawClimb.all = true; drawClimb(); };
$('c-sends').onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; const x = sessOf(C.day); if (!x) return; const sends = [...(x.sends || [])], i = sends.lastIndexOf(+b.dataset.rm); if (i >= 0) sends.splice(i, 1);
  // a send counted in the session guide has its tries with it: keep the two in step
  const g = +b.dataset.rm, probs = [...(x.probs || [])], left = sends.filter(s => s === g).length; if (probs.filter(p => p.s && p.g === g).length > left) probs.splice(probs.findLastIndex(p => p.s && p.g === g), 1);
  undoable(GR[g] + ' taken off', () => editSess({ sends, ...(x.probs ? { probs } : {}), hard: sends.length ? Math.max(...sends) : null })); };
$('c-notes').onchange = () => editSess({ notes: $('c-notes').value.trim() });
$('c-save').onclick = () => { editSess({}); toast('Session saved'); };
$('c-head').onclick = e => { const j = e.target.closest('[data-join]'); if (j) { const w = sessOf(C.day), m = db.items.find(x => x.id === j.dataset.join); if (w && m) { joinInto(w, m); toast('Joined into the watch session'); } } };
function drawClimb() {
  const x = sessOf(C.day), cnt = {}; (x?.sends || []).forEach(g => cnt[g] = (cnt[g] || 0) + 1);
  const dayName = C.day === today() ? 'Today' : C.day === dayAdd(today(), -1) ? 'Yesterday' : fmtD(C.day);
  let h;
  if (!x) h = `<b>${dayName === 'Today' ? 'Or just log your sends' : dayName}</b><small>Tap a grade for each one. It saves as you go.</small>`;
  else if (isWatch(x)) {
    const s = startOf(x);
    h = `<span class="badge">Watch</span><b>${esc(x.type === 'Climbing (watch)' ? 'Climbing' : x.type)} · ${durTxt(+x.min || 0)}</b><small>${[s && s.slice(11, 16), x.hr && x.hr + ' bpm average', x.kcal && x.kcal + ' kcal'].filter(Boolean).join(' · ')}${x.joined?.length ? ' · joined with your taps' : ''}</small>${x.rpe ? '' : `<p class="ask1">How hard was it?</p>${rateChips(x)}`}`;
    const loose = live('climb').filter(m => !isWatch(m) && m.day === C.day);
    h += loose.map(m => `<div class="join"><span>You also logged ${m.sends?.length || 0} send${m.sends?.length === 1 ? '' : 's'}${m.t0 ? ' from ' + hm(m.t0) : ''}. Same session?</span><button type="button" class="small" data-join="${esc(m.id)}">Join</button></div>`).join('');
  } else h = `<b>${esc(x.type)} · ${durTxt(+x.min || 0)}</b><small>Saving as you go${x.t0 ? ' · started ' + hm(x.t0) : ''}. A watch workout pasted later joins this session.</small>`;
  $('c-head').innerHTML = h;
  $('c-sends').innerHTML = Object.keys(cnt).sort((a, b) => b - a).map(g => `<button type="button" data-rm="${g}" aria-label="Remove one ${GR[g]}">${GR[g]}<i>× ${cnt[g]}</i></button>`).join('') + (x?.sends?.length ? `<span class="hint">${x.sends.length} send${x.sends.length > 1 ? 's' : ''}. Tap one to take it off.</span>` : '');
  $('c-rpe-f').hidden = !x || (isWatch(x) && !x.rpe); $('c-more').hidden = !x;
  if (x) $('c-rpe').innerHTML = rateChips(x);
  $('c-min-f').hidden = !x || isWatch(x);
  if (document.activeElement !== $('c-notes')) $('c-notes').value = x?.notes || '';
  $('c-save').hidden = !!x; cType(); cMin();
  // show two rows, or as many as reach two past your best or goal; the rest wait behind one button
  const top = Math.max(db.me.goal ?? 0, ...live('climb').map(c => c.hard ?? 0)) + 2, show = drawClimb.all ? GR.length : Math.min(GR.length, Math.max(12, Math.ceil((top + 1) / 6) * 6));
  [...$('c-grades').children].forEach((b, i) => { b.classList.toggle('goal', db.me.goal === i); b.hidden = i >= show; });
  $('c-harder').hidden = show >= GR.length;
}
const longD = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
function climbLi(x) {
  const n = x.sends?.length, parts = [n ? `${n} ${n === 1 ? 'send' : 'sends'}, best ${GR[x.hard]}` : x.probs?.length ? tally(x.probs).tries + ' tries, no sends' : 'no sends logged', durTxt(+x.min || 0), x.rpe ? 'felt ' + EFFORT[x.rpe] : '', isWatch(x) ? 'watch' : ''].filter(Boolean).join(' · ') + (x.notes ? '<br>' + esc(x.notes) : '');
  const extra = (isWatch(x) && !x.rpe ? rateChips(x) : '') + (x.joined?.length ? `<button type="button" class="link" data-split="${esc(x.id)}">Split the watch workout and taps again</button>` : '');
  return `<li><div><a class="pjl" href="#session/${esc(encodeURIComponent(x.id))}"><b>${esc(longD(x.day))}</b><small>${parts}</small></a>${extra}</div><span class="go" aria-hidden="true">›</span></li>`;
}
$('l-climb').onclick = e => { if (e.target.closest('[data-past]')) { drawClimb.past = true; render(); return; } const b = e.target.closest('[data-split]'); if (!b) return; const w = db.items.find(x => x.id === b.dataset.split); if (w) { splitJoin(w); toast('Split'); } };

/* ================= PROJECTS ================= */
// {kind:'proj', name, grade, tries:[{d, n}], sent: day or null}. A try starts today's session if there is none; a send is added to it.
const P = { grade: null, open: false };
const triesOf = p => (p.tries || []).reduce((a, t) => a + t.n, 0);
const openProj = () => live('proj').filter(p => !p.sent).sort((a, b) => b.grade - a.grade || b.upd - a.upd);
const addTry = (p, n = 1, day = C.day) => { const t = (p.tries || []).map(x => ({ ...x })), i = t.findIndex(x => x.d === day); if (i >= 0) t[i].n += n; else t.push({ d: day, n }); return t; };
const pGrade = chips($('p-grade'), GR.map((g, i) => [i, g]), () => P.grade, v => { P.grade = +v; });
$('p-new').onclick = () => { P.open = true; P.grade ??= Math.min(GR.length - 1, db.me.goal ?? (maxGrade(live('climb'), today(), dayAdd) ?? 1) + 1); $('p-name').value = ''; drawProj(); pGrade(); $('p-name').focus(); $('p-grade').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); };
$('p-x').onclick = () => { P.open = false; drawProj(); };
$('p-save').onclick = () => { const name = $('p-name').value.trim(); if (!name) { toast('Give the problem a name'); return; } P.open = false; put({ kind: 'proj', day: today(), name, grade: P.grade, tries: [], sent: null }); toast('Project added'); };
$('l-proj').onclick = e => {
  const b = e.target.closest('[data-ptry],[data-psent]'); if (!b) return; const p = db.items.find(x => x.id === (b.dataset.ptry || b.dataset.psent)); if (!p) return;
  if (b.dataset.ptry) undoable(`Try ${triesOf(p) + 1} on ${p.name}`, () => { if (!sessOf(C.day)) editSess({}); put({ ...p, tries: addTry(p) }); });
  else { const sends = [...(sessOf(C.day)?.sends || []), p.grade], first = newBest(p.grade); puff(b); undoable(`${p.name} sent. ${GR[p.grade]}!`, () => { editSess({ sends, hard: Math.max(...sends) }); put({ ...p, tries: addTry(p), sent: C.day }); }); if (first) cheer(GR[p.grade]); }
};
function drawProj() {
  $('p-form').hidden = !P.open; $('p-new').hidden = P.open;
  const tx = p => { const n = triesOf(p), d = (p.tries || []).length, last = (p.tries || []).map(t => t.d).sort().at(-1); return n ? `${n} ${n === 1 ? 'try' : 'tries'} over ${d} day${d > 1 ? 's' : ''}${p.sent ? ', sent ' + fmtD(p.sent) : last ? ', last ' + (last === today() ? 'today' : fmtD(last)) : ''}` : 'No tries yet'; };
  const row = p => `<li><div><a class="pjl" href="#project/${esc(encodeURIComponent(p.id))}"><b>${esc(p.name)} · ${GR[p.grade]}</b><small>${tx(p)}${p.moves?.length && highs(p).length ? `, high point ${Math.max(...p.highs.map(h => h.m))} of ${p.moves.length}` : ''}</small></a>${p.sent ? '' : `<div class="row2 pj"><button type="button" class="ghost small" data-ptry="${esc(p.id)}">+1 try</button><button type="button" class="ghost small" data-psent="${esc(p.id)}">Sent it</button><a class="link" href="#project/${esc(encodeURIComponent(p.id))}">${p.moves?.length ? 'Beta' : 'Add beta'}</a></div>`}</div></li>`;
  const sent = live('proj').filter(p => p.sent).sort((a, b) => b.sent.localeCompare(a.sent));
  $('l-proj').innerHTML = openProj().map(row).join('') + (sent.length ? `<li class="psent"><details class="more inl"><summary><span>Sent projects</span><small>${sent.length}</small></summary><ul class="list">${sent.map(row).join('')}</ul></details></li>` : '') || (P.open ? '' : '<li class="hint">Add the problems you keep coming back to, and Send counts your tries.</li>');
}

/* ================= ONE PROJECT (beta.js): photo, moves, high points ================= */
// The record gains moves: [{ x, y, l }], crux (index), highs: [{ d, m }] and notes; these sync. The photo is large, so it stays in this
// phone's IndexedDB under 'img:' + id and is never uploaded.
const J = { id: null, sel: -1, limb: null, img: null, play: null, far: null };
const imgKey = id => 'img:' + id, theProj = () => db.items.find(x => x.id === J.id && x.kind === 'proj' && !x.deleted);
const phoneMarks = p => (p.ratio || 1.33) * 1000;
async function openProject(id) {
  if (J.id !== id) Object.assign(J, { id, sel: -1, limb: null, img: null, far: null }); stopPlay();
  if (!theProj()) { location.replace('#climb'); return; }
  drawProject(true);
  if (!J.img) { let src = null; try { src = await withTimeout(idbDo('readonly', o => o.get(imgKey(id))), 4000); } catch { } if (J.id === id && src) { J.img = src; drawProject(); } }
}
function saveProj(patch) { const p = theProj(); if (p) put({ ...p, ...patch }); }
function drawProject(fresh = false) {
  const p = theProj(); if (!p) return; const mv = p.moves || [], n = triesOf(p), hi = highs(p), top = hi.length ? Math.max(...hi.map(h => h.m)) : 0;
  if (fresh || document.activeElement !== $('pj-name')) $('pj-name').value = p.name; if (fresh || document.activeElement !== $('pj-notes')) $('pj-notes').value = p.notes || '';
  $('pj-del').dataset.rmId = p.id; $('pj-sub').textContent = [GR[p.grade], p.w && WALL_KINDS.find(w => w[0] === p.w)?.[1].toLowerCase(), n ? `${n} ${n === 1 ? 'try' : 'tries'} over ${p.tries.length} day${p.tries.length > 1 ? 's' : ''}` : 'no tries yet', p.sent && 'sent ' + fmtD(p.sent)].filter(Boolean).join(', ');
  $('pj-map').hidden = !J.img && !mv.length; $('pj-nophoto').hidden = !!J.img || !!mv.length; $('pj-chg').hidden = !J.img && !mv.length; $('pj-chg').textContent = J.img ? 'Use a different photo' : 'Add the photo on this phone';
  $('pj-stage').style.aspectRatio = `1000/${phoneMarks(p)}`; $('pj-img').hidden = !J.img; if (J.img && $('pj-img').src !== J.img) $('pj-img').src = J.img;
  drawMarks(); if (fresh) pjGrade();
  const total = mv.length; $('pj-tryf').hidden = !!p.sent; $('pj-tryh').hidden = $('pj-far').hidden = !total; J.far = Math.min(J.far ?? (top || Math.max(1, startAt(mv) + 1)), total) || null;
  $('pj-far').innerHTML = mv.map((_, i) => `<button type="button" data-v="${i + 1}" aria-pressed="${J.far === i + 1}">${i + 1}</button>`).join('');
  const last = hi.at(-1), prev = hi.at(-2);
  $('pj-highs').innerHTML = total && hi.length ? `<h2>High points</h2><p class="prs">${p.sent ? `Sent on ${esc(fmtD(p.sent))}.` : top >= total ? 'You have touched the last hold. Now link it.' : `Move ${top} of ${total} so far.${prev && last.m > prev.m ? ` ${last.m - prev.m} further than on ${esc(fmtD(prev.d))}.` : ''}`}</p>${highsSvg(p, total, fmtD)}` : '';
}
function drawMarks(now = null) {
  const p = theProj(); if (!p) return; const mv = p.moves || [], H = phoneMarks(p), svg = $('pj-svg'), hs = p.highs || []; svg.setAttribute('viewBox', `0 0 1000 ${H}`);
  svg.innerHTML = marksSvg(mv, { h: H, sel: J.play ? -1 : J.sel, crux: p.crux ?? -1, reached: hs.length ? Math.min(mv.length, Math.max(...hs.map(h => h.m))) - 1 : -1, now }) + '<g id="pj-fig"></g>';
  const L = J.limb || nextLimb(mv); $('pj-limb').innerHTML = LIMBS.map(([k, l]) => `<button type="button" data-v="${k}" aria-pressed="${k === L}">${l}</button>`).join('');
  const m = mv[J.sel], box = $('pj-sel'); box.hidden = !m || !!J.play;
  if (m) box.innerHTML = `<b>Move ${J.sel + 1}, ${limbName(m.l).toLowerCase()}</b><div class="chips"><button type="button" data-a="crux" aria-pressed="${p.crux === J.sel}">Hardest move</button><button type="button" data-a="limb">Change to ${limbName({ LH: 'RH', RH: 'LH', LF: 'RF', RF: 'LF' }[m.l]).toLowerCase()}</button><button type="button" data-a="rm">Remove</button></div>`;
  $('pj-hint').textContent = !mv.length ? 'Tap the hold your left hand starts on.' : mv.length < 4 ? 'Now the other hand and your feet, then each hold in order.' : 'Tap a number to change it, or drag it into place.';
  $('pj-play').disabled = startAt(mv) < 0 || mv.length < 3; $('pj-undo').disabled = !mv.length;
}
const pjGrade = chips($('pj-grade'), GR.map((g, i) => [i, g]), () => theProj()?.grade, v => saveProj({ grade: +v }));
$('pj-name').onchange = () => { const v = $('pj-name').value.trim(); if (v) saveProj({ name: v }); else drawProject(true); };
$('pj-notes').onchange = () => saveProj({ notes: $('pj-notes').value.trim() });
$('pj-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; const id = J.id;
  try {
    const src = await shrink(f, 1280), im = new Image(); await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = src; });
    J.img = src; if (theProj()?.moves?.length) toast('New photo in. Drag any number that no longer sits on its hold'); saveProj({ ratio: round(im.height / im.width, 4) });
    try { await withTimeout(idbDo('readwrite', o => o.put(src, imgKey(id))), 8000); } catch { toast('This phone could not keep the photo. The moves are saved.'); }
    drawProject();
  } catch (er) { toast(er.message || 'Could not read that photo'); }
};
$('pj-limb').onclick = e => { const b = e.target.closest('button'); if (b) { J.limb = b.dataset.v; J.sel = -1; drawMarks(); } };
{ // tap an empty spot to add the next move; drag a number to move it
  const svg = $('pj-svg'), at = e => { const r = svg.getBoundingClientRect(), H = phoneMarks(theProj()); return { x: round(Math.max(0, Math.min(1000, (e.clientX - r.left) / r.width * 1000)), 1), y: round(Math.max(0, Math.min(H, (e.clientY - r.top) / r.height * H)), 1) }; };
  let drag = null;
  svg.addEventListener('pointerdown', e => { const g = e.target.closest('[data-m]'); if (!g || J.play) return; drag = { i: +g.dataset.m, x: e.clientX, y: e.clientY, on: false }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => { if (!drag) return; if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return; drag.on = true; const g = svg.querySelector(`[data-m="${drag.i}"]`), a = at(e), m = theProj().moves[drag.i]; drag.to = a; g?.setAttribute('transform', `translate(${a.x - m.x} ${a.y - m.y})`); });
  const end = e => { if (!drag) return; const d = drag; drag = null; svg.dataset.skip = '1'; setTimeout(() => delete svg.dataset.skip, 50); if (d.on && d.to) { const mv = theProj().moves.map((m, i) => i === d.i ? { ...m, ...d.to } : m); saveProj({ moves: mv }); J.sel = d.i; } else if (e.type === 'pointerup') J.sel = J.sel === d.i ? -1 : d.i; drawProject(); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', () => { drag = null; drawMarks(); });
  svg.addEventListener('click', e => {
    if (J.play) { stopPlay(); drawMarks(); return; } if (svg.dataset.skip || e.target.closest('[data-m]')) return;
    if (J.sel >= 0) { J.sel = -1; drawMarks(); return; }
    const p = theProj(), mv = p.moves || []; if (mv.length >= 40) { toast('40 moves is the most Send can hold'); return; } saveProj({ moves: [...mv, { ...at(e), l: J.limb || nextLimb(mv) }] }); J.limb = null; J.far = null; drawProject();
  });
  svg.addEventListener('keydown', e => { const g = e.target.closest('[data-m]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); J.sel = +g.dataset.m; drawMarks(); $('pj-sel').querySelector('button')?.focus(); } });
}
// taking a move out renumbers the ones after it, so the hardest move and the high points move with them
function dropMove(i) {
  const p = theProj(), mv = p.moves.filter((_, k) => k !== i); J.sel = -1; J.far = null;
  undoable('Move removed', () => saveProj({ moves: mv, crux: p.crux === i ? null : p.crux > i ? p.crux - 1 : p.crux ?? null, highs: (p.highs || []).map(h => ({ ...h, m: Math.max(1, h.m > i ? h.m - 1 : h.m) })).filter(() => mv.length) }), () => drawProject()); drawProject();
}
$('pj-sel').onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a, p = theProj(), i = J.sel; if (!a || !p.moves[i]) return;
  if (a === 'rm') return dropMove(i); if (a === 'crux') saveProj({ crux: p.crux === i ? null : i }); else saveProj({ moves: p.moves.map((m, k) => k === i ? { ...m, l: { LH: 'RH', RH: 'LH', LF: 'RF', RF: 'LF' }[m.l] } : m) }); drawProject(); };
$('pj-undo').onclick = () => { const n = theProj().moves?.length; if (n) dropMove(n - 1); };
$('pj-far').onclick = e => { const b = e.target.closest('button'); if (b) { J.far = +b.dataset.v; $('pj-far').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); } };
$('pj-try').onclick = () => { const p = theProj(), t = today(), m = J.far; undoable(`Try ${triesOf(p) + 1} on ${p.name}${m && p.moves?.length ? `, to move ${m}` : ''}`, () => { if (!sessOf(t)) editSess({}, t); saveProj({ tries: addTry(p, 1, t), ...(m && p.moves?.length ? { highs: [...(p.highs || []), { d: t, m }] } : {}) }); }, () => drawProject()); drawProject(); };
$('pj-sent').onclick = e => { const p = theProj(), t = today(), sends = [...(sessOf(t)?.sends || []), p.grade], first = newBest(p.grade, t); puff(e.currentTarget);
  undoable(`${p.name} sent. ${GR[p.grade]}!`, () => { editSess({ sends, hard: Math.max(...sends) }, t); saveProj({ tries: addTry(p, 1, t), sent: t, ...(p.moves?.length ? { highs: [...(p.highs || []), { d: t, m: p.moves.length }] } : {}) }); }, () => drawProject()); drawProject(); if (first) cheer(GR[p.grade]); };
// the line climber climbs your moves: about a second a move, a little longer on the hardest one
function stopPlay() { if (J.play) cancelAnimationFrame(J.play.raf); J.play = null; $('pj-play').textContent = 'Watch it climbed'; }
$('pj-play').onclick = () => {
  if (J.play) { stopPlay(); drawMarks(); return; }
  const p = theProj(), mv = p.moves, H = heightFor(mv), first = startAt(mv), still = matchMedia('(prefers-reduced-motion: reduce)').matches; J.sel = -1;
  J.play = { raf: 0 }; $('pj-play').textContent = 'Stop'; $('pj-stage').scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  let k = first, t0 = performance.now(); const show = (at, now) => { drawMarks(now); $('pj-fig').innerHTML = figure(at, H); }; show(limbsAt(mv, k), k);
  const frame = t => {
    if (!J.play) return; const next = k + 1, hold = k === first ? 900 : 350, go = next === p.crux ? 1100 : 650, e = t - t0;
    if (next >= mv.length) { if (e > 1600) { stopPlay(); drawMarks(); return; } }
    else if (e >= hold + go) { k = next; t0 = t; show(limbsAt(mv, k), k); }
    else if (e > hold && !still) { if (J.play.k !== next) { J.play.k = next; drawMarks(next); } $('pj-fig').innerHTML = figure(between(mv, next, (e - hold) / go), H); }
    J.play.raf = requestAnimationFrame(frame);
  };
  J.play.raf = requestAnimationFrame(frame);
};
// photos of projects deleted over a month ago are cleared from this phone
async function sweepPhotos() { try { const keys = await withTimeout(idbDo('readonly', o => o.getAllKeys()), 4000), old = Date.now() - 30 * 864e5; for (const k of keys) if (String(k).startsWith('img:')) { const p = db.items.find(x => imgKey(x.id) === k); if (p?.deleted && p.upd < old) await idbDo('readwrite', o => o.delete(k)); } } catch { } }

/* ================= ONE PAST SESSION (tries.js) ================= */
function drawSession() {
  const x = db.items.find(i => i.id === route.id && i.kind === 'climb' && !i.deleted); if (!x) { location.replace('#climb'); return; }
  const ps = x.probs || [], t = tally(ps), wall = k => WALL_KINDS.find(w => w[0] === k)?.[1].toLowerCase(), hold = k => HOLDS.find(h => h[0] === k)?.[1].toLowerCase(), svg = sessionSvg(ps, GR), move = live('proj');
  const quick = [...(x.sends || [])]; for (const p of ps) if (p.s) { const i = quick.indexOf(p.g); if (i >= 0) quick.splice(i, 1); }
  const when = new Date(x.day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), drill = DRILLS.find(d => d.id === x.drill);
  $('s-body').innerHTML = `<div class="say"><p>${esc(when)}</p></div><p class="hint">${[esc(x.type === 'Climbing (watch)' ? 'Climbing' : x.type), x.rpe && `felt ${EFFORT[x.rpe]}`, x.hr && x.hr + ' bpm', drill && 'drill: ' + esc(drill.name.toLowerCase())].filter(Boolean).join(' · ')}</p>
    <div class="nums three"><div><span>Time</span><b>${durTxt(+x.min || 0)}</b></div>${ps.length ? `<div><span>Tries</span><b>${t.tries}</b></div>` : ''}<div><span>Sent</span><b>${x.sends?.length || 0}</b></div>${ps.length ? '' : `<div><span>Best</span><b>${x.sends?.length ? GR[Math.max(...x.sends)] : '–'}</b></div>`}</div>
    ${svg ? `${svg}<p class="hint ctr">Filled: sent. Open: fell. A line joins tries on the same problem.</p>` : ''}
    ${ps.length ? `<h2>Problems</h2><ul class="list">${ps.map(p => { const pr = p.p && move.find(m => m.id === p.p); return `<li><div>${pr ? `<a class="pjl" href="#project/${esc(encodeURIComponent(pr.id))}">` : ''}<b>${GR[p.g]}${pr ? ' · ' + esc(pr.name) : ''}</b><small>${[wall(p.w), hold(p.h), p.s ? p.n === 1 && !p.p ? 'first go' : `sent in ${p.n} ${p.n === 1 ? 'try' : 'tries'}` : `${p.n} ${p.n === 1 ? 'try' : 'tries'}, not yet`].filter(Boolean).join(' · ')}</small>${pr ? '</a>' : ''}</div></li>`; }).join('')}</ul>` : ''}
    ${quick.length ? `<h2>${ps.length ? 'Also sent' : 'Sent'}</h2><p class="prs">${[...new Set(quick)].sort((a, b) => b - a).map(g => { const n = quick.filter(q => q === g).length; return GR[g] + (n > 1 ? ' × ' + n : ''); }).join(', ')}</p>` : ''}
    ${x.notes ? `<h2>Notes</h2><p class="prs">${esc(x.notes)}</p>` : ''}<button type="button" class="ghost small wide" id="s-edit">Change this session</button><button type="button" class="link ctrl quiet" data-rm-id="${esc(x.id)}">Delete this session</button>`;
  $('s-edit').onclick = () => { C.day = x.day; cWhen(); drawClimb(); location.hash = 'climb'; };
}

/* ================= SORE FINGER (hand.js) ================= */
const Q = { hand: 'L', sel: null };
const niggles = () => live('niggle'), findSpot = x => openSpots(niggles()).find(n => n.hand === x.hand && n.f === x.f && n.s === x.s);
function drawHand(fresh = false) {
  const t = today(), open = openSpots(niggles()).sort((a, b) => b.log.at(-1).v - a.log.at(-1).v);
  if (fresh) { Q.sel = null; if (open.length) Q.hand = open[0].hand; }
  $('q-hand').innerHTML = [['L', 'Left hand'], ['R', 'Right hand']].map(([k, l]) => { const c = open.filter(n => n.hand === k).length; return `<button type="button" data-v="${k}" aria-pressed="${Q.hand === k}">${l}${c ? `, ${c}` : ''}</button>`; }).join('');
  const foc = document.activeElement?.closest?.('#q-map [data-f]'), key = foc && [foc.dataset.f, foc.dataset.s]; $('q-map').innerHTML = handSvg(Q.hand, open, Q.sel); if (key) $('q-map').querySelector(`[data-f="${key[0]}"][data-s="${key[1]}"]`)?.focus();
  const n = Q.sel && findSpot(Q.sel), now = n?.log.find(x => x.d === t)?.v;
  $('q-ask').innerHTML = Q.sel ? `<h2>${esc(spotName(Q.sel))}</h2><p class="lab">How is it today?</p><div class="chips fit" id="q-lv">${LEVELS.filter(([v]) => v || n).map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${now === v}">${l}</button>`).join('')}</div>` : `<p class="hint ctr">${open.length ? 'Tap a spot to update it or add another.' : 'Your palm, as you see it. Tap where it hurts.'}</p>`;
  $('q-list').innerHTML = open.map(n => { const [h, d, bad] = handAdvice(n, t), noted = n.log.some(x => x.d === t); return `<div class="nig${bad ? ' bad' : ''}"><div class="hrow"><h3>${esc(spotName(n))}</h3><button type="button" class="x" data-rm-id="${esc(n.id)}" aria-label="Delete ${esc(spotName(n))}"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-x"/></svg></button></div>${trailSvg(n, t)}<p class="nh">${h}</p><p>${d}</p>${noted ? '' : `<div class="chips fit" data-nig="${esc(n.id)}" aria-label="How is it today?">${LEVELS.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div>`}</div>`; }).join('');
  const old = niggles().filter(n => n.end).sort((a, b) => b.end.localeCompare(a.end)); $('q-old').innerHTML = old.length ? `<h2>Healed</h2><ul class="list">${old.map(n => `<li><div><b>${esc(spotName(n))}</b><small>${esc(fmtD(n.day))} to ${esc(fmtD(n.end))}</small></div><button type="button" class="x" data-rm-id="${esc(n.id)}" aria-label="Delete"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-x"/></svg></button></li>`).join('')}</ul>` : '';
}
function logSpot(x, v) {
  const t = today(), n = findSpot(x), log = [...(n?.log || []).filter(l => l.d !== t), { d: t, v }];
  undoable(v ? `${spotName(x)}: ${LEVELS[v][1].toLowerCase()}` : `${spotName(x)}: gone. Good.`, () => put({ ...(n || { kind: 'niggle', day: t, hand: x.hand, f: x.f, s: x.s, end: null }), log, ...(v ? {} : { end: t }) }), () => drawHand()); if (!v) Q.sel = null; drawHand();
}
$('q-hand').onclick = e => { const b = e.target.closest('button'); if (b) { Q.hand = b.dataset.v; Q.sel = null; drawHand(); } };
{ const pick = e => { const g = e.target.closest('[data-f]'); if (!g) return; e.preventDefault(); const x = { hand: Q.hand, f: g.dataset.f, s: g.dataset.s }; Q.sel = Q.sel && Q.sel.f === x.f && Q.sel.s === x.s ? null : x; drawHand(); if (Q.sel) $('q-ask').scrollIntoView({ block: 'nearest' }); };
  $('q-map').addEventListener('click', pick); $('q-map').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') pick(e); }); }
$('q-ask').onclick = e => { const b = e.target.closest('#q-lv button'); if (b) logSpot(Q.sel, +b.dataset.v); };
$('main').addEventListener('click', e => { const b = e.target.closest('[data-nig] button'); if (b) logSpot(db.items.find(x => x.id === b.parentNode.dataset.nig), +b.dataset.v); });
$('q-research').innerHTML = HAND_RESEARCH;
// one line on Home and Fingers: which finger, or how is it today
function sorePrompt(fv) {
  const t = today(), open = openSpots(niggles()).sort((a, b) => b.log.at(-1).v - a.log.at(-1).v), sharp = open[0]?.log.at(-1).v === 3 && open[0].log.at(-1).d === t, due = !sharp && open.find(n => !n.log.some(x => x.d === t));
  if (due) return `<div class="nig ask"><a href="#hand">How is your ${esc(spotName(due).split(', ')[0].toLowerCase())} today?<b aria-hidden="true">›</b></a><div class="chips fit" data-nig="${esc(due.id)}" aria-label="How is it today?">${LEVELS.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  if (open.length) return `<a class="nudge" href="#hand">${esc(spotName(open[0]))}: ${esc(handAdvice(open[0], t)[0].toLowerCase())}<b>›</b></a>`;
  return fv <= 2 ? '<a class="nudge" href="#hand">Which finger is it? Mark it and see if it heals<b>›</b></a>' : '';
}

/* ================= A PICTURE TO KEEP (wrap.js) ================= */
const Y = { span: 365, dark: false, blob: null };
const shSpan = chips($('sh-span'), [[30, 'Last 30 days'], [90, 'Last 3 months'], [365, 'Last year']], () => Y.span, v => { Y.span = +v; drawShare(); });
const shLook = chips($('sh-look'), [[0, 'Light'], [1, 'Dark']], () => +Y.dark, v => { Y.dark = !!+v; drawShare(); });
async function drawShare() {
  const t = today(), d = wrapData(live('climb'), live('proj'), dayAdd(t, -Y.span + 1), t, GR.length), title = { 30: 'A month on the wall', 90: 'Three months on the wall', 365: 'A year on the wall' }[Y.span], cv = $('sh-cv'), run = Y.run = {};
  try { await Promise.race([Promise.all([document.fonts.load('400 78px "Bagel Fat One"'), document.fonts.load('400 32px Gabarito')]), new Promise(ok => setTimeout(ok, 1500))]); } catch { }
  if (Y.run !== run) return; cv.width = PW; cv.height = PH; drawWrap(cv.getContext('2d'), d, { GR, title, dark: Y.dark, fmtD });
  cv.setAttribute('aria-label', d.top == null ? 'No sends in this time' : `${title}: ${d.days} days, ${d.sends} sends, best ${GR[d.top]}`); $('sh-go').disabled = d.top == null; shSpan(); shLook();
  // made ready now, so the share sheet can open straight from the tap (iPhone needs that)
  Y.blob = null; cv.toBlob(b => { if (Y.run === run) Y.blob = b; }, 'image/png');
}
$('sh-go').onclick = async () => {
  if (!Y.blob) { toast('One second, still drawing'); return; }
  const f = new File([Y.blob], 'my-climbing.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(Y.blob); a.download = 'my-climbing.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); toast('Picture saved to your downloads');
};

/* ================= DRILLS and VOICE ================= */
const lastMove = () => live('move').filter(x => !x.ref && x.climbSec).sort((a, b) => b.upd - a.upd)[0] || null;
const drillLog = () => live('climb').filter(c => c.drill).map(c => ({ id: c.drill, d: c.day }));
const drillWhy = w => !w ? '' : w[1] || `Picked because ${styleName(w[0])} are where you have most to gain.`;
function drawDrill() {   // in a session on an easier day
  const s = W.s, el = $('wl-drill'); el.hidden = !(s.kind === 'technique' || s.kind === 'volume') || s.nodrill; if (el.hidden) return;
  const x = pickDrill({ weak: mySuits().weak, move: lastMove(), done: drillLog(), day: s.day, skip: s.dk || 0, dull: dullDrills() }), on = sessOf(s.day)?.drill === x.id;
  el.innerHTML = `<p class="wl-k">Drill for today</p><b class="dn">${esc(x.name)}</b><p>${esc(x.how)}</p>${x.why ? `<p class="hint">${esc(drillWhy(x.why))}</p>` : ''}<div class="chips fit"><button type="button" data-dr="ok" data-id="${x.id}" aria-pressed="${on}">${on ? 'Done' : 'I did it'}</button><button type="button" data-dr="next">Another one</button><button type="button" data-dr="hide">Hide</button></div>`;
}
$('wl-drill').onclick = e => { const b = e.target.closest('[data-dr]'); if (!b) return; const s = W.s, k = b.dataset.dr; wallTap();
  if (k === 'next') { s.dk = (s.dk || 0) + 1; const id = $('wl-drill').querySelector('[data-id]').dataset.id; setMe({ dskip: { ...db.me.dskip, [id]: (db.me.dskip?.[id] || 0) + 1 } }); } else if (k === 'hide') s.nodrill = true; else if (!sessOf(s.day)) { toast('Log a try first, then the drill is saved with your session'); return; } else editSess({ drill: sessOf(s.day).drill === b.dataset.id ? null : b.dataset.id }, s.day);
  wallSet(); drawDrill(); };
$('m-drills').innerHTML = DRILLS.map(d => `<li><details><summary><b>${esc(d.name)}</b><span class="mut">${esc(d.trains)}</span></summary><p>${esc(d.how)}</p></details></li>`).join('');
for (const el of document.querySelectorAll('.voice')) el.addEventListener('click', () => { setMe({ voice: !db.me.voice }); if (db.me.voice) say('Voice on'); drawVoice(); });
function drawVoice() { document.querySelectorAll('.voice').forEach(b => { b.setAttribute('aria-pressed', !!db.me.voice); b.textContent = db.me.voice ? 'Turn the voice off' : 'Turn a voice on'; b.hidden = !('speechSynthesis' in window); }); }

/* ================= AT THE WALL (guided session, session.js) ================= */
// The running session is kept in localStorage, so it survives the phone closing the app between tries. Every try is written
// to the day's climb record at once: { ...climb, probs: [{ id, g, w, h, n, s, p }] } (grade, wall, holds, tries, sent, project id).
const WK = 'send.wall', W = { s: null, tick: null, wake: null, said: 0 };
const wallGet = () => { try { const s = JSON.parse(localStorage.getItem(WK)); return s && s.day ? s : null; } catch { return null; } };
const wallSet = () => { try { W.s ? localStorage.setItem(WK, JSON.stringify(W.s)) : localStorage.removeItem(WK); } catch { } };
const STALE = 4 * 36e5;                       // four hours without a tap: the session ended when you last tapped
const bestNow = () => maxGrade(live('climb').filter(c => c.day < today()), today(), dayAdd) ?? maxGrade(live('climb'), today(), dayAdd) ?? db.me.g0 ?? null;
const newProb = (g, w, h) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), g, w: w || null, h: h || null, n: 0, s: 0, p: null });
const mmss = s => Math.floor(s / 60) + ':' + pad(Math.floor(s % 60));
function wallKind() { const d = PLAN?.days[0]?.type; return ['hard', 'volume', 'technique', 'gentle'].includes(d) ? d : 'volume'; }
function closeStale() {
  const s = wallGet(); if (s?.phase === 'done' && location.hash !== '#wall') { W.s = null; wallSet(); return; }   // rated or not, leaving the summary ends the session
  if (!s || Date.now() - s.last < STALE) return;
  W.s = s; wallMinutes(s.last); W.s = null; wallSet();
}
function wallMinutes(end) { const x = sessOf(W.s.day); if (x && !isWatch(x) && x.probs?.length) editSess({ min: Math.max(10, Math.min(480, dayMin(Math.round((end - W.s.t0) / 3e5) * 5))) }, W.s.day); }
// a second guided session adds its time to the first; time you typed in by hand is never made shorter
function dayMin(len) { const [m, timed] = W.s.had || [0, false]; return timed ? m + len : Math.max(m, Math.min(300, len)); }
$('c-start').onclick = () => {
  if (!wallGet()) {
    const best = bestNow(), kind = wallKind(), was = sessOf(today());
    W.s = { had: was ? [+was.min || 0, !!was.probs?.length] : null, day: today(), t0: Date.now(), last: Date.now(), kind, best, phase: 'climb', rest: null, cur: newProb(Math.max(0, (best ?? 1) - (kind === 'hard' ? 1 : 2 - TUNE.shift))) };
    wallSet();
  }
  C.day = wallGet().day; cWhen(); location.hash = 'wall';
};
function drawStart() { const s = wallGet(), on = s && Date.now() - s.last < STALE; $('c-start-t').textContent = on ? 'Back to your session' : 'Start climbing'; $('c-start-s').textContent = on ? `Started ${hm(s.t0)}` : 'Send times your rests and counts your tries';
  $('tab-go').classList.toggle('on', !!on); $('tab-go-t').textContent = on ? 'Back' : 'Climb'; $('tab-go').setAttribute('aria-label', on ? 'Back to your session' : 'Start climbing'); }
function openWall() {
  closeStale(); W.s = wallGet(); if (!W.s) { location.replace('#climb'); return; }
  if (W.s.phase === 'warm') W.s.phase = 'climb'; $('v-wall').classList.remove('wopen'); $('wl-warm').open = false;   // 'warm' was a page of its own until December 2026
  navigator.wakeLock?.request('screen').then(w => { if (W.s && !$('v-wall').hidden) { W.wake?.release?.().catch(() => { }); W.wake = w; } else w.release(); }).catch(() => { });
  clearInterval(W.tick); W.tick = setInterval(wallFrame, 250); drawWall();
}
function stopWall() { clearInterval(W.tick); W.tick = null; W.wake?.release?.().catch(() => { }); W.wake = null; }
const wallTap = () => { W.s.last = Date.now(); try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { } };
const wallProbs = () => (sessOf(W.s.day)?.probs || []).filter(p => p.id !== W.s.cur.id);
function drawWall() {
  const s = W.s; if (!s) return; if (s.phase === 'climb') drawDrill();
  $('wl-climb').hidden = s.phase !== 'climb'; $('wl-done').hidden = s.phase !== 'done'; $('wl-research').hidden = s.phase === 'done';
  if (s.phase === 'climb') {
    const c = s.cur, probs = wallProbs(), done = [...probs, ...(c.n ? [c] : [])], p = c.p && db.items.find(x => x.id === c.p);
    $('wl-g').textContent = GR[c.g]; $('wl-tries').textContent = p ? `${p.name}, ${c.n ? `${c.n} ${c.n === 1 ? 'try' : 'tries'} today` : 'no tries yet today'}` : c.n ? `${c.n} ${c.n === 1 ? 'try' : 'tries'}` : 'first try';
    document.querySelectorAll('[data-wg]').forEach(b => b.disabled = !!c.p || (b.dataset.wg < 0 ? c.g <= 0 : c.g >= GR.length - 1));
    const row = (el, opts, k) => $(el).innerHTML = opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${c[k] === v}">${l}</button>`).join('');
    const mv = p?.moves?.length || 0; $('wl-far').hidden = !mv || !c.n; if (mv) $('wl-far').innerHTML = `<p class="lab">How far on that try?</p><div class="chips wrap">${p.moves.map((_, i) => `<button type="button" data-v="${i + 1}" aria-pressed="${c.hp === i + 1}">${i + 1}</button>`).join('')}</div>`;
    row('wl-w', WALL_KINDS, 'w'); row('wl-h', HOLDS, 'h'); $('wl-w').hidden = !!(p && p.w); $('wl-h').hidden = !!(p && p.h);   // a project already knows its wall and holds
    const pr = openProj(); $('wl-p').hidden = !pr.length; $('wl-p').innerHTML = pr.map(x => `<button type="button" data-v="${esc(x.id)}" aria-pressed="${c.p === x.id}">${esc(x.name)}, ${GR[x.grade]}</button>`).join('');
    $('wl-sent').textContent = c.n || p ? 'Sent' : 'Flashed'; $('wl-next').hidden = !c.n;
    const t = tally(done);
    $('wl-log').innerHTML = done.length ? `<li class="hint">${t.tries} ${t.tries === 1 ? 'try' : 'tries'}, ${t.sent} sent${t.flash ? `, ${t.flash} first go` : ''}</li>` + done.map(x => `<li class="${x.s ? 'ok' : ''}"><b>${GR[x.g]}</b><span aria-label="${x.n} ${x.n === 1 ? 'try' : 'tries'}${x.s ? ', sent' : ''}">${Array.from({ length: Math.min(x.n, 8) }, (_, i) => `<i${x.s && i === Math.min(x.n, 8) - 1 ? ' class="on"' : ''}></i>`).join('')}${x.n > 8 ? ' ' + x.n : ''}</span></li>`).reverse().join('') : '';
    // the warm-up stays one tap away until your first try
    $('wl-warm').hidden = done.length > 0; if (!done.length) $('wl-warmup').innerHTML = warmup(s.kind, s.best, GR, !!noMax()).map(([t, d, sec]) => `<li><b>${esc(t)}</b>${sec ? `<small>${sec / 60} min</small>` : ''}<p>${esc(d)}</p></li>`).join('');
    const w = WALL_KINDS.find(x => x[0] === c.w)?.[1], h = HOLDS.find(x => x[0] === c.h)?.[1]; $('wl-more').textContent = [w, h].filter(Boolean).join(', ') || (pr.length ? 'Wall, holds and project' : 'Wall and holds'); $('wl-more').hidden = $('wl-w').hidden && $('wl-h').hidden && !pr.length;
    wallFrame();
  } else drawWallDone();
}
function wallFrame() {
  const s = W.s; if (!s) return;
  if (s.phase !== 'climb') return;
  const r = s.rest, el = r ? (Date.now() - r.at) / 1000 : 0, ready = r && el >= r.sec, resting = !!r && !ready;
  $('wl-n').textContent = r ? mmss(ready ? el : Math.ceil(r.sec - el)) : '–';
  $('wl-ring').style.strokeDashoffset = r ? 1 - Math.min(1, el / r.sec) : 1; $('wl-ph').closest('.wrest-row').classList.toggle('rested', !!ready);
  $('wl-ph').textContent = !r ? 'Ready when you are' : ready ? 'Rested' : 'Rest';
  if (ready && W.said !== r.at) { W.said = r.at; if (el - r.sec < 3) cue('Ready'); }
  const a = advice({ cur: s.cur, probs: wallProbs(), best: s.best, finger: R?.finger.score, resting, len: TUNE.len, mins: (Date.now() - s.t0) / 6e4 }), key = JSON.stringify(a);
  if (wallFrame.k !== key) { wallFrame.k = key; $('wl-tip').textContent = a?.text || ''; const b = $('wl-act'); b.hidden = !a?.act; b.dataset.act = a?.act || ''; b.textContent = { end: 'Finish session', proj: 'Make it a project', next: 'Climb something else' }[a?.act] || ''; }
}
$('wl-more').onclick = () => $('wl-more').setAttribute('aria-expanded', String($('v-wall').classList.toggle('wopen')));
$('v-wall').addEventListener('click', e => {
  const s = W.s, g = e.target.closest('[data-wg]'), c = e.target.closest('#wl-w button,#wl-h button,#wl-p button'); if (!s || (!g && !c)) return; wallTap();
  // changing the grade or project after a try means a different problem; the wall and holds can be filled in late
  const fresh = () => { if (s.cur.n) s.cur = newProb(s.cur.g, s.cur.w); };
  if (g) { fresh(); s.cur.g = Math.max(0, Math.min(GR.length - 1, s.cur.g + +g.dataset.wg)); }
  else if (c.parentNode.id === 'wl-p') { const p = db.items.find(x => x.id === c.dataset.v), off = s.cur.p === p?.id; fresh(); s.cur.p = off || !p ? null : p.id; if (s.cur.p) { s.cur.g = p.grade; s.cur.w = p.w || s.cur.w; s.cur.h = p.h || null; } }
  else { const k = c.parentNode.id === 'wl-w' ? 'w' : 'h'; s.cur[k] = s.cur[k] === c.dataset.v ? null : c.dataset.v; if (s.cur.n) wallWrite(s.cur); if (s.cur.p) { const p = db.items.find(x => x.id === s.cur.p); if (p) put({ ...p, [k]: s.cur[k] }); } }
  wallSet(); drawWall();
});
// write the problem you are on into the day's session; a send is added to the sends list too
function wallWrite(c, sent = false) {
  const x = sessOf(W.s.day), probs = [...(x?.probs || [])], i = probs.findIndex(p => p.id === c.id); const { hp, ...rec } = c; if (i >= 0) probs[i] = rec; else probs.push(rec);
  const sends = sent ? [...(x?.sends || []), c.g] : x?.sends || [];
  const TYPE = { hard: 'Limit bouldering', volume: 'Volume', technique: 'Technique' };
  editSess({ probs, sends, hard: sends.length ? Math.max(...sends) : null, ...(x ? {} : { t0: W.s.t0, min: 90, type: TYPE[W.s.kind] || 'Gym bouldering', rpe: null }) }, W.s.day);
}
// the hardest grade you have ever logged as sent
const maxEver = () => live('climb').reduce((a, c) => c.hard != null && (a == null || c.hard > a) ? c.hard : a, null);
// a new best only counts against an earlier day, so filling in your first session is not a row of cheers
const newBest = (g, day = C.day) => { const old = live('climb').filter(c => c.day < day); return day === today() && old.some(c => c.hard != null) && g > maxEver(); };
function wallTry(sent) {
  const s = W.s, before = JSON.stringify(s), p = s.cur.p && db.items.find(x => x.id === s.cur.p); wallTap();
  const put1 = () => {
    s.cur = { ...s.cur, n: s.cur.n + 1, s: +sent, hp: null, t: [...(s.cur.t || []), Math.round(Date.now() / 1000)] }; wallWrite(s.cur, sent);
    if (p) put({ ...p, tries: addTry(p, 1, s.day), ...(sent ? { sent: s.day, ...(p.moves?.length ? { highs: [...(p.highs || []), { d: s.day, m: p.moves.length }] } : {}) } : {}) });
    s.rest = { at: Date.now(), sec: restFor(s.cur.g, s.best, TUNE.restK) };
    if (sent) s.cur = newProb(s.cur.g, s.cur.w);
  };
  const flash = sent && !s.cur.n && !p, name = p ? p.name : GR[s.cur.g], was = maxEver(), first = sent && was != null && s.cur.g > was;
  undoable(sent ? `${name} ${flash ? 'first go' : 'sent'}!` : `Try ${s.cur.n + 1} on ${name}`, put1, () => { W.s = JSON.parse(before); wallSet(); drawWall(); });
  wallSet(); drawWall(); if (first) cheer(GR[maxEver()]);
}
// one quiet moment for a grade you have never sent before; it goes by itself or with a tap
function cheer(g) {
  const el = $('cheer'); el.innerHTML = `<svg viewBox="0 0 200 150" aria-hidden="true"><path class="k" d="M10 140c50-4 120 2 180-1"/><path class="k" d="M58 139C60 92 78 62 104 58s44 30 46 81"/><path class="k" d="M104 40v-13M104 40q-14-4-20-19M104 40q14-4 20-19M104 40q1 8 0 18"/><circle class="k" cx="104" cy="14" r="7"/><path class="k a" d="M62 30l-9-5M66 12l-8-9M146 30l9-5M142 12l8-9"/></svg><p>Your first ${g}.</p><small>Take a breath and enjoy it.</small>`;
  el.hidden = false; clearTimeout(cheer.t); cheer.t = setTimeout(() => { el.hidden = true; }, 4200);
}
$('cheer').onclick = () => { $('cheer').hidden = true; };
// the high point of the try you just did: tapping another number corrects it, a new try starts a new one
$('wl-far').onclick = e => { const b = e.target.closest('button'), s = W.s, p = b && db.items.find(x => x.id === s.cur.p); if (!p) return; wallTap(); const m = +b.dataset.v, hs = [...(p.highs || [])]; if (s.cur.hp) { const i = hs.findLastIndex(h => h.d === s.day && h.m === s.cur.hp); if (i >= 0) hs.splice(i, 1); }
  const off = s.cur.hp === m; s.cur.hp = off ? null : m; put({ ...p, highs: off ? hs : [...hs, { d: s.day, m }] }); wallSet(); drawWall(); };
$('wl-fell').onclick = () => wallTry(false);
$('wl-sent').onclick = e => { puff(e.currentTarget); wallTry(true); };
$('wl-next').onclick = () => { wallTap(); W.s.cur = newProb(W.s.cur.g, W.s.cur.w); wallSet(); drawWall(); };
$('wl-act').onclick = e => {
  const a = e.currentTarget.dataset.act, s = W.s, c = s.cur; if (a === 'end') return $('wl-end').onclick(); if (a === 'next') return $('wl-next').onclick();
  // name it later on Climb: a tap here must not need typing between tries
  const wl = WALL_KINDS.find(w => w[0] === c.w)?.[1], rec = { kind: 'proj', day: today(), name: `${GR[c.g]}${wl ? ' ' + wl.toLowerCase() : ''}, ${fmtD(s.day)}`, grade: c.g, w: c.w, h: c.h, tries: [{ d: s.day, n: c.n }], sent: null };
  put(rec); s.cur.p = rec.id; wallWrite(s.cur); s.cur = newProb(c.g, c.w); wallSet(); drawWall(); toast('Saved as a project. Open it on Climb to name it and add a photo.');
};
$('wl-end').onclick = () => { const s = W.s; wallMinutes(Date.now()); if (!sessOf(s.day)?.probs?.length) { W.s = null; wallSet(); location.hash = 'climb'; toast('Session closed, nothing logged'); return; } s.phase = 'done'; s.last = Date.now(); wallSet(); drawWall(); window.scrollTo(0, 0); };
function drawWallDone() {
  const s = W.s, x = sessOf(s.day); if (!x) { W.s = null; wallSet(); location.replace('#climb'); return; }
  const t = tally(x.probs || []), protein = round(live('food').filter(f => f.day === s.day).reduce((a, f) => a + f.protein, 0)), left = proTarget() - protein, top = x.hard;
  $('wl-done').innerHTML = `<div class="say"><p>${t.sent ? `${t.sent} sent, best ${GR[top]}.` : `${t.tries} tries, no sends. Those count too.`}</p></div>
    <div class="nums three"><div><span>Time</span><b>${durTxt(+x.min || 0)}</b></div><div><span>Tries</span><b>${t.tries}</b></div><div><span>First go</span><b>${t.flash}</b></div></div>
    <h2>How hard was it?</h2>${rateChips(x)}
    <h2>How do your fingers feel?</h2><div class="chips fit" id="wl-f">${[[1, 'Painful'], [2, 'Achy'], [3, 'Tight'], [4, 'Fine']].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${x.after === v}">${l}</button>`).join('')}</div>
    <p class="hint" id="wl-after">${x.after <= 2 ? 'Rest them, and see how they feel at tomorrow’s check-in. A pop, swelling or sharp pain needs a doctor or physio.' : left > 5 ? `${round(left)} g of protein still to go today.` : ''}</p>
    ${x.after <= 2 ? sorePrompt(x.after) : ''}<button type="button" class="save" id="wl-close">Done</button><button type="button" class="link ctrl" id="wl-more">Keep climbing</button>`;
}
$('wl-done').onclick = e => {
  const f = e.target.closest('#wl-f button'); if (f) { editSess({ after: +f.dataset.v }, W.s.day); drawWallDone(); return; }
  if (e.target.closest('#wl-more')) { W.s.phase = 'climb'; wallTap(); wallSet(); drawWall(); return; }
  if (e.target.closest('#wl-close')) { W.s = null; wallSet(); location.hash = 'home'; }
};
$('wl-research').innerHTML = SESSION_RESEARCH;
$('pr-focus').onclick = e => { const g = e.target.closest('[data-focus]')?.dataset.focus; if (g === 'wall!') { closeStale(); $('c-start').click(); } else if (g) location.hash = g; };

/* ================= HANG timer ================= */
const H = { on: 10, off: 180, reps: 1, sets: 5, setRest: 180 };
const PROTO = { max: [10, 180, 1, 5, 180, 'Max hangs'], easy: [10, 20, 20, 1, 20, 'Easy hangs'], rep: [7, 3, 6, 3, 180, 'Repeaters 7/3'], den: [10, 50, 1, 6, 50, 'Long rests'], cus: null };
let proto = 'max';
const showH = steppers($('h-steps'), [
  { id: 'on', label: 'Hang (s)', get: () => H.on, set: v => H.on = v, step: 1, min: 1 },
  { id: 'gap', label: 'Rest (s)', get: () => H.off, set: v => H.off = v, get step() { return H.off > 30 ? 10 : 1; }, min: 1 },
  { id: 'reps', label: 'Reps per set', get: () => H.reps, set: v => H.reps = v, step: 1, min: 1 },
  { id: 'sets', label: 'Sets', get: () => H.sets, set: v => H.sets = v, step: 1, min: 1 },
  { id: 'sr', label: 'Rest between sets (s)', get: () => H.setRest, set: v => H.setRest = v, step: 30, min: 0 },
]);
const HARDP = ['max', 'rep', 'den'];   // not offered during a gentle start
const drawProto = chips($('h-proto'), () => Object.entries(PROTO).filter(([k]) => !gentle() || !HARDP.includes(k)).map(([k, p]) => [k, p ? p[5] : 'Custom']), () => proto, v => { proto = v; const p = PROTO[v]; if (p) [H.on, H.off, H.reps, H.sets, H.setRest] = p; showH(); resetTm(); drawDose(); }, { keep: () => [...new Set(['max', 'easy', proto])], label: 'Other hangs' });
$('h-steps').addEventListener('click', () => { proto = 'cus'; drawProto(); resetTm(); drawDose(); });
function drawGentleHang() {
  const g = gentle(), why = g && noMax(); if (g && !run && HARDP.includes(proto)) { proto = 'easy'; [H.on, H.off, H.reps, H.sets, H.setRest] = PROTO.easy; showH(); resetTm(); }
  drawProto(); $('g-form').hidden = !!g; $('g-gate').hidden = !g; $('g-gate').textContent = g ? 'The strength test is a max hang too, so it waits. ' + why : '';
}
let ac = null, tick = null, wake = null;
function beep(f, d) { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.connect(g); g.connect(ac.destination); g.gain.value = .25; o.start(); o.stop(ac.currentTime + d); } catch { } }
// a beep, and a spoken word when Voice is on (Fingers screen)
function cue(word) { beep(880, .35); say(word); }
function say(word) { if (!db.me.voice || !('speechSynthesis' in window)) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(word); u.lang = 'en-GB'; u.rate = 1.05; speechSynthesis.speak(u); } catch { } }
let run = null;   // the session being timed: { steps, i, end, left (when paused), sets done }
function resetTm() { $('tm-stop').hidden = true; clearInterval(tick); tick = null; run = null; wake?.release?.().catch(() => { }); wake = null; $('tm').className = 'timer'; $('tm-ring').style.strokeDashoffset = 0; $('tm-ph').textContent = 'Hang timer'; $('tm-n').textContent = H.on; $('tm-info').textContent = `${H.on} s hangs · ${H.sets} set${H.sets === 1 ? '' : 's'}${H.reps > 1 ? ` × ${H.reps} reps` : ''}`; $('tm-go').textContent = 'Start'; $('tm-skip').hidden = true; $('tm-stop').textContent = 'Reset'; }
$('tm-go').onclick = () => {
  if (run) {   // pause and carry on from the same second
    if (run.left != null) { run.end = Date.now() + run.left; run.left = null; $('tm-go').textContent = 'Pause'; run.frame(); tick = setInterval(run.frame, 100); }
    else { run.left = Math.max(0, run.end - Date.now()); clearInterval(tick); tick = null; $('tm-go').textContent = 'Carry on'; $('tm-info').textContent = 'Paused'; }
    return;
  }
  try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { }
  navigator.wakeLock?.request('screen').then(w => { if (run) wake = w; else w.release(); }).catch(() => { });   // not waited for, so a double tap can't start two timers
  const steps = [['Get ready', 5, 0, 0]];
  for (let s = 1; s <= H.sets; s++) for (let r = 1; r <= H.reps; r++) { steps.push(['Hang', H.on, s, r]); const last = r === H.reps; if (!(last && s === H.sets)) steps.push([last ? 'Rest between sets' : 'Rest', last ? H.setRest : H.off, s, r]); }
  const T = run = { steps, i: 0, end: Date.now() + steps[0][1] * 1000, left: null, done: 0 }; let lastShown = -1;
  $('tm-go').textContent = 'Pause'; $('tm-skip').hidden = $('tm-stop').hidden = false;
  const frame = T.frame = () => {
    const left = Math.ceil((T.end - Date.now()) / 1000);
    if (left <= 0) {
      if (steps[T.i][0] === 'Hang') { T.done++; $('tm-stop').textContent = 'Finish here'; }
      T.i++; if (T.i >= steps.length) { beep(880, .7); say('Done'); saveHangs(H.sets, steps); return; }
      T.end = Date.now() + steps[T.i][1] * 1000; beep(steps[T.i][0] === 'Hang' ? 990 : 440, .35); say(steps[T.i][0] === 'Hang' ? 'Hang' : 'Rest'); lastShown = -1; return frame();
    }
    if (left !== lastShown) { if (left <= 3) beep(660, .08); lastShown = left; }
    const [ph, , s, r] = steps[T.i];
    $('tm').className = 'timer' + (ph === 'Hang' ? ' work' : ''); $('tm-ph').textContent = ph; $('tm-n').textContent = left;
    $('tm-ring').style.strokeDashoffset = 1 - Math.max(0, T.end - Date.now()) / (steps[T.i][1] * 1000);
    $('tm-info').textContent = s ? `Set ${s} of ${H.sets} · rep ${r} of ${H.reps}` : 'Get on the board';
  };
  frame(); tick = setInterval(frame, 100);
};
// save the session so it counts towards finger load; you rate how hard it was
function saveHangs(sets, steps) {
  resetTm(); $('tm-ph').textContent = 'Done'; $('tm-n').textContent = '✓';
  const rec = { kind: 'hangs', day: today(), name: PROTO[proto]?.[5] || 'Custom', easy: proto === 'easy', on: H.on, off: H.off, reps: H.reps, sets, setRest: H.setRest, min: Math.max(1, Math.round(steps.reduce((a, x) => a + x[1], 0) / 60)), rpe: null };
  put(rec); $('tm-info').innerHTML = `Saved. How hard was it?${rateChips(rec)}`;
}
// on to the next hang or rest without waiting
$('tm-skip').onclick = () => { if (!run) return; if (run.left != null) $('tm-go').click(); if (run.steps[run.i][0] === 'Hang') run.done--; run.end = Date.now(); run.frame(); };
// stopping early keeps the hangs you did, as long as there was at least one
$('tm-stop').onclick = () => { const r = run; if (r?.done > 0) { const s = Math.max(1, Math.ceil(r.done / H.reps)); saveHangs(s, r.steps.slice(0, r.i + 1)); } else resetTm(); };
resetTm();

/* ================= HANG test ================= */
const G = { edge: 20, grip: 'Half crimp', hand: 'Two hands', time: 7, add: 0 };
chips($('g-edge'), [10, 15, 18, 20, 25].map(x => [x, x + ' mm']), () => G.edge, v => G.edge = +v);
chips($('g-grip'), ['Half crimp', 'Open hand', 'Full crimp', 'Front 3'].map(x => [x, x]), () => G.grip, v => G.grip = v);
chips($('g-hand'), ['Two hands', 'Left', 'Right'].map(x => [x, x]), () => G.hand, v => G.hand = v);
const bw = () => +db.me.bw || 0;
const showG = steppers($('g-steps'), [
  { id: 'gt', label: 'Hang time (s)', get: () => G.time, set: v => G.time = v, step: 1, min: 3 },
  { id: 'ga', label: 'Added weight (kg)', get: () => G.add, set: v => G.add = v, step: 2.5, fmt: v => (v > 0 ? '+' : '') + v },
  { id: 'gb', label: 'Bodyweight (kg)', get: () => bw() || 0, set: v => { db.me.bw = v; }, step: 0.5, min: 0 },
]);
const pct = hangPct;
// under the timer: the weight for max hangs, or how to do easy hangs
function drawDose() {
  const l = proto === 'max' ? maxHangLoad(live('hang'), bw(), today()) : null;
  $('h-dose').textContent = (gentle() ? `Max hangs open on ${fmtD(gentle().until)}. ` : '') + (proto === 'max' ? (l ? loadLine(l) : 'Do the strength test below and Send will tell you what weight to use.')
    : proto === 'easy' ? 'Keep your feet on the floor and pull until you feel only a light strain in your forearms. Half crimp or open hand. Leave 6 h or more between this and climbing.' : '');
}
function showPct() { $('g-pct').textContent = bw() ? `${round((bw() + G.add) / bw() * 100)}% of bodyweight` : 'Set your bodyweight to see %'; }
$('g-steps').addEventListener('click', showPct);
$('g-save').onclick = () => {
  if (!bw()) { toast('Set your bodyweight first'); return; }
  setMe({ bw: bw() });
  put({ kind: 'hang', day: today(), edge: G.edge, grip: G.grip, hand: G.hand, time: G.time, add: G.add, bw: bw() }); toast('Test saved');
};
function drawHang() {
  $('g-read').innerHTML = readTest(live('hang'), { best: maxGrade(live('climb'), today(), dayAdd), goal: db.me.goal ?? null, today: today() }).map(l => `<li>${esc(l)}</li>`).join('');
  drawDose();
  const svg = $('g-chart'), W = svg.clientWidth || 340, H2 = 170, p = 40;
  const all = live('hang');
  let pts = all.filter(x => x.edge === G.edge && x.grip === G.grip && x.hand === G.hand), cap = `${G.edge} mm, ${G.grip.toLowerCase()}, ${G.hand.toLowerCase()}.`;
  pts = pts.sort((a, b) => a.day.localeCompare(b.day));
  if (!pts.length) { svg.innerHTML = `<text x="${W / 2}" y="85" text-anchor="middle">No tests yet for ${esc(cap)}</text>`; $('g-cap').textContent = 'The chart follows the edge, grip and hands picked above.'; return; }
  const ys = pts.map(pct), lo = Math.floor(Math.min(...ys) / 10) * 10 - 10, hi = Math.ceil(Math.max(...ys) / 10) * 10 + 10;
  const X = i => pts.length === 1 ? W / 2 : p + i * (W - p - 16) / (pts.length - 1), Y = v => H2 - 26 - (v - lo) / (hi - lo) * (H2 - 44);
  let g = ''; for (let v = lo; v <= hi; v += 10) g += `<line x1="${p}" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-dasharray="2 4"/><text x="0" y="${Y(v) + 4}">${v}%</text>`;
  g += `<polyline fill="none" stroke="var(--ac)" stroke-width="1.8" stroke-linejoin="round" points="${pts.map((x, i) => X(i) + ',' + Y(ys[i])).join(' ')}"/>` + pts.map((x, i) => `<circle cx="${X(i)}" cy="${Y(ys[i])}" r="3.5" fill="var(--paper)" stroke="var(--ac)" stroke-width="1.5"/>`).join('');
  g += `<text x="${p}" y="${H2 - 6}">${esc(fmtD(pts[0].day))}</text><text x="${W - 8}" y="${H2 - 6}" text-anchor="end">${esc(fmtD(pts.at(-1).day))}</text>`;
  svg.innerHTML = g; $('g-cap').textContent = `${cap} Latest ${round(ys.at(-1))}%, best ${round(Math.max(...ys))}%.${new Set(pts.map(x => x.time)).size > 1 ? ' Hang times differ between these tests, so compare them with care.' : ''}`;
}
$('g-research').innerHTML = HANG_RESEARCH;
const ro = new ResizeObserver(drawHang); ro.observe($('g-chart'));
document.querySelectorAll('#g-edge,#g-grip,#g-hand').forEach(el => el.addEventListener('click', drawHang));

/* ================= TRAIN ================= */
const O = { day: today(), focus: '', min: 60, rpe: 6, rows: [], at: null, time: null, note: '' };   // at: 'gym' | 'home', null = work it out
const TPL = {
  'Pulling': [['Weighted pull-up', 4, 4, ''], ['Lock-off 90° (s)', 3, 5, ''], ['Inverted row', 3, 8, ''], ['Front lever tuck (s)', 4, 8, '']],
  'Push / antagonist': [['Push-up', 3, 12, ''], ['Overhead press', 3, 8, ''], ['Dips', 3, 8, ''], ['Reverse wrist curl', 2, 15, '']],
  'Core': [['Hanging leg raise', 3, 8, ''], ['Hollow hold (s)', 3, 30, ''], ['Side plank (s)', 3, 30, ''], ['Ab wheel', 3, 8, '']],
  'Legs & mobility': [['Goblet squat', 3, 8, ''], ['Frog stretch (s)', 2, 60, ''], ['Pancake stretch (s)', 2, 60, ''], ['Pistol squat progression', 3, 5, '']],
  'Shoulders': [['Band external rotation', 3, 15, ''], ['Scapular pull-up', 3, 8, ''], ['Y-T-W raise', 2, 10, ''], ['Face pull', 3, 12, '']],
  'Cardio': [['Easy run or cycle (min)', 1, 30, '']],
};
const oWhen = chips($('o-when'), whenOpts, () => O.day, v => O.day = v, fewDays(() => O.day));
// Starts from what you did last time in this session, so you only change what is different today.
// At home the session is built from the gear you ticked and the time you have (hometrain.js); 'fit' on the record says which gear and time it was for
let drawTpl;
const atHome = () => (O.at ?? (onlyHome() ? 'home' : trainsHome() ? live('train').sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd)[0]?.at || 'gym' : 'gym')) === 'home';
const homeTime = () => O.time ?? db.me.sessMin ?? 30, homeFit = () => [...(db.me.gear || [])].sort().join(',') + '|' + homeTime();
function pickHome(v) {
  const past = live('train').filter(x => x.at === 'home' && x.rows?.length).sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd), same = past.find(x => x.focus === v && x.fit === homeFit()), last = {};
  for (const x of past) for (const r of x.rows) last[r[0]] ??= r;
  const best = bestNow(), s = buildHome({ focus: v, gear: db.me.gear || [], min: homeTime(), easy: !!gentle() || best == null || best <= 2, last });
  O.focus = v; O.from = same?.day || null; O.rows = (same?.rows || s.rows).map(r => [...r]); O.min = same ? homeTime() : TIMES.map(t => t[0]).sort((a, b) => Math.abs(a - s.mins) - Math.abs(b - s.mins))[0];
  O.note = `${same ? '' : `About ${s.mins} min with rests. `}${v === 'Cardio' ? '' : `Start with ${homeTime() <= 10 ? 'a minute' : '3 minutes'} of arm circles and easy squats. Rest about a minute between sets. `}${s.note}`.trim();
  drawRows(); drawTpl?.(); oMin();
}
function pickTpl(v) {
  if (atHome()) return pickHome(v); O.note = '';
  const last = live('train').filter(x => x.focus === v && x.rows?.length).sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd)[0];
  O.focus = v; O.from = last?.day || null; O.rows = (last?.rows || TPL[v]).map(r => [...r]); drawRows(); drawTpl?.();
}
drawTpl = chips($('o-tpl'), Object.keys(TPL).map(k => [k, focusName(k)]), () => O.focus, pickTpl);
const oMin = chips($('o-min'), () => atHome() ? TIMES : minOpts.slice(0, 5), () => O.min, v => O.min = +v);
const again = () => { if (O.focus && O.rows.length) pickTpl(O.focus); };   // a different place, time or gear: build the session again
const oAt = chips($('o-at'), [['gym', 'At the gym'], ['home', 'At home']], () => atHome() ? 'home' : 'gym', v => { if (v === (atHome() ? 'home' : 'gym')) return; O.at = v; O.min = v === 'home' ? homeTime() : 60; oMin(); drawHome(); again(); });
const oTime = chips($('o-time'), TIMES, homeTime, v => { O.time = +v; O.min = +v; oMin(); again(); });
const oGear = ticks($('o-gear'), GEAR, () => db.me.gear, v => { gearOpen = true; setMe({ gear: v }); again(); });
let gearOpen = false;
$('o-with').onclick = e => { if (!e.target.closest('button')) return; gearOpen = !gearOpen; drawHome(); };
function drawHome() {
  const on = atHome(), ask = !db.me.gear, open = ask || gearOpen; $('o-home').hidden = !on; oAt(); if (!on) return; oTime(); oGear();
  $('o-gearf').hidden = !open; $('o-with').innerHTML = open ? ask ? '' : '<button type="button" class="link">Done</button>' : `Using ${esc(gearText(db.me.gear))}. <button type="button" class="link">Change</button>`; $('o-with').hidden = ask;
}
chips($('o-rpe'), RATE, () => nearRate(O.rpe), v => O.rpe = +v);
// 'Side plank (s)' is counted in seconds: say so next to the number, not in the name
const repUnit = n => /\((s|min)\)\s*$/.exec(n || '')?.[1] || '', exTxt = r => `${String(r[0]).replace(/\s*\((s|min)\)\s*$/, '')} ${r[1]}×${r[2]}${repUnit(r[0]) ? ' ' + repUnit(r[0]) : ''}${r[3] ? ' +' + r[3] + ' kg' : ''}`;
function drawRows() {
  $('o-fin').hidden = !O.rows.length;
  $('o-rows').innerHTML = O.rows.length ? O.rows.map((r, i) => `<div class="ex"><input data-r="${i}" data-c="0" value="${esc(r[0])}" placeholder="Exercise" aria-label="Exercise" autocomplete="off"><button type="button" class="x" data-del="${i}" aria-label="Remove ${esc(r[0] || 'exercise')}">${XI}</button><div class="exn"><label><input data-r="${i}" data-c="1" value="${esc(r[1])}" inputmode="numeric">sets</label><label><input data-r="${i}" data-c="2" value="${esc(r[2])}" inputmode="numeric">${repUnit(r[0]) || 'reps'}</label><label><input data-r="${i}" data-c="3" value="${esc(r[3])}" placeholder="0" inputmode="decimal">+ kg</label></div>${atHome() && howTo(r[0]) ? `<p class="how">${esc(howTo(r[0]))}</p>` : ''}</div>`).join('') + (O.note ? `<p class="hint">${esc(O.note)}</p>` : '') + (O.from ? `<p class="hint">Filled in from ${esc(fmtD(O.from))}. Change what is different today.</p>` : '') : '<p class="hint">Pick one above to fill in the exercises, or add your own.</p>';
}
$('o-rows').oninput = e => { const t = e.target; if (t.dataset.r != null) O.rows[t.dataset.r][t.dataset.c] = t.value; };
$('o-rows').onclick = e => { const b = e.target.closest('[data-del]'); if (b) { O.rows.splice(+b.dataset.del, 1); drawRows(); } };
$('o-add').onclick = () => { O.rows.push(['', 3, 8, '']); drawRows(); $('o-rows').querySelector(`[data-r="${O.rows.length - 1}"]`)?.focus(); };
drawRows();
$('o-save').onclick = () => {
  const rows = O.rows.filter(r => String(r[0]).trim());
  if (!rows.length) { toast('Add at least one exercise'); return; }
  put({ kind: 'train', day: O.day, focus: O.focus || 'Other', min: O.min, rpe: O.rpe, rows, ...(atHome() ? { at: 'home', fit: homeFit() } : trainsHome() ? { at: 'gym' } : {}) }); O.rows = []; O.focus = ''; O.from = null; O.note = ''; drawRows(); drawTpl(); toast('Session saved'); location.hash = 'home';
};

/* ================= FOOD ================= */
let FOODS = [], FOODMAP = new Map();
// Two cited tables (app/foodsearch.js): FCTB 2013 (Bangladesh, mostly raw ingredients) and USDA FNDDS (foods as eaten, cooked dishes).
// Read the first time something needs them (the Food screen, a meal photo, your portions), not at every start.
let foodsP = null;
const loadFoods = () => foodsP ||= Promise.all(['data/fctb.json', 'data/usda.json'].map(u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null))).then(([fctb, usda]) => {
  if (!fctb || !usda) foodsP = null;   // tried again the next time Food needs it
  if (!fctb && !usda) { $('f-res').innerHTML = $('f-q').value.length > 1 ? '<li class="hint">The food list could not load. Check your connection and type again.</li>' : ''; toast('The food list could not load'); return; }
  FOODS = buildFoods(fctb, usda); FOODMAP = new Map(FOODS.map(f => [f.code, f])); if (window.__sendUp) render();
  if ($('f-q').value.length > 1 && $('f-pick').hidden) $('f-q').oninput(); if ($('d-q').value.length > 1) $('d-q').oninput();
});
// How often each food was logged in the last 60 days, so your usual foods rank first.
function usedCounts() { const since = dayAdd(today(), -60), n = {}; for (const x of live('food')) if (x.day >= since) { if (x.key) n[x.key] = (n[x.key] || 0) + 1; for (const p of x.parts || []) n[p.code] = (n[p.code] || 0) + 1; } return n; }
const searchFoods = q => findFoods(q, FOODS, { mine: live('dish'), used: usedCounts(), rawCodes: RAW_TO_COOKED });
const kcalTxt = f => `${round(f.kcal)} kcal · ${round(f.protein, 1)} g protein · ${round(f.carb, 1)} g carbs · ${round(f.fat, 1)} g fat`;
function resultsHtml(list) { return list.map((f, i) => `<li data-i="${i}"><div role="button" tabindex="0"><b>${esc(f.en)}</b>${f.tab ? ` <span class="ftab">${esc(f.tab)}</span>` : ''}<small>${esc(f.bn)}${f.bn ? ' · ' : ''}${round(f.kcal)} kcal · ${round(f.protein, 1)} g protein ${f.per100 === false ? 'a plate' : 'per 100 g'}</small></div></li>`).join(''); }
let fRes = [], pick = null;
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 19 ? 'Snack' : 'Dinner'; };
const F = { g: 100, meal: mealNow(), day: today() };
const fWhen = chips($('f-when'), whenOpts, () => F.day, v => { F.day = v; render(); }, fewDays(() => F.day));
$('f-q').oninput = () => { if (!foodsP) loadFoods(); if (!FOODS.length) { $('f-res').innerHTML = $('f-q').value.length > 1 ? '<li class="hint">Loading the food list…</li>' : ''; return; } fRes = searchFoods($('f-q').value); $('f-res').innerHTML = resultsHtml(fRes) || ($('f-q').value.length > 1 ? '<li class="hint">Nothing found. Try the English name, or take a photo.</li>' : ''); };
$('f-res').onclick = e => { const li = e.target.closest('li[data-i]'); if (!li) return; pick = fRes[li.dataset.i]; openPick(); };
// Saved servings: records {kind:'serving', key, name, label, g}. key = food code (FCTB, or 'U'+USDA food code), or 'dish:'+id for my dishes (g = plates).
const keyOf = f => f.per100 === false ? 'dish:' + f.id : f.code;
const unitTxt = (v, plate) => plate ? (v == 0.5 ? '½ plate' : v + (v == 1 ? ' plate' : ' plates')) : round(v) + ' g';
const servOf = key => live('serving').filter(x => x.key === key).sort((a, b) => b.upd - a.upd);
const lastOf = key => live('food').filter(x => x.key === key && x.gq > 0).sort((a, b) => b.upd - a.upd)[0];
function gOpts() {
  const plate = pick?.per100 === false, key = keyOf(pick), seen = new Set(), out = [];
  const add = (v, l) => { if (seen.has(+v)) return; seen.add(+v); out.push([v, l]); };
  for (const s of servOf(key)) add(s.g, `${s.label} · ${unitTxt(s.g, plate)}`);
  const last = lastOf(key); if (last) add(last.gq, 'Last time · ' + unitTxt(last.gq, plate));
  if (!plate && pick.pg) { add(pick.pg, `${pick.pl} · ${round(pick.pg)} g`); add(round(pick.pg * 2), `2 × ${pick.pl} · ${round(pick.pg * 2)} g`); }
  (plate ? [[0.5, '½ plate'], [1, '1 plate'], [1.5, '1½'], [2, '2 plates']] : [30, 50, 100, 150, 200, 250, 300, 400].map(v => [v, v + ' g'])).forEach(([v, l]) => add(v, l));
  return out;
}
let drawG;
// edit: a logged entry whose amount is being changed
let editing = null;
function openPick(edit = null) {
  editing = edit;
  const plate = pick.per100 === false, key = keyOf(pick);
  F.g = servOf(key)[0]?.g ?? lastOf(key)?.gq ?? (plate ? 1 : pick.pg || 100);
  $('f-name').textContent = pick.en; $('f-per').textContent = (plate ? 'One plate: ' : 'Per 100 g: ') + kcalTxt(pick) + (pick.src ? ' · ' + pick.src : '');
  if (RAW_TO_COOKED[pick.code]) $('f-per').textContent += ' · This is dry raw grain, about 3× the calories of cooked. For cooked rice or dal pick a "boiled" one.';
  $('f-unit').textContent = plate ? 'plates' : 'g'; $('f-keepbox').hidden = true;
  drawG = chips($('f-g'), gOpts(), () => F.g, v => { F.g = +v; $('f-gin').value = F.g; calcPick(); });
  if (edit) F.g = edit.gq; drawG();
  $('f-gin').value = F.g; $('f-add').textContent = edit ? 'Save change' : 'Add';
  $('f-pick').hidden = false; $('f-res').innerHTML = ''; calcPick(); $('f-pick').scrollIntoView({ block: 'nearest' });
}
$('f-gin').oninput = () => { const v = parseFloat($('f-gin').value.replace(',', '.')); if (v > 0 && v <= 3000) { F.g = v; drawG(); calcPick(); } };
$('f-keep').onclick = () => { $('f-keepbox').hidden = false; $('f-klabel').value = servOf(keyOf(pick)).length ? '' : 'My serving'; $('f-klabel').focus(); };
$('f-ksave').onclick = () => {
  const label = $('f-klabel').value.trim() || 'My serving', key = keyOf(pick);
  const old = servOf(key).find(s => s.label.toLowerCase() === label.toLowerCase());
  put({ ...(old || {}), kind: 'serving', day: null, key, name: pick.en, label, g: F.g });
  $('f-keepbox').hidden = true; drawG = chips($('f-g'), gOpts(), () => F.g, v => { F.g = +v; $('f-gin').value = F.g; calcPick(); }); toast('Serving saved');
};
const scaleOf = () => pick.per100 === false ? F.g : F.g / 100;
function calcPick() { const s = scaleOf(); $('f-calc').textContent = `${round(pick.kcal * s)} kcal · ${round(pick.protein * s, 1)} g protein`; }
const fMeal = chips($('f-meal'), ['Breakfast', 'Lunch', 'Snack', 'Dinner'].map(x => [x, x]), () => F.meal, v => { F.meal = v; render(); });
$('f-add').onclick = () => {
  const s = scaleOf();
  const rec = { ...(editing || { kind: 'food', day: F.day, meal: F.meal }), name: pick.en, key: keyOf(pick), gq: F.g, amount: unitTxt(F.g, pick.per100 === false), kcal: pick.kcal * s, protein: pick.protein * s, carb: pick.carb * s, fat: pick.fat * s, src: pick.src || 'my dish' }, msg = editing ? 'Changed' : `${shortName(pick.en)} added`;
  $('f-pick').hidden = true; $('f-q').value = ''; pick = editing = null; undoable(msg, () => put(rec)); window.scrollTo({ top: 0 });
};
$('f-x').onclick = () => { $('f-pick').hidden = true; pick = editing = null; if ($('f-q').value) $('f-q').oninput(); };
// tap a logged food to change how much you had
$('l-food').onclick = e => {
  const x = db.items.find(i => i.id === e.target.closest('[data-edit]')?.dataset.edit); if (!x) return;
  if (x.parts) { scan = { items: [{ name: x.name, bn: '', eat: x.eat ?? 1, parts: x.parts.filter(p => byCode(p.code)).map(p => ({ ...p })) }], edit: x, edited: x.edited };
    $('f-pick').hidden = true; $('f-scan').hidden = false; $('f-img').parentNode.hidden = true; $('f-scanline').hidden = true; $('f-scanst').textContent = 'Change the grams or how much you ate.'; $('f-scanadd').textContent = 'Save change'; drawScan(); $('f-scan').scrollIntoView({ block: 'nearest' }); return; }
  const f = foodOf(x.key); if (f) { pick = f; openPick(x); }
};

/* ---------- food help: protein target, what to eat to reach it, recent foods, repeat a meal ---------- */
// Protein target: your own g/kg from Settings, or 1.6 g/kg, the middle of the 1.4–2.0 g/kg range in the
// International Society of Sports Nutrition position stand (Jäger et al. 2017, doi:10.1186/s12970-017-0177-8).
const proTarget = () => db.me.bw ? round(db.me.bw * (+db.me.pk || 1.6)) : 0;
// Everyday protein foods from the food table, with a usual portion (the portions are Send's own guesses; nutrients are FCTB 2013).
const STAPLES = [['11_0005', 50, '1 boiled egg'], ['02_0015', 200, '1 bowl of dal'], ['09_0023', 100, '1 piece of rui/katla (raw weight)'], ['10_0006', 100, 'chicken breast (raw weight)'],
  ['09_0068', 100, 'tilapia (raw weight)'], ['10_0002', 100, 'lean beef (raw weight)'], ['12_0003', 150, '1 cup of doi'], ['12_0002', 50, 'paneer']];
function foodIdeas(gap, kcalLeft) {
  const since = dayAdd(today(), -30), mine = {};
  for (const x of live('food')) if (x.day >= since && x.key && !String(x.key).startsWith('dish:') && x.gq > 0 && byCode(x.key)) (mine[x.key] ||= []).push(x.gq);
  const cands = [];
  for (const [code, gs] of Object.entries(mine)) if (gs.length >= 2) { const g = gs.sort((a, b) => a - b)[gs.length >> 1]; cands.push({ f: byCode(code), g, label: `your usual ${round(g)} g`, mine: true }); }
  for (const [code, g, label] of STAPLES) { const f = byCode(code); if (f && !cands.some(c => c.f.code === code)) cands.push({ f, g, label, mine: false }); }
  for (const c of cands) { c.p = c.f.protein * c.g / 100; c.k = c.f.kcal * c.g / 100; c.score = c.p / Math.max(20, c.k) * (c.mine ? 1.3 : 1); }
  const pool = cands.filter(c => c.p >= 5).sort((a, b) => b.score - a.score), out = [];
  let left = gap, kl = kcalLeft;
  for (const c of pool) { if (left <= 2 || out.length >= 3) break; if (kl != null && c.k > kl + 50) continue; if (out.some(o => o.f.code.slice(0, 2) === c.f.code.slice(0, 2))) continue; out.push(c); left -= c.p; if (kl != null) kl -= c.k; }
  return { out, left };
}
// "Fish (Catla, Mrigal, Rohu), raw" -> "Fish": the part before the first comma, without a bracket cut in half
const shortName = n => { const h = String(n).split(',')[0]; return h.includes('(') && !h.includes(')') ? h.split('(')[0].trim() : h; };
let ideas = [];
function drawFoodHelp(tot, pt, kt) {
  const box = $('f-help'); if (!box) return;
  let html = ''; box.hidden = F.day !== today();
  if (!FOODS.length) { box.innerHTML = ''; return; }
  if (!db.me.bw) html = `<p class="hint">With your bodyweight, Send can show your protein target and what to eat to reach it.</p><button type="button" class="link" data-go="set">Add your bodyweight</button>`;
  else {
    const gap = pt - tot.p;
    if (gap <= 3) html = `<p class="fh-done">Protein done for today: ${round(tot.p)} of ${pt} g.</p>`;
    else {
      const { out, left } = foodIdeas(gap, kt ? kt - tot.k : null); ideas = out;
      html = `<h4>${round(gap)} g protein to go</h4>` + (out.length ? `<ul class="list fh">${out.map((c, i) => `<li><div><b>${esc(c.mine ? shortName(c.f.en) : c.label[0].toUpperCase() + c.label.slice(1))}${c.mine ? ' <span class="tag">you eat this</span>' : ''}</b><small>${esc(c.mine ? c.label : round(c.g) + ' g')} · ${round(c.p)} g protein · ${round(c.k)} kcal</small></div><button class="ghost small" data-idea="${i}" type="button">Add</button></li>`).join('')}</ul>${left > 2 ? `<p class="hint">That still leaves about ${round(left)} g.</p>` : ''}` : '<p class="hint">No suggestion fits what is left of your calories today.</p>');
    }
    html += `<p class="hint">Target: ${db.me.bw} kg × ${+db.me.pk || 1.6} g${db.me.pk ? ', your setting' : ''}. Portions are rough.</p>`;
  }
  box.innerHTML = html;
  // recent foods and "same as yesterday"
  const seen = new Set(), rec = [];
  for (const x of live('food').sort((a, b) => b.upd - a.upd)) { if (!x.key || seen.has(x.key)) continue; seen.add(x.key); const f = String(x.key).startsWith('dish:') ? live('dish').find(d => 'dish:' + d.id === x.key) : byCode(x.key); if (f) rec.push({ x, f }); if (rec.length >= 8) break; }
  recent = rec;
  const y = dayAdd(F.day, -1), yMeal = live('food').filter(x => x.day === y && x.meal === F.meal);
  $('f-recent').innerHTML = (yMeal.length ? `<button type="button" class="ghost small" id="f-again">Same ${esc(F.meal.toLowerCase())} as ${F.day === today() ? 'yesterday' : 'the day before'} (${yMeal.length} item${yMeal.length > 1 ? 's' : ''}, ${round(yMeal.reduce((a, x) => a + x.kcal, 0))} kcal)</button>` : '') +
    (rec.length ? `<div class="chips recent">${rec.map((r, i) => `<button type="button" data-rec="${i}">${esc(shortName(r.f.en || r.f.name))} · ${esc(r.x.amount || '')}</button>`).join('')}</div>` : '');
}
let recent = [];
const foodOf = key => { if (!String(key).startsWith('dish:')) return byCode(key); const d = live('dish').find(d => 'dish:' + d.id === key); return d && { ...d, en: d.name, bn: 'my dish', per100: false }; };
$('f-help').onclick = e => { const b = e.target.closest('[data-idea]'); if (!b) return; const c = ideas[+b.dataset.idea]; if (!c) return; const s = c.g / 100;
  undoable('Added: ' + c.label, () => put({ kind: 'food', day: F.day, meal: F.meal, name: c.f.en, key: c.f.code, gq: c.g, amount: unitTxt(c.g, false), kcal: c.f.kcal * s, protein: c.f.protein * s, carb: c.f.carb * s, fat: c.f.fat * s, src: c.f.src })); };
$('f-recent').onclick = e => {
  if (e.target.closest('#f-again')) { const y = dayAdd(F.day, -1), items = live('food').filter(x => x.day === y && x.meal === F.meal); eatAgain(items, F.day, F.meal); return; }
  const b = e.target.closest('[data-rec]'); if (!b) return; const r = recent[+b.dataset.rec]; if (!r) return;
  pick = foodOf(r.x.key); openPick();
};

/* ---------- Home: meals you have had before, in one tap ---------- */
function eatAgain(items, day, meal) { undoable(items.length === 1 ? shortName(items[0].name) + ' added' : `Added ${items.length} items`, () => { for (const x of items) { const { id, upd, dirty, ...rest } = x; put({ ...rest, day, meal }); } }); }
let quick = [];
function drawEat() {
  const t = today(), meal = mealNow(), since = dayAdd(t, -60), all = live('food'), had = all.filter(x => x.day === t), same = x => x.key || x.name, n = {};
  const y = all.filter(x => x.day === dayAdd(t, -1) && x.meal === meal && !had.some(h => same(h) === same(x)));
  for (const x of all) if (x.day >= since && x.day < t && x.meal === meal) { const o = n[same(x)] ||= { days: new Set(), x }; o.days.add(x.day); if (x.upd > o.x.upd) o.x = x; }
  const usual = Object.values(n).filter(o => o.days.size >= 3 && !had.some(h => same(h) === same(o.x))).sort((a, b) => b.days.size - a.days.size).slice(0, 4).map(o => o.x);
  quick = [...(y.length > 1 ? [{ items: y, l: `Same ${meal.toLowerCase()} as yesterday`, s: y.map(x => shortName(x.name)).join(', ') }] : []), ...usual.map(x => ({ items: [x], l: shortName(x.name), s: x.amount }))];
  $('h-eat').innerHTML = quick.map((q, i) => `<button type="button" data-eat="${i}"><b>${esc(q.l)}</b><small>${esc(q.s || '')}</small></button>`).join('') + `<button type="button" id="h-photo"><b>${aiOn() ? 'Meal photo' : 'Add a meal'}</b><small>${aiOn() ? 'Send reads the plate' : 'search a food'}</small></button>`;
}
$('h-eat').onclick = e => {
  const q = quick[e.target.closest('[data-eat]')?.dataset.eat]; if (q) { eatAgain(q.items, today(), mealNow()); return; }
  if (e.target.closest('#h-photo')) { location.hash = 'food'; if (aiOn()) $('f-photo').click(); }
};

/* ---------- Say it: type or dictate what you did. It is saved at once and shown, with Undo (say.js reads the words) ---------- */
let heard = null;   // { text, out, feel, lost, back } while the card is open
const foodFor = q => {
  const used = usedCounts(), f = pickFood(q, Object.keys(used).sort((a, b) => used[b] - used[a]).map(foodOf), searchFoods); if (!f) return null;
  const s = STAPLES.find(x => x[0] === f.code); return { f, g: f.per100 === false ? 1 : s && /egg/.test(q) ? s[1] : lastOf(keyOf(f))?.gq ?? s?.[1] ?? f.pg ?? 100 };
};
async function tell(text) {
  if (!text.trim()) return; if (!FOODS.length) await loadFoods();
  const h = hear(text, { max: GR.length - 1, projects: openProj(), food: foodFor });
  if (h.go) { if (h.go === 'start') { closeStale(); $('c-start').click(); } else location.hash = h.go; return; }
  heard = { text, ...h }; keepHeard(); if (heard.back) $('h-tell').value = '';
}
// saves what was heard. Changing an amount or leaving a line out takes the last save back and saves again.
function keepHeard() {
  heard.back?.(); heard.back = null; const { out, feel } = heard, t = today(), felt = Object.keys(feel).length > 0;
  if (felt || out.length) heard.back = tracked(() => {
    if (felt) { Object.keys(CK).forEach(k => delete CK[k]); for (const [k] of ITEMS) if (feel[k]) CK[k] = feel[k]; saveCheck(true); }
    const x = sessOf(t), sends = [...(x?.sends || [])], probs = [...(x?.probs || [])]; let climb = false, min = null;
    for (const o of out) {
      if (o.k === 'sent') { for (let i = 0; i < o.n; i++) { sends.push(o.g); probs.push({ ...newProb(o.g), n: 1, s: 1 }); } climb = true; }
      if (o.k === 'fell') { probs.push({ ...newProb(o.g), n: o.n }); climb = true; }
      if (o.k === 'climb') climb = true; if (o.k === 'min') { climb = true; min = o.min; }
      if (o.k === 'proj') { const p = db.items.find(i => i.id === o.id); put({ ...p, tries: addTry(p, o.n), ...(o.sent ? { sent: t } : {}) }); if (o.sent) sends.push(o.g); probs.push({ ...newProb(o.g, p.w, p.h), n: o.n, s: +o.sent, p: p.id }); climb = true; }
      if (o.k === 'train') put({ kind: 'train', day: t, focus: o.focus, min: o.min, rpe: 5, rows: [] });
      if (o.k === 'food') { const plate = o.f.per100 === false, s = plate ? o.g : o.g / 100; put({ kind: 'food', day: t, meal: mealNow(), name: o.f.en, key: keyOf(o.f), gq: o.g, amount: unitTxt(o.g, plate), kcal: o.f.kcal * s, protein: o.f.protein * s, carb: o.f.carb * s, fat: o.f.fat * s, src: o.f.src || 'my dish' }); }
    }
    if (climb) editSess({ sends, probs, hard: sends.length ? Math.max(...sends) : null, ...(min ? { min } : {}) }, t);
  }, felt);
  drawHeard();
}
const LINE = { sent: x => [`${x.n > 1 ? x.n + ' × ' : ''}${GR[x.g]} sent`, x.flash ? 'first go' : 'climbing'], fell: x => [`${x.n} ${x.n === 1 ? 'try' : 'tries'} on ${GR[x.g]}`, 'no send yet'], proj: x => [x.sent ? x.name + ' sent' : x.name, x.sent ? GR[x.g] : `${x.n} ${x.n === 1 ? 'try' : 'tries'}`], min: x => [durTxt(x.min), 'climbing time'], climb: () => ['A climbing session', 'no sends named'], train: x => [focusName(x.focus), `${x.min} min${x.guess ? ', a guess' : ''}`], food: x => [shortName(x.f.en), x.f.en] };
function drawHeard() {
  const el = $('h-heard'); el.hidden = !heard; if (!heard) { el.innerHTML = ''; return; }
  const { text, out, feel, lost, back } = heard, fs = Object.keys(feel), x = i => `<button type="button" class="x" data-hx="${i}" aria-label="Leave this out">${XI}</button>`;
  const rows = [...(fs.length ? [`<li><div><b>${esc(feel.usual && fs.length === 1 ? 'Feeling as usual' : ITEMS.filter(([k]) => feel[k]).map(([k, l, w]) => `${l}: ${w[feel[k] - 1].toLowerCase()}`).join(', '))}</b><small>your check-in, the rest as usual</small></div>${x('feel')}</li>`] : []),
    ...out.map((o, i) => { const [a, b] = LINE[o.k](o); return `<li><div><b>${esc(a)}</b><small>${esc(b)}</small></div>${o.k === 'food' ? `<label class="hg"><input inputmode="decimal" data-hg="${i}" value="${round(o.g, 1)}" aria-label="Amount of ${esc(shortName(o.f.en))}">${o.f.per100 === false ? 'plate' : 'g'}</label>` : ''}${x(i)}</li>`; })];
  el.innerHTML = `<div class="hrow"><h2>${rows.length ? 'Saved' : back === null && (lost.length || !text) ? 'I didn’t catch that' : 'Nothing saved'}</h2>${rows.length ? '<button type="button" class="link" id="hd-undo">Undo</button>' : ''}<button type="button" class="x" id="hd-x" aria-label="Close">${XI}</button></div>
    ${rows.length ? `<ul class="list">${rows.join('')}</ul>` : ''}${out.some(o => o.k === 'food' && o.guess) ? '<p class="hint">Amounts are your last ones, or a guess. Change any that are off.</p>' : ''}${lost.length ? `<p class="hint">I left out ${lost.map(l => '“' + esc(l) + '”').join(', ')}.</p>` : ''}${rows.length ? '' : '<p class="hint">Try “3 V4s and a V5, fell twice on V6” or “rice, dal and 2 eggs”.</p>'}`;
}
$('h-form').onsubmit = e => { e.preventDefault(); const i = $('h-tell'); i.blur(); tell(i.value); };
$('h-heard').onclick = e => {
  if (e.target.closest('#hd-x')) { heard = null; drawHeard(); return; }
  if (e.target.closest('#hd-undo')) { heard.back?.(); $('h-tell').value = heard.text; heard = null; drawHeard(); toast('Undone'); return; }
  const b = e.target.closest('[data-hx]'); if (!b) return; if (b.dataset.hx === 'feel') heard.feel = {}; else heard.out.splice(+b.dataset.hx, 1); keepHeard();
};
$('h-heard').onchange = e => { const o = heard?.out[e.target.dataset.hg], v = parseFloat(e.target.value.replace(',', '.')); if (!o) return; if (v > 0 && v <= 3000) { o.g = v; o.guess = false; } keepHeard(); };

// dishes
let dish = null, dRes = [];
$('d-new').onclick = () => { dish = { name: '', ing: [] }; $('d-name').value = ''; $('d-ed').hidden = false; drawDish(); };
$('d-x').onclick = () => { dish = null; $('d-ed').hidden = true; };
$('d-q').oninput = () => { if (!foodsP) loadFoods(); dRes = searchFoods($('d-q').value).filter(f => f.per100 !== false); $('d-res').innerHTML = resultsHtml(dRes); };
$('d-res').onclick = e => { const li = e.target.closest('li[data-i]'); if (!li) return; const f = dRes[li.dataset.i]; dish.ing.push({ code: f.code, en: f.en, g: 100, kcal: f.kcal, protein: f.protein, carb: f.carb, fat: f.fat }); $('d-q').value = ''; $('d-res').innerHTML = ''; drawDish(); };
function dishTot(d) { return d.ing.reduce((a, x) => { const s = (+x.g || 0) / 100; a.kcal += x.kcal * s; a.protein += x.protein * s; a.carb += x.carb * s; a.fat += x.fat * s; return a; }, { kcal: 0, protein: 0, carb: 0, fat: 0 }); }
function drawDish() {
  $('d-ing').innerHTML = dish.ing.map((x, i) => `<li><div><b>${esc(x.en)}</b></div><input data-dg="${i}" value="${esc(x.g)}" inputmode="decimal" style="width:5.5em" aria-label="Grams of ${esc(x.en)}"> g<button class="x" data-dx="${i}" aria-label="Remove">✕</button></li>`).join('');
  const t = dishTot(dish); $('d-tot').textContent = dish.ing.length ? `One plate: ${round(t.kcal)} kcal · P ${round(t.protein, 1)} · C ${round(t.carb, 1)} · F ${round(t.fat, 1)}` : '';
}
$('d-ing').oninput = e => { const i = e.target.dataset.dg; if (i == null) return; dish.ing[i].g = +e.target.value || 0; const t = dishTot(dish); $('d-tot').textContent = `One plate: ${round(t.kcal)} kcal · P ${round(t.protein, 1)} · C ${round(t.carb, 1)} · F ${round(t.fat, 1)}`; };
$('d-ing').onclick = e => { const b = e.target.closest('[data-dx]'); if (b) { dish.ing.splice(+b.dataset.dx, 1); drawDish(); } };
$('d-save').onclick = () => {
  const name = $('d-name').value.trim(); if (!name || !dish.ing.length) { toast('Give it a name and at least one ingredient'); return; }
  put({ kind: 'dish', day: null, name, ing: dish.ing, ...dishTot(dish), src: 'my dish' }); dish = null; $('d-ed').hidden = true; toast('Dish saved');
};

/* ================= FOOD PHOTO ================= */
// The photo goes to /api/food (a Vercel function that asks a vision AI). The AI only names dishes and picks
// dishes or ingredients from the two food tables with gram estimates; every number shown here is calculated from the tables.
const byCode = c => FOODMAP.get(c);
const portionFactors = () => isOff('portions') ? {} : learnPortions(live('food').filter(x => x.parts), { today: today(), dayAdd });
let scan = null;
function shrink(file, max = 1024) {
  return new Promise((ok, bad) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', .82)); };
    img.onerror = () => { URL.revokeObjectURL(u); bad(new Error('Could not read that photo')); }; img.src = u;
  });
}
const partsTot = parts => parts.reduce((a, x) => { const f = byCode(x.code), s = (+x.g || 0) / 100; if (f) { a.kcal += f.kcal * s; a.protein += f.protein * s; a.carb += f.carb * s; a.fat += f.fat * s; a.g += +x.g || 0; } return a; }, { kcal: 0, protein: 0, carb: 0, fat: 0, g: 0 });
const macroTxt = t => `${round(t.kcal)} kcal · ${round(t.protein)} g protein`;
const srcOf = parts => [...new Set(parts.map(p => String(p.code).startsWith('U') ? 'USDA FNDDS' : 'FCTB 2013'))].join(' + ');
const EAT = [[1, 'Ate all'], [0.75, '¾'], [0.5, '½'], [0.25, '¼']];
const eaten = d => { const t = partsTot(d.parts), k = d.eat ?? 1; return { kcal: t.kcal * k, protein: t.protein * k, carb: t.carb * k, fat: t.fat * k, g: t.g * k, served: t.g }; };
function drawScan() {
  if (!scan?.items) return;
  $('f-items').innerHTML = scan.items.map((d, i) => `<div class="dish"><h3>${esc(d.name)}<small>${esc(d.bn || '')}${d.confidence && d.confidence !== 'high' ? ' · ' + esc(d.confidence) + ' confidence' : ''}</small></h3>
    ${d.parts.map((x, j) => `<div class="part"><span>${esc(byCode(x.code)?.en || x.code)}${x.adj ? `<small class="adj">AI said ${round(x.ai)} g</small>` : ''}</span><span class="g"><input data-si="${i}" data-sj="${j}" value="${round(x.g, 1)}" inputmode="decimal" aria-label="Grams"></span><button class="x" data-sx="${i}-${j}" aria-label="Remove">${XI}</button></div>`).join('')}
    <div class="chips eat" data-eat="${i}">${EAT.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${(d.eat ?? 1) == v}">${l}</button>`).join('')}</div>
    <p class="sub" id="sd-${i}"></p></div>`).join('') || '<p class="hint">No food found in this photo.</p>';
  scanTotal();
}
function scanTotal() {
  scan.items.forEach((d, i) => { const el = $('sd-' + i), e = eaten(d); if (el) el.textContent = (d.eat < 1 ? `${round(e.g)} of ${round(e.served)} g` : `${round(e.g)} g`) + ' · ' + macroTxt(e); });
  const t = scan.items.map(eaten).reduce((a, x) => ({ kcal: a.kcal + x.kcal, protein: a.protein + x.protein, carb: a.carb + x.carb, fat: a.fat + x.fat }), { kcal: 0, protein: 0, carb: 0, fat: 0 }); $('f-scantot').innerHTML = scan.items.length ? `<b>${round(t.kcal)} kcal</b><small>${round(t.protein)} g protein · ${round(t.carb)} g carbs · ${round(t.fat)} g fat</small>` : ''; $('f-scanbtns').hidden = !scan.items.length;
}
$('f-items').oninput = e => { const t = e.target; if (t.dataset.si == null) return; scan.items[t.dataset.si].parts[t.dataset.sj].g = +t.value.replace(',', '.') || 0; scan.edited = true; scanTotal(); };
$('f-items').onclick = e => {
  const c = e.target.closest('[data-eat] button'); if (c) { scan.items[c.parentNode.dataset.eat].eat = +c.dataset.v; drawScan(); return; }
  const b = e.target.closest('[data-sx]'); if (!b) return; scan.edited = true; const [i, j] = b.dataset.sx.split('-').map(Number); scan.items[i].parts.splice(j, 1); if (!scan.items[i].parts.length) scan.items.splice(i, 1); drawScan(); };
const closeScan = () => { scan = null; $('f-scan').hidden = true; $('f-img').removeAttribute('src'); $('f-img').parentNode.hidden = false; $('f-scanadd').textContent = 'Add'; };
$('f-scanx').onclick = closeScan; $('f-scanclose').onclick = closeScan;
addEventListener('hashchange', () => { if (location.hash !== '#food' && !scan?.items?.length) closeScan(); });
$('f-scanadd').onclick = () => {
  const ed = scan.edit, items = scan.items, edit = !!scan.edited; closeScan();
  undoable(ed ? 'Changed' : 'Added', () => { for (const d of items) {
    const t = eaten(d); if (!t.g) continue;
    put({ ...(ed || { kind: 'food', day: F.day, meal: F.meal }), name: d.name, amount: (d.eat < 1 ? `${round(t.g)} of ${round(t.served)} g` : round(t.g) + ' g') + ' (photo)', kcal: t.kcal, protein: t.protein, carb: t.carb, fat: t.fat, src: srcOf(d.parts) + ', from photo',
      parts: d.parts.map(p => ({ code: p.code, g: p.g, ai: p.ai })), eat: d.eat ?? 1, edited: edit });
  } }); window.scrollTo({ top: 0 });
};
$('f-photo').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  $('f-pick').hidden = true; $('f-res').innerHTML = '';
  closeScan(); scan = { items: null }; $('f-scan').hidden = false; $('f-items').innerHTML = ''; $('f-scantot').innerHTML = ''; $('f-scanbtns').hidden = true;
  $('f-scanline').hidden = false; $('f-scanst').textContent = 'Looking at your plate…'; $('f-scan').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  try {
    const img = await shrink(file); $('f-img').src = img;
    await loadFoods(); if (!FOODS.length) throw new Error('The food list could not load. Check your connection and try the photo again.');
    const servings = live('serving').filter(s => byCode(s.key)).slice(0, 20).map(s => ({ code: s.key, name: s.label + ' of ' + s.name, g: s.g }));
    const r = await fetch('/api/food', { method: 'POST', headers: await asMe(), body: JSON.stringify({ image: img, servings }) });
    const j = await r.json().catch(() => ({ error: 'The food service did not answer.' }));
    if (!r.ok) throw new Error(j.error || 'The food service failed.');
    scan.items = (j.items || []).map(d => ({ ...d, parts: (d.parts || []).filter(x => byCode(x.code)) })).filter(d => d.parts.length);
    const fixes = fixScan(scan.items, portionFactors()); scan.edited = false;
    $('f-scanst').textContent = scan.items.length ? ['Check the grams and how much you ate, then add.', ...fixes, j.note || ''].filter(Boolean).join(' ') : (j.note || 'No food found. Try a closer, brighter photo.');
    drawScan();
  } catch (er) { $('f-scanst').textContent = er.message; }
  $('f-scanline').hidden = true;
};


/* ================= MOVE ================= */
// before the first use: what the body tracker still has to download; after that, that it is saved here
async function trackerNote() {
  const { toDownload } = await import('./pose.js'), { live, video } = await toDownload(), el = $('m-dl'); el.hidden = false;
  el.textContent = !video ? 'The body tracker is saved on this phone. Nothing to download.' : live ? `The first time, Move downloads its body tracker: about ${live} MB for the live camera, or ${video} MB for a video. Use Wi-Fi if you can. After that it stays on this phone.` : `Your first video needs one more download, about ${video} MB. Use Wi-Fi if you can. After that it stays on this phone.`;
}
$('m-live').onclick = () => import('./pose.js').then(m => m.startLive()).catch(e => $('m-st').textContent = 'Could not start tracking: ' + e.message);
$('m-file').onchange = e => { const f = e.target.files[0]; if (f) import('./pose.js').then(m => m.runVideo(f)).catch(er => $('m-st').textContent = 'Could not start tracking: ' + er.message); e.target.value = ''; };
// wall angle: changes which cues apply (see pose.js); remembered between tries, and changing it re-checks the last try
const WALLS = [['auto', 'Auto'], ['slab', 'Slab'], ['vertical', 'Vertical'], ['overhang', 'Overhang'], ['roof', 'Roof']];
const wallNow = () => db.me.wall || 'auto';
import('./pose.js').then(m => m.setWall(wallNow())).catch(() => { });
chips($('m-wall'), WALLS, wallNow, v => { setMe({ wall: v }); import('./pose.js').then(m => { m.setWall(v); if (!$('m-res').hidden) m.reanalyse(); }); });
$('m-vid-go').onclick = () => import('./pose.js').then(m => m.makeVideo());
$('m-stop').onclick = () => import('./pose.js').then(m => m.finish());
let poseRes = null, isRef = false;
const sameProblem = name => { const key = name.trim().toLowerCase(); return key ? live('move').filter(x => (x.what || '').trim().toLowerCase() === key).sort((a, b) => b.upd - a.upd) : []; };
async function drawCoach() {
  const s = window.__poseSummary; if (!s) return;
  const { coach, compare } = await import('./coach.js'), name = $('m-what').value.trim(), same = sameProblem(name);
  const hist = same.filter(x => x.gie != null && !x.ref);
  const c = coach(poseRes, s, isRef ? [] : hist, name);
  window.__coachLines = c.lines || [];
  $('m-sum').textContent = c.head; $('m-coach').innerHTML = c.html; $('m-more').innerHTML = c.more || ''; $('m-nums').textContent = c.numbers || '';
  // numbers with a plain word next to each: compared with your last 10 saved tries, or a rough guide where Send has one
  const past = live('move').filter(x => !x.ref).sort((a, b) => b.upd - a.upd).slice(0, 10);
  const usual = k => { const v = past.map(x => x[k]).filter(x => x != null); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const vs = (k, v, more, less) => { const u = usual(k); if (u == null || v == null) return ['', '']; const d = v - u; return Math.abs(d) < 5 ? ['About your usual', 'info'] : d > 0 ? [more[0], more[1]] : [less[0], less[1]]; };
  const bar = (n, v, u, [w, k]) => `<div class="b"><span>${n}</span><div class="t"><i style="width:${u === '%' ? v : (v || 0) / 1.8}%"></i></div><span>${v ?? '–'}${u}</span>${w ? `<em class="${k}">${w}</em>` : ''}</div>`;
  const better = ['Better than your usual', 'ok'], worse = ['Below your usual', 'fix'];
  $('m-bars').innerHTML = bar('Straight arms', s.straightArms, '%', vs('straightArms', s.straightArms, better, worse))
    + (s.overKnown && s.overPct != null ? bar('Weight over feet', s.overPct, '%', s.overPct >= 60 ? ['Good', 'ok'] : ['Work on it', 'fix']) : '')
    + bar('Open hips', s.openHips, '%', vs('openHips', s.openHips, ['More open than usual', 'info'], ['Less open than usual', 'info']))
    + bar('Elbow average', s.elbowAvg, '°', vs('elbowAvg', s.elbowAvg, ['Straighter than usual', 'ok'], ['More bent than usual', 'fix']))
    + bar('Hip average', s.hipAvg, '°', vs('hipAvg', s.hipAvg, ['Straighter than usual', 'info'], ['More bent than usual', 'info']))
    + bar('Knee average', s.kneeAvg, '°', vs('kneeAvg', s.kneeAvg, ['Straighter than usual', 'info'], ['More bent than usual', 'info']))
    + bar('Tracking quality', s.track, '%', s.track >= 70 ? ['Good', 'ok'] : s.track >= 45 ? ['OK', 'info'] : ['Weak', 'fix']);
  const ref = isRef ? null : same.find(x => x.ref && x.path && x.mv === s.mv);
  $('m-cmp').innerHTML = ref ? compare(s, ref) : !isRef && name && same.some(x => x.ref) ? '<p class="hint">Your reference for this problem was measured the old way: open their video and save it again to compare.</p>' : '';
}
addEventListener('send:coach', e => { poseRes = e.detail; $('m-ai').innerHTML = ''; $('m-ai-go').hidden = !!e.detail?.fail; drawCoach(); });
$('m-who').onclick = e => { const b = e.target.closest('button'); if (!b) return; isRef = b.dataset.v === 'ref'; $('m-who').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('m-refname').hidden = !isRef; drawCoach(); };
$('m-ai-go').onclick = async () => {
  const s = window.__poseSummary, res = poseRes; if (!s || res?.fail || !res?.thumbs?.length) return;
  const { momentText } = await import('./coach.js'), evidence = res.moments.filter(m => m.key !== 'start' && m.key !== 'end').slice(0, 8).map(m => momentText(m).join(': ').slice(0, 260));
  // pick up to 6 snapshots: start, end, then problem moments first, spread in time
  const order = ['crux', 'armpull', 'stop', 'clean', 'start', 'end'], ms = [...res.moments].sort((a, b) => (order.indexOf(a.key) - order.indexOf(b.key)) || (a.kind === 'fix' ? -1 : 1));
  const near = t => res.thumbs.reduce((a, b) => Math.abs(b.s - t) < Math.abs(a.s - t) ? b : a), pick = [];
  for (const m of ms) { const th = near(m.t); if (!pick.includes(th) && pick.every(p => Math.abs(p.s - th.s) >= 1.5)) pick.push(th); if (pick.length === 6) break; }
  for (let i = 0; pick.length < 6 && i < res.thumbs.length; i += Math.max(1, Math.floor(res.thumbs.length / 6))) { const th = res.thumbs[i]; if (!pick.includes(th) && pick.every(p => Math.abs(p.s - th.s) >= 1.5)) pick.push(th); }
  pick.sort((a, b) => a.s - b.s);
  $('m-ai-go').hidden = true; $('m-ai').innerHTML = '<p class="hint scanning">The AI is watching your climb…</p>';
  try {
    const r = await fetch('/api/climb', { method: 'POST', headers: await asMe(), body: JSON.stringify({ frames: pick.map(p => ({ t: p.s, img: p.url })), facts: { ...s, path: undefined, stopsAt: undefined, verdict: $('m-sum').textContent, evidence } }) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'The AI could not answer.');
    const mm = x => { x = Math.round(x); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
    $('m-ai').innerHTML = `<h4>AI breakdown</h4><ul class="tl">${d.frames.map((f, i) => `<li class="${f.tip ? 'fix' : 'ok'}"><img src="${pick[i]?.url || ''}" alt=""><div><span class="tm">${mm(f.t)}</span><p class="see">${esc(f.see)}</p>${f.tip ? `<p class="drill">${esc(f.tip)}</p>` : ''}</div></li>`).join('')}</ul>` +
      (d.tips.length ? `<h4>Next attempt</h4><ol class="tips">${d.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : '') + '<p class="hint">Written by an AI from 6 still frames. It can be wrong: check it against how the move felt.</p>';
  } catch (e) { $('m-ai').innerHTML = `<p class="hint">${esc(e.message)}</p>`; $('m-ai-go').hidden = false; }
};
$('m-what').addEventListener('input', () => { clearTimeout(drawCoach.h); drawCoach.h = setTimeout(drawCoach, 400); });
$('m-save').onclick = () => { const s = window.__poseSummary; if (!s) return; put({ kind: 'move', day: today(), what: $('m-what').value.trim(), ...s, ...(isRef ? { ref: true, who: $('m-refname').value.trim() || 'Reference' } : {}) }); isRef = false; $('m-refname').value = ''; $('m-refname').hidden = true; $('m-who').querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', i === 0)); $('m-res').hidden = true; $('m-what').value = ''; toast('Saved'); };

/* ================= SETTINGS ================= */
const showS = steppers($('s-steps'), [
  { id: 'sbw', label: 'Bodyweight (kg)', get: () => +db.me.bw || 0, set: v => setMe({ bw: v }), step: 0.5, min: 0 },
  { id: 'spk', label: 'Protein (g per kg)', fmt: v => v || 'Auto', get: () => +db.me.pk || 0, set: v => setMe({ pk: v }), step: 0.1, min: 0 },
  { id: 'skc', label: 'Calories (kcal)', fmt: v => v || 'None', get: () => +db.me.kcal || 0, set: v => setMe({ kcal: v }), step: 50, min: 0 },
  { id: 'sag', label: 'Age', fmt: v => v || '–', get: () => +db.me.age || 0, set: v => setMe({ age: v }), step: 1, min: 0, max: 99 },
]);
const sGoal = chips($('s-goal'), GR.map((g, i) => [i, g]), () => db.me.goal ?? '', v => setMe({ goal: +v }), { keep: () => { const g = db.me.goal ?? 3; return [g - 1, g, g + 1, g + 2].filter(x => x >= 0 && x < GR.length).map(x => x); }, label: 'All grades' });
// your setup, the same answers as the short start
const setStage = v => { const same = db.me.stage === v; setMe(same ? { stage: null, stageAt: null } : { stage: v, stageAt: today(), notme: (db.me.notme || []).filter(k => k !== 'gentle') }); };
const nearG = (g, lo, hi) => { const a = []; for (let x = g + lo; x <= g + hi; x++) if (x >= 0 && x < GR.length) a.push(x); return a; };
const drawSetup = [chips($('s-stage'), STAGE, () => db.me.stage, setStage), chips($('s-g0'), GR.map((g, i) => [i, g]), () => db.me.g0 ?? '', v => setMe({ g0: +v }), { keep: () => nearG(db.me.g0 ?? 1, -1, 2), label: 'All grades' }), ticks($('s-where'), WHERE, () => db.me.where, v => { O.at = null; setMe({ where: v }); }),
  ticks($('s-gear'), GEAR, () => db.me.gear, v => setMe({ gear: v })), chips($('s-time'), TIMES, () => db.me.sessMin, v => { O.time = null; setMe({ sessMin: +v }); })];
$('s-gr').innerHTML = GENTLE_RESEARCH;
function drawSettings() {
  drawSetup.forEach(f => f()); const g = gentle(); $('s-gearf').hidden = !trainsHome();
  $('s-gentle').textContent = g ? `Gentle start: no max hangs until ${fmtD(g.until)}${g.first ? `, and no hard days until ${fmtD(g.firstUntil)}` : ', and one hard day a week at most'}. Climbing regularly already? Pick that and it stops.` : '';
}
// three plain questions for someone who doesn't know their grade; use(g) gets the answer
function levelHelp(el, use) {
  let a = []; const draw = () => { el.innerHTML = levelHtml(a, GR); }; draw();
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.lv) { a.push(+b.dataset.lv); draw(); } else if ('lvagain' in b.dataset) { a = []; draw(); } else if (b.dataset.lvuse) { el.innerHTML = ''; use(+b.dataset.lvuse); return; } el.querySelector('button').focus({ preventScroll: true }); };
}
$('s-help').onclick = () => levelHelp($('s-lvl'), g => { setMe({ g0: g }); toast(`Starting at ${GR[g]}`); });
$('s-name').onchange = () => setMe({ name: $('s-name').value.trim() });
/* ---- account: sign in, agree, sign out, delete (sync.js talks to the server, account.js holds the words) ---- */
// The project address and publishable key are meant to be public: rows are protected by sign-in and row-level security.
const problem = e => toast(e.message);
$('sy-google').onclick = () => google().catch(problem);
$('sy-in').onclick = () => signIn($('sy-email').value.trim(), $('sy-pw').value).then(m => { $('sy-pw').value = ''; toast(m); drawSync(); }).catch(problem);
// Each account has its own log on this phone. Another person signing in puts the present log away under its owner's id
// (never deletes it) and opens their own. A log made before signing in goes to whoever signs in first.
const PERSONAL = ['send.wall', 'send.strava', 'send.use', 'send.healthAt', 'send.backupAt', 'send.ai', 'send.strava.msg', 'send.setup', RM.KEY];
const fill = d => { db.items = d?.items || []; db.me = d?.me || {}; db.pulledAt = d?.pulledAt || 0; db.fullPullAt = d?.fullPullAt || 0; db.owner = d?.owner || null; };
const redraw = () => { W.s = null; part = null; ckEdit = false; Object.keys(CK).forEach(k => delete CK[k]); drawYou.last = null; $('consent').hidden = true; consentLater = false; render(); };
async function adopt(uid) {
  if (!db.owner || db.owner === uid) { if (!db.owner) { db.owner = uid; const m = db.items.find(x => x.id === 'me'); if (m) m.upd = 1; saveLocal(); } return; }   // settings already online win over the ones picked on this phone before signing in
  await merged;   // never put away half a log
  const keep = Object.fromEntries(PERSONAL.map(k => [k, localStorage.getItem(k)]).filter(x => x[1] != null)), old = db.owner;
  try { await withTimeout(idbDo('readwrite', o => o.put(JSON.stringify({ ...db, keep }), 'acct:' + old)), 8000); } catch { throw new Error('Could not put the other person’s log away safely, so nothing was changed. Sign out and try again.'); }
  const mine = readJSON(await withTimeout(idbDo('readonly', o => o.get('acct:' + uid)), 8000).catch(() => null));
  PERSONAL.forEach(k => localStorage.removeItem(k)); for (const [k, v] of Object.entries(mine?.keep || {})) localStorage.setItem(k, v);
  fill(mine); db.owner = uid; saveLocal(); location.hash = 'home'; redraw();
}
// takes this account's log, photos and settings off this phone
async function clearPhone() {
  localStorage.setItem('send.wipe', JSON.stringify(['acct:' + db.owner, ...db.items.map(x => imgKey(x.id))]));
  PERSONAL.forEach(k => localStorage.removeItem(k)); fill(null); saveLocal();
  const done = await finishWipe().then(() => true, () => false);
  location.hash = 'home'; redraw(); return done;
}
const HALF = 'This phone is not fully cleared yet: close Send and open it again to finish.';
const sure = html => { $('sy-sure').hidden = !html; $('sy-sure').innerHTML = html || ''; };
$('sy-out').onclick = () => sure('<p>Sign out of this phone?</p><button type="button" class="ghost" data-y="keep">Sign out, keep my log here</button><button type="button" class="ghost" data-y="clear">Sign out and clear this phone</button><p class="hint">Clearing also removes your project photos: they are only on this phone.</p><button type="button" class="link" data-y="">Cancel</button>');
$('sy-del').onclick = () => sure('<p><b>Delete your account and everything in it?</b> Your online log goes at once and can’t be brought back. This phone is cleared too, photos included.</p><button type="button" class="ghost" data-y="save">Download my log first</button><button type="button" class="ghost danger" data-y="del">Delete everything</button><button type="button" class="link" data-y="">Cancel</button>');
$('sy-sure').onclick = async e => {
  const b = e.target.closest('[data-y]'); if (!b) return; const y = b.dataset.y;
  if (y === 'save') { $('b-exp').click(); return; } if (!y) { sure(); return; }
  $('sy-sure').querySelectorAll('button').forEach(x => x.disabled = true);
  try {
    const quiet = () => RM.switchOff(nudgeApi()).catch(() => { });   // no reminders on a phone that is signed out
    if (y === 'clear') { if (!db.me.consent || !await allSent()) throw new Error('Not everything is stored online yet, so nothing was cleared. Download a backup, or sign out and keep the log here.'); await quiet(); await signOut(); toast(await clearPhone() ? 'Signed out, phone cleared' : 'Signed out. ' + HALF); }
    else if (y === 'keep') { await quiet(); await signOut(); toast('Signed out'); }
    else { await deleteAccount(); await quiet(); toast(await clearPhone() ? 'Your account and log are deleted' : 'Your online account is deleted. ' + HALF); }
    sure();
  } catch (er) { toast(er.message); $('sy-sure').querySelectorAll('button').forEach(x => x.disabled = false); }
  drawSync();
};
// nothing goes online before a clear yes
let consentLater = false;
function askConsent(force) {
  if (!signedIn() || (consentLater && !force) || !$('consent').hidden) return;
  $('consent').innerHTML = consentHtml(esc(syncState().email || '')); $('consent').hidden = false; $('cs-18').focus({ preventScroll: true });
}
function askJoin() { if (!$('consent').hidden) return; $('consent').innerHTML = joinHtml; $('consent').hidden = false; $('jn-yes').focus({ preventScroll: true }); drawSync(); }
$('consent').onchange = () => { $('cs-yes').disabled = !$('cs-18').checked; };
$('consent').onclick = e => { if (e.target.closest('#sh-yes')) { e.target.disabled = true; startSharing().finally(() => { e.target.disabled = false; }); } else if (e.target.closest('#sh-no')) $('consent').hidden = true; else if (e.target.closest('#jn-yes')) google().catch(problem); else if (e.target.closest('#jn-no')) { $('consent').hidden = true; toast('You can sign in later, in Settings'); } else if (e.target.closest('#cs-yes')) { $('consent').hidden = true; setMe({ consent: { v: CONSENT_V, at: new Date().toISOString() } }); toast('Thanks. Your log is being stored online'); } else if (e.target.closest('#cs-no')) { consentLater = true; $('consent').hidden = true; toast('Fine. Your log stays on this phone'); } };
$('consent').onkeydown = e => { if (e.key === 'Escape') ($('cs-no') || $('jn-no') || $('sh-no')).click(); };
$('sy-ask').onclick = () => askConsent(true);
export function drawSync() { drawData?.(); const s = syncState(); $('sy-st').textContent = s.text; $('sy-auth').hidden = s.signedIn; $('sy-acts').hidden = !s.signedIn; $('sy-ask').hidden = !s.asking; if (!s.signedIn) sure(); drawAi(); drawSharing(); drawRemind(); if (PLAN) RM.keepUp(nudgeApi(), RM.climbDays(PLAN)); }
// the reminder: hidden until the owner has switched reminders on for Send (nudge_setup in schema.sql)
let rmBusy = false;
function drawRemind() {
  const api = nudgeApi(), box = $('rm'); box.hidden = !api; $('w-remind').hidden = !api || RM.isOn(); if (!api) return;
  const on = RM.isOn(), tab = RM.onIphoneTab(), can = RM.can() && !tab, no = can && Notification.permission === 'denied';
  $('rm-st').textContent = tab ? 'To get reminders on an iPhone, first add Send to your Home Screen: Share, then Add to Home Screen.' : !can ? 'This browser can’t show reminders.' : no ? 'Notifications are blocked for Send. Allow them in your phone’s settings, then come back here.'
    : on ? `On. One notification at ${RM.hourName(RM.hour())} on the days your plan has you climbing.` : 'Off. Send can remind you once on the days your plan has you climbing.';
  $('rm-h').parentElement.hidden = !on; rmHours(); $('rm-go').hidden = !can || no; $('rm-go').disabled = rmBusy; $('rm-go').textContent = on ? 'Turn off' : 'Remind me on climbing days';
}
const rmHours = chips($('rm-h'), RM.HOURS.map(h => [h, RM.hourName(h)]), () => RM.hour(), v => remind(() => RM.switchOn(nudgeApi(), RM.climbDays(PLAN), +v), `Moved to ${RM.hourName(+v)}`));
async function remind(f, done) { if (rmBusy) return; rmBusy = true; drawRemind(); try { await f(); toast(done); } catch (er) { problem(er); } rmBusy = false; drawRemind(); }
$('w-remind').onclick = () => { location.hash = 'set'; setTimeout(() => $('rm').scrollIntoView({ block: 'center' }), 100); };
$('rm-go').onclick = () => RM.isOn() ? remind(() => RM.switchOff(nudgeApi()), 'Reminders are off') : remind(() => RM.switchOn(nudgeApi(), RM.climbDays(PLAN), RM.hour()), 'Reminders are on');
// the weekly summary: part of joining (the consent sheet says so), with an off switch here. db.me.share: { v, last } sharing, { v, off: true } stopped by you
function mySummary() {
  const t = today(), climbs = live('climb'), checks = live('check'), best = maxGrade(climbs, t, dayAdd), recs = [...climbs, ...live('hang'), ...live('hangs'), ...live('train')];
  const loads = topLoads(recs.map(x => ({ day: x.day, kind: x.kind, type: x.type, rpe: +x.rpe || 0, top: x.hard ?? -1, ...fingerLoad(x, best) })).filter(l => l.fl > 0), best), week = lastWeek(t, dayAdd);
  return { week, ...weekSummary({ climbs, hist: adviceHistory({ checks, climbs, loads, today: t, dayAdd }), half: LEARNED?.facts.some(f => f[3] === 'half') && !isOff('half') ? LEARNED.half : null, week, dayAdd }) };
}
let shOpen = false;
function drawSharing() {
  const i = shareInfo(), on = !!i?.on && db.me.share?.v === SHARE_V && !db.me.share.off; $('sy-share').hidden = !i;
  $('sy-share').textContent = on ? 'Weekly numbers: shared' : 'Weekly numbers: not shared'; $('sy-share').setAttribute('aria-expanded', on && shOpen);
  $('sy-sharing').hidden = !(on && shOpen); $('sy-sharing').innerHTML = on && shOpen ? sharingHtml(mySummary()) : '';
}
$('sy-share').onclick = () => { if (shareInfo()?.on && db.me.share?.v === SHARE_V && !db.me.share.off) { shOpen = !shOpen; drawSharing(); return; } $('consent').innerHTML = askShareHtml(mySummary()); $('consent').hidden = false; $('sh-yes').focus({ preventScroll: true }); };
$('sy-sharing').onclick = async e => { const b = e.target.closest('[data-sh=off]'); if (!b) return; b.disabled = true; try { await setShare(false); shOpen = false; setMe({ share: { v: SHARE_V, off: true } }); toast('Sharing is off, and what you shared is deleted'); } catch (er) { b.disabled = false; problem(er); } drawSync(); };
async function startSharing() { try { await setShare(true); $('consent').hidden = true; setMe({ share: { v: SHARE_V, last: '' } }); await shareWeek(); toast('Thank you. Sharing is on'); } catch (er) { problem(er); } drawSync(); }
// once per finished week, on whichever phone gets there first
let shBusy = false;
async function shareWeek() {
  if (shBusy || !shareInfo() || !LEARNED || db.me.share?.off || db.me.share && db.me.share.v !== SHARE_V) return;
  shBusy = true; try {
    if (!db.me.share) { await setShare(true); setMe({ share: { v: SHARE_V, last: '' } }); }   // you agreed to it when you joined
    const s = mySummary(); if (shareInfo()?.on && s.week > (db.me.share.last || '') && await sendWeek(s)) setMe({ share: { v: SHARE_V, last: s.week } }); } catch { /* tried again at the next sync */ } shBusy = false;
}
// the two AI buttons send photos to Google, so they only show for accounts that may use them
function drawAi() { const on = aiOn(); $('f-photo').closest('label').hidden = !on; $('m-aibox').hidden = !on; drawEat(); }
const asMe = async () => { const t = await token(); return { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }; };
// a short start for someone new, instead of an empty app: one question at a time, each saved as you tap (setup.js)
const SG = { i: 0 };
function drawBegin() {
  const el = $('h-start'), show = !db.me.started && (SG.i > 0 || (!live('climb').length && !live('check').length)); if (el.hidden === !show) return; el.hidden = !show; if (!show) { el.innerHTML = ''; SG.i = 0; return; }
  drawStep();
}
function drawStep(focus) {
  const el = $('h-start'), list = beginSteps(db.me), k = list[SG.i], done = () => { SG.i = 0; localStorage.setItem('send.setup', '1'); setMe({ started: today() }); toast('You can change these in Settings'); window.scrollTo(0, 0); };
  if (!k) return done();
  const next = () => { SG.i = list.indexOf(k) + 1; if (SG.i >= beginSteps(db.me).length) done(); else drawStep(true); }, one = (opts, get, set) => chips($('sg-opts'), opts, get, v => { set(v); next(); });
  el.innerHTML = beginHtml(k, SG.i, list.length); const gr = GR.map((g, i) => [i, g]);
  if (k === 'stage') one(STAGE, () => db.me.stage, v => { if (v !== db.me.stage) setStage(v); });
  if (k === 'g0') one(gr, () => db.me.g0 ?? '', v => setMe({ g0: +v }));
  if (k === 'goal') one(gr, () => db.me.goal ?? '', v => setMe({ goal: +v }));
  if (k === 'n') one([1, 2, 3, 4, 5].map(n => [n, n]), () => db.me.planN ?? '', v => setMe({ planN: +v }));
  if (k === 'where') ticks($('sg-opts'), WHERE, () => db.me.where, v => { O.at = null; setMe({ where: v }); });
  if (k === 'gear') ticks($('sg-opts'), GEAR, () => db.me.gear, v => setMe({ gear: v }));
  if (k === 'time') one(TIMES, () => db.me.sessMin, v => setMe({ sessMin: +v }));
  if ($('sg-next')) $('sg-next').onclick = () => { if (k === 'gear' && !db.me.gear) setMe({ gear: [] }); next(); };
  if ($('sg-help')) $('sg-help').onclick = () => levelHelp($('sg-lvl'), g => { setMe({ g0: g }); next(); });
  if ($('sg-back')) $('sg-back').onclick = () => { SG.i--; drawStep(true); };
  if ($('sg-in')) { $('sg-in').hidden = signedIn(); $('sg-in').onclick = () => { location.hash = 'set'; setTimeout(() => $('acct').scrollIntoView({ block: 'start' }), 100); }; }
  $('sg-skip').onclick = next; $('sg-all').onclick = done;
  if (focus) { $('sg-h').focus({ preventScroll: true }); $('h-start').scrollIntoView({ block: 'nearest' }); }
}
$('b-exp').onclick = () => { const b = new Blob([JSON.stringify({ app: 'send', v: 2, exported: new Date().toISOString(), items: db.items.filter(x => !x.deleted), me: db.me }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'send-backup-' + today() + '.json'; a.click(); localStorage.setItem('send.backupAt', Date.now()); drawData(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
$('b-imp').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (d.app !== 'send') throw new Error('not a Send backup'); let n = 0; for (const it of d.items || []) { if (!db.items.some(x => x.id === it.id)) { db.items.push({ ...it, dirty: true }); n++; } } Object.assign(db.me, d.me || {}); saveLocal(); pushSoon(); render(); $('b-st').textContent = `Restored ${n} entries.`; } catch (er) { $('b-st').textContent = 'Could not restore: ' + er.message; } e.target.value = ''; };

const setupNew = () => !localStorage.getItem('send.setup') && !db.me.where && !db.me.stage;   // people who joined before these questions; asked once. Kept on the phone: writing settings while starting up would mark old ones as the newest
function drawData() {
  const its = db.items.filter(x => !x.deleted && x.kind !== 'me'), days = its.map(x => x.day).filter(Boolean).sort();
  const kb = Math.round(JSON.stringify(db).length / 1024), on = signedIn(), bk = +localStorage.getItem('send.backupAt') || 0;
  const home = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const lines = [`${its.length} entries${days.length ? ' since ' + new Date(days[0] + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''} (${kb < 1024 ? kb + ' KB' : (kb / 1024).toFixed(1) + ' MB'}). Deleting an entry hides it, so it can be brought back.`,
    `On this phone: ${[store.idb && 'main copy', store.ls && 'second copy'].filter(Boolean).join(' + ') || 'NOT SAVING'}${store.persisted ? ', protected from clean-up' : ''}.`,
    on && db.me.consent ? 'Online: yes, copied by itself.' : on ? 'Online: no. Nothing is sent until you agree above.' : 'Online: no. Sign in above, and a lost phone loses nothing.',
    `Last downloaded backup: ${bk ? new Date(bk).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never'}.`];
  $('d-st').innerHTML = lines.map(l => `<span>${esc(l)}</span>`).join('');
  // Home nudge: the one thing that would protect the log most right now
  let n = '';
  if (its.length >= 3 && !on) n = home ? 'Your log is only on this phone. Sign in so it is never lost' : 'Your log is only in this browser. Add Send to your Home Screen and sign in so it is never lost';
  else if (its.length >= 3 && !home && /iPhone|iPad/.test(navigator.userAgent)) n = 'Add Send to your Home Screen: Safari can clear sites you have not opened for a while';
  else if (its.length >= 20 && Date.now() - bk > 30 * 864e5) n = 'Download this month\'s backup: the free Supabase plan keeps no backups of its own';
  else if (its.length >= 3 && setupNew()) n = 'New: tell Send where you train, what gear you have and how long you have';
  $('hk-paste2').hidden = !localStorage.getItem('send.healthAt');
  $('h-nudge').hidden = !n; $('h-nudge').innerHTML = n ? `<span>${esc(n)}</span><b>›</b>` : '';
}

/* ================= READINESS ================= */
import { ITEMS, readiness, RESEARCH as R_RESEARCH } from './readiness.js';
import { learn, fingerLoad, maxGrade } from './fingers.js';
import { focusList, focusHtml, nextFacts, nextRows, retestState, retestLines, canPull, TESTS } from './focus.js';
import { lastTest, hangPct, maxHangLoad, loadLine, readTest, HANG_RESEARCH } from './hangs.js';
import { stateOf, bests, headline, healing, partText, readouts } from './home.js';
import { planWeek, focusName, dayText, weekSvg, usualCount, PLAN_RESEARCH } from './plan.js';
import { pyramid, pyramidHtml, weekCounts, weeksSvg, story } from './progress.js';
import { WALLS as WALL_KINDS, HOLDS, warmup, restFor, advice, tally, suits, suitsLine, styleName, caveSvg, holdsHtml, SESSION_RESEARCH } from './session.js';
import { LIMBS, limbName, limbsAt, startAt, nextLimb, heightFor, figure, between, marksSvg, highs, highsSvg } from './beta.js';
import { FINGERS, LEVELS, spotName, handSvg, openSpots, worstNow, handAdvice, trailSvg, HAND_RESEARCH } from './hand.js';
import { DRILLS, pickDrill } from './drills.js';
import { DEFAULTS as TUNE0, tune, history as adviceHistory, report as adviceReport, adviceOf, askFit, usedDays, secondButton } from './advice.js';
import { knowsHtml } from './knows.js';
import { PW, PH, wrapData, drawWrap } from './wrap.js';
import { sessionSvg, stamina, staminaLine, staminaHtml } from './tries.js';
import { hear, pickFood } from './say.js';
import { onWall, wallSvg, pose, perch, swing } from './wall.js';
import { fixScan, learnPortions, portionFacts, RAW_TO_COOKED } from './portions.js';
import { buildFoods, searchFoods as findFoods } from './foodsearch.js';
const CK = {}; let ckEdit = false, R = null; // R: today's readiness. Without a check-in it goes by a usual day; null until there are 5 check-ins to know one
// this week's plan, from the log, today's check-in and your settings
let PLAN = null;
const autoN = () => { const n = usualCount(new Set(live('climb').map(c => c.day)), today(), dayAdd); return Math.min(n, TUNE.cap || 9, gentle()?.first ? 2 : 9); };
const planN = () => +db.me.planN || autoN();
const topLoads = (loads, best) => loads.map(l => ({ ...l, top: l.hard && (l.kind !== 'climb' || /Board|Limit/.test(l.type || '') || l.rpe >= 8 || (best != null && l.top >= best)) }));
function makePlan(check, loads, best) {
  const climbs = live('climb');
  loads = topLoads(loads, best);
  PLAN = planWeek({ today: today(), dayAdd, climbDays: new Set(climbs.map(c => c.day)), loads, trains: live('train'), R, fingers: !check && worstNow(niggles(), today()) >= 2 ? 2 : check ? +check.fingers || 3 : null, n: planN(), allowed: db.me.planDays || [], fix: db.me.planFix || {}, best, gap: TUNE.gap, ready: TUNE.ready, most: gentle() ? gentle().first ? 0 : 1 : 2 });
  const s = climbs.filter(c => c.day === today()).flatMap(c => c.sends || []);
  const weak = mySuits().weak;
  PLAN.ctx = { GR, best, shift: TUNE.shift, weak: weak && styleName(weak), mins: db.me.sessMin || null, atHome: onlyHome(), hangs: !noMax() && [...live('hang'), ...live('hangs')].some(x => x.day > dayAdd(today(), -180)), project: openProj().find(p => best == null || p.grade >= best) || null,
    session: s.length ? `${s.length} send${s.length > 1 ? 's' : ''}, best ${GR[Math.max(...s)]}.` : 'Session logged.' };
  $('h-week').innerHTML = `<div class="hrow"><h2>Your week</h2><a class="link" href="#plan">Change</a></div><a href="#plan" class="weeklink">${weekSvg(PLAN, today())}</a>`;
  if (!$('v-plan').hidden) drawPlan();
  RM.keepUp(nudgeApi(), RM.climbDays(PLAN));
}
// your own choice for one day; old ones are dropped
function fixDay(day, v) { const f = {}; for (const [d, x] of Object.entries(db.me.planFix || {})) if (d >= today() && d !== day) f[d] = x; if (v) f[day] = v; setMe({ planFix: f }); }
const planCount = chips($('w-n'), () => [[0, `Auto (${autoN()})`], ...[1, 2, 3, 4, 5, 6].map(n => [n, n])], () => +db.me.planN || 0, v => { setMe({ planN: +v }); });
const WD = [[1, 'M'], [2, 'T'], [3, 'W'], [4, 'T'], [5, 'F'], [6, 'S'], [0, 'S']], WDN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
$('w-days').onclick = e => { const b = e.target.closest('button'); if (!b) return; const v = +b.dataset.v, a = db.me.planDays || []; setMe({ planDays: a.includes(v) ? a.filter(x => x !== v) : [...a, v] }); };
$('w-list').onclick = e => { const b = e.target.closest('[data-fix]'); if (b) fixDay(b.dataset.day, b.dataset.fix || null); };
function drawPlan() {
  if (!PLAN) return;
  const { n, did } = PLAN, open = [...$('w-list').querySelectorAll('details[open]')].map(d => d.dataset.day);
  $('w-top').innerHTML = `<p>${did ? `${did} climbing day${did > 1 ? 's' : ''} in the last 7, aiming for ${n}.` : `Aiming for ${n} climbing day${n > 1 ? 's' : ''} a week.`}</p>` + weekSvg(PLAN, today());
  $('w-list').innerHTML = PLAN.days.map((d, i) => {
    const [title, text, go] = dayText(d, PLAN.ctx), wd = i ? new Date(d.day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' }) : 'Today', w = i === 0 && PLAN.why ? PLAN.why + ' ' : '';
    return `<li><details data-day="${d.day}"${open.includes(d.day) ? ' open' : ''}><summary><span class="wk">${wd}</span><b>${esc(title)}</b>${d.fixed ? '<em>your choice</em>' : ''}</summary><p>${esc(w + text)}</p>
      ${go && i === 0 && d.type !== 'done' ? `<button type="button" class="link" data-go="${go === 'climb' ? 'start' : go}"${d.focus ? ` data-tpl="${esc(d.focus)}"` : ''}>Start</button>` : ''}
      ${d.type === 'done' ? '' : `<div class="chips fit">${[['', 'Send decides'], ['climb', 'I’ll climb'], ['off', 'Day off']].map(([v, l]) => `<button type="button" data-day="${d.day}" data-fix="${v}" aria-pressed="${(d.fixed || '') === v}">${l}</button>`).join('')}</div>`}</details></li>`; }).join('');
  $('w-note').textContent = PLAN.sore ? worstNow(niggles(), today()) >= 2 ? 'No hard days for now, because of the finger you marked as sore.' : 'No hard days for now: they come back once your fingers feel fine at the check-in.' : !R ? 'Check in on Home and the plan follows how you feel today.' : gentle() ? `A gentle start: ${gentle().first ? 'no hard days until ' + fmtD(gentle().firstUntil) + ', then one a week' : 'one hard day a week at most until ' + fmtD(gentle().until)}. You can change this in Settings, Your setup.` : PLAN.ctx.hangs || noMax() ? '' : 'Do one strength test in Fingers and max hangs join your hard days.';
  $('w-days').innerHTML = WD.map(([v, l]) => `<button type="button" data-v="${v}" aria-label="${WDN[v]}" aria-pressed="${(db.me.planDays || []).includes(v)}">${l}</button>`).join('');
  planCount();
}
$('w-research').innerHTML = PLAN_RESEARCH;
document.addEventListener('click', e => { const g = e.target.closest('[data-tpl]'); if (g && TPL[g.dataset.tpl]) pickTpl(g.dataset.tpl); });

/* ================= PROGRESS ================= */
const PR = { from: 84 };
const prSpan = chips($('pr-span'), [[84, '12 weeks'], [0, 'All time']], () => PR.from, v => { PR.from = +v; drawProgress(); });
function drawProgress() {
  const t = today(), climbs = live('climb'), goal = db.me.goal ?? null, [head, facts] = story(climbs, { GR, goal, today: t, dayAdd, fmtD });
  $('pr-say').innerHTML = `<p>${esc(head)}</p>`; $('pr-facts').innerHTML = facts.map(f => `<li>${esc(f)}</li>`).join('');
  $('pr-pyr').innerHTML = pyramidHtml(pyramid(climbs, PR.from ? dayAdd(t, -PR.from) : '', GR.length), { GR, goal });
  { const st = suits(climbs, PR.from ? dayAdd(t, -PR.from) : ''); $('pr-suit').textContent = suitsLine(st); $('pr-cave').innerHTML = st.n ? caveSvg(st, GR) : ''; $('pr-holds').innerHTML = holdsHtml(st); }
  const w = weekCounts(new Set(climbs.map(c => c.day)), t, dayAdd), n = planN();
  $('pr-weeks').innerHTML = climbs.length ? weeksSvg(w, n, fmtD) + `<p class="hint">The dotted line is your aim, ${n} a week.</p>` : '<p class="hint">Your climbing days will show here.</p>';
  const T2 = live('hang').filter(x => x.hand === 'Two hands' && x.bw).sort((a, b) => a.day.localeCompare(b.day)), last = T2.at(-1), first = last && T2.find(x => x !== last && ['edge', 'grip', 'time'].every(k => x[k] === last[k]));
  drawFocus();
  $('pr-timed').hidden = !climbs.some(c => c.probs?.length); $('pr-share').hidden = !climbs.some(c => c.sends?.length);   // nothing to show yet: 'Work on next' says how to start
  { const st = stamina(climbs.filter(c => c.day > dayAdd(t, -180))); $('pr-stam').innerHTML = `<p class="prs">${staminaLine(st)}</p>${staminaHtml(st)}`; }
  $('pr-hang').innerHTML = last ? `<p>${round(pct(last))}% of bodyweight on ${last.edge} mm, ${esc(fmtD(last.day))}.${first ? ` It was ${round(pct(first))}% on ${esc(fmtD(first.day))}.` : ''}</p><button type="button" class="link" data-go="hang">Open Fingers</button>` : '<p class="hint">No strength test yet. Fingers has one, about 10 minutes.</p>';
}

// 'Work on next': what holds you back most from the next grade, and the monthly retest (focus.js)
const RT = { open: false, v: {} };
function focusNow() {
  const t = today(), climbs = live('climb'), sore = openSpots(niggles()).sort((a, b) => b.log.at(-1).v - a.log.at(-1).v)[0], mv = lastMove(), best = maxGrade(climbs, t, dayAdd) ?? db.me.g0 ?? null;
  const x = { GR, best, suits: mySuits(), fade: isOff('len') ? null : stamina(climbs.filter(c => c.day > dayAdd(t, -180))).fade, hang: lastTest(live('hang'), t), move: mv && mv.day > dayAdd(t, -90) ? mv : null, facts: nextFacts({ climbs, projs: live('proj'), best: best ?? 99, today: t, dayAdd }), noMax: noMax(), first: !!gentle()?.first };
  const list = focusList({ ...x, sore: sore && { name: esc(spotName(sore, true).toLowerCase()), why: handAdvice(sore, t)[0] + '.' } });
  return { list, best, rows: nextRows({ ...x, list }), next: best != null && best + 1 < GR.length ? GR[best + 1] : null };
}
const rtTests = () => TESTS.filter(([k]) => k !== 'pull' || canPull(db.me));
function drawFocus() {
  const { list, rows, next } = focusNow(), st = retestState(live('retest'), today()), hurt = worstNow(niggles(), today()) >= 2, lines = retestLines(st, GR), hangOld = !noMax() && !live('hang').some(x => x.day > dayAdd(today(), -28));
  const form = RT.open ? `<div class="steps" id="rt-steps"></div><p class="hint">Warm up first and stop one before your form goes. Leave out any you like: 0 means not done.${hangOld ? ' Finger strength has its own test in Fingers.' : ''}</p><div class="row2"><button type="button" class="save" id="rt-save">Save</button><button type="button" class="ghost" id="rt-x">Not now</button></div>`
    : hurt ? '<p class="hint">Wait until your finger has settled before you test.</p>' : st.due ? `<button type="button" class="ghost small wide" id="rt-go">${st.last ? 'Do this month’s retest' : 'Do the first test'}, about 5 minutes</button>` : `<p class="hint">Next one from ${esc(fmtD(dayAdd(today(), st.inDays)))}.</p>`;
  if (RT.open && $('rt-steps') && $('pr-focus').contains(document.activeElement)) return;   // you are typing a number
  $('pr-focus').innerHTML = focusHtml(list, { rows, next, retest: `<div class="wcard" id="rt"><h3>Monthly retest</h3>${lines.length ? lines.map(l => `<p>${esc(l)}</p>`).join('') : '<p class="hint">A few numbers once a month, compared only with your own last ones. It also shows whether the thing that held you back has changed.</p>'}${form}</div>` });
  if (RT.open) steppers($('rt-steps'), rtTests().map(([k, l]) => ({ id: 'rt' + k, label: l, get: () => RT.v[k] ?? 0, set: v => { RT.v[k] = Math.round(v); }, step: k === 'hollow' ? 5 : 1, min: 0, max: 600 })));
}
$('pr-focus').addEventListener('click', e => {
  const id = e.target.closest('button')?.id;
  if (id === 'rt-go') { const l = retestState(live('retest'), today()).last; RT.open = true; RT.v = {}; for (const [k] of rtTests()) if (l?.[k] != null) RT.v[k] = l[k]; document.activeElement?.blur(); drawFocus(); }
  if (id === 'rt-x') { RT.open = false; document.activeElement?.blur(); drawFocus(); }
  if (id === 'rt-save') {
    const v = Object.fromEntries(rtTests().map(([k]) => [k, RT.v[k] || null]).filter(x => x[1])); if (!Object.keys(v).length) { toast('Put in at least one number'); return; }
    const { list, best } = focusNow(); RT.open = false; document.activeElement?.blur();
    undoable('Test saved', () => put({ kind: 'retest', day: today(), best, on: list.find(x => x.k !== 'sore')?.t || null, ...v })); drawFocus();
  }
});

// a spot you marked as sore or sharp outranks a rosier answer at the check-in, so every screen gives the same advice
function withSore(check) { const v = worstNow(niggles(), today()); return check && v >= 2 ? { ...check, fingers: Math.min(+check.fingers || 3, v === 3 ? 1 : 2) } : check; }
function drawReady() {
  const t = today(), checks = live('check'), climbs = live('climb'), raw = checks.find(c => c.day === t); let check = withSore(raw);
  $('hg-sore').innerHTML = sorePrompt(+check?.fingers || 3) || '<a class="nudge" href="#hand">Sore finger? Mark it on a hand<b>›</b></a>'; drawVoice();
  if (!$('v-hand').hidden) drawHand();
  const fRecs = [...live('hang'), ...live('hangs'), ...live('train')], best = maxGrade(live('climb'), t, dayAdd) ?? db.me.g0 ?? null, loads = [...live('climb'), ...fRecs].map(x => ({ day: x.day, kind: x.kind, type: x.type, rpe: +x.rpe || 0, top: x.hard ?? -1, ...fingerLoad(x, best) })).filter(l => l.fl > 0);
  TUNE = tune({ checks, climbs, loads: topLoads(loads, best), best, fade: stamina(climbs.filter(c => c.day < t && c.day >= dayAdd(t, -180))).fade, today: t, dayAdd, off: db.me.notme || [] });
  drawShelf(); drawEat();
  const u = usualDay(checks, t); drawFeel(raw, u);
  // no check-in yet: once Send knows your usual day it plans for that, says so, and changes with one tap. The guess is never stored.
  if (!raw && u.own) check = withSore({ kind: 'check', day: t, ...u.v });
  if (!check) {
    LEARNED = learnNow(checks, loads, climbs); drawKnows();
    $('hg-ready').innerHTML = '<div><b>Ready to hang?</b><small>Check in on Home to see your finger score. On a usual day it is one tap.</small></div><span>›</span>';
    R = null; $('r-why').innerHTML = ''; makePlan(null, loads, best); drawYou();
    $('r-card').innerHTML = '';
    return;
  }
  const acts = live('act'), sessions = [...climbs, ...live('train'), ...acts, ...live('hangs')].filter(x => x.rpe);
  const fingerRecs = fRecs;
  const learned = LEARNED = learnNow(checks, loads, climbs);
  R = readiness({ check, checks, sessions, climbs, fingerRecs, hangLoad: maxHangLoad(live('hang'), bw(), t), learned, gap: TUNE.gap, ready: TUNE.ready, noMax: noMax(), first: !!gentle()?.first, mins: db.me.sessMin, today: t, dayAdd }); const r = R.climb, fr = R.finger;
  // keep the morning's scores with the check-in, so Send can later see how scores relate to your sessions
  if (raw && !raw.sc && check === raw) { raw.sc = [r.score, fr.score]; raw.upd = Date.now(); raw.dirty = true; saveLocal(); pushSoon(); }
  const LEARN = `<p class="hint">Finger fatigue now: ${fr.fatigue} points (a big session for you ≈ ${fr.ref}; it halves every ${fr.half} h).</p><button type="button" class="link" data-go="knows">What Send knows about you</button>`;
  $('hg-ready').innerHTML = `<i class="sc ${fr.band}">${fr.score}</i><div><b>${esc(fr.title)}</b><small>${esc(fr.band === 'ok' && !noMax() ? 'Before you climb, once you are warm.' : fr.plan[0]?.[1] || '')}</small></div><span>›</span>`;
  $('hg-ready').className = 'hg-ready ' + fr.band;
  const lab = x => x.kind === 'act' ? actLabel(x) : x.kind === 'climb' ? x.type : x.focus;
  const recent = sessions.filter(x => x.day >= dayAdd(t, -1)).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 3)
    .map(x => `${x.day === t ? 'Today' : 'Yesterday'}: ${lab(x)}, ${x.min} min, ${EFFORT[x.rpe]}.`);
  r.why.unshift(...recent);
  const unrated = [...acts, ...live('hangs'), ...live('climb').filter(x => x.src === 'Apple Health')].filter(x => !x.rpe && x.day >= dayAdd(t, -3)).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 2);
  const ask = unrated.map(x => `<div class="ask"><span>How hard was <b>${esc(actLabel(x))}</b>, ${esc(fmtD(x.day))}, ${x.min} min?</span>${rateChips(x)}</div>`).join('');
  makePlan(check, loads, best); drawYou(); drawKnows();
  // keep what Send suggested this morning, so it can later see whether the advice was any good
  if (raw && !raw.adv) { const a = adviceOf(PLAN, R); if (a) { raw.adv = a; raw.upd = Date.now(); raw.dirty = true; saveLocal(); pushSoon(); } }
  // one optional question about the last session, only when nothing else is being asked
  const fitOf = !ask && askFit(climbs, t, dayAdd, !!wallGet() && wallGet().phase !== 'done');
  const fitAsk = fitOf ? `<div class="ask fit-q" data-fit="${esc(fitOf.id)}"><span>Was ${fitOf.day === t ? 'today’s' : 'yesterday’s'} session right for you?</span><button type="button" class="x" data-v="skip" aria-label="Skip">${XI}</button><div class="chips fit">${[[-1, 'Too easy'], [0, 'Right'], [1, 'Too much']].map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div></div>` : '';
  // "Hang first, then climb" is the order of the day, not a third job: say it in the heading and list hangs, then climbing
  // Where the week plan asks for less than today's scores allow (a day off, an easier day, or you have already climbed), the week plan leads
  const fv = +check.fingers || 3, d0 = PLAN.days[0], off = d0.type === 'rest' || d0.type === 'support', easier = r.band === 'ok' && (d0.type === 'volume' || d0.type === 'technique');
  const led = d0.type === 'done' || (off && r.band !== 'fix') || easier, [dt, dx, dg] = dayText(d0, PLAN.ctx);
  const both = !led && r.plan[0]?.[0] === 'Hang first, then climb';
  const steps = led ? [[dt, off ? PLAN.why + ' ' + dx : easier && PLAN.hMax ? dx + ' Your hard days are elsewhere this week.' : dx, dg, d0.focus], ...(d0.type === 'done' && PLAN.next ? [['Next climbing day', new Date(PLAN.next.day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' }) + ': ' + dayText(PLAN.next, PLAN.ctx)[0].toLowerCase() + '.', 'plan']] : []), ...(fr.forecast ? [] : fr.plan)] : both ? [...fr.plan, ...r.plan.slice(1)] : [...r.plan, ...fr.plan];
  const plan = steps.map(([a, b, g, tpl]) => [a, b, g === 'climb' && d0.type !== 'done' ? 'start' : g, tpl]).map(([a, b, go, tpl]) => `<li${go ? ` data-go="${go}" role="button" tabindex="0"` : ''}${tpl ? ` data-tpl="${esc(tpl)}"` : ''}><b>${esc(a)}</b><p>${esc(b)}</p>${go ? '<span aria-hidden="true">›</span>' : ''}</li>`).join('');
  $('r-card').innerHTML = `${ask}${fitAsk}<div class="hrow"><h2>${both ? 'Hang first, then climb' : 'Today'}</h2>${raw && !ckEdit ? '<button class="link" id="r-edit" type="button">Change how you feel</button>' : ''}</div><ul class="todo">${plan}</ul>${both ? '<p class="hint">Or split them across two days.</p>' : ''}${led && off && r.score >= 55 && fv > 1 ? '<button type="button" class="link" id="r-climb">Climb today anyway</button>' : ''}${sorePrompt(fv)}${healing(fr, t, dayAdd)}`;
  $('r-why').innerHTML = `<details class="more why"><summary>How Send worked this out</summary>${raw ? '' : '<p>You haven’t checked in, so this goes by a usual day for you.</p>'}<p><b>Climb ${r.score} of 100.</b> ${esc(r.why.join(' ') || 'From your check-in.')}</p><p><b>Fingers ${fr.score} of 100.</b> ${esc(fr.why.join(' '))}</p>${LEARN}${R_RESEARCH}</details>`;
}
// the climber, the sentence under it, and what a tapped body part says (drawing code in home.js)
function drawYou() {
  const t = today(), climbs = live('climb'), raw = live('check').find(c => c.day === t), u = usualDay(live('check'), t), check = withSore(raw || (u.own ? { fingers: u.v.fingers } : null)), fv = +check?.fingers || 3; let st = stateOf(R, fv);
  const d0 = PLAN?.days[0].type, sends = climbs.filter(c => c.day === t).flatMap(c => c.sends || []);
  if ((st === 'fresh' || st === 'steady') && (d0 === 'rest' || d0 === 'support')) st = 'off';   // fresh enough, but the week plan has a day off
  const ctx = { climbs, R, fingers: fv, GR, today: t, goal: db.me.goal, name: db.me.name, begin: !$('h-start').hidden, hour: new Date().getHours(), sends, project: PLAN?.ctx.project, easy: d0 === 'volume' || d0 === 'technique', dayOff: d0 === 'rest' || d0 === 'support', next: PLAN?.next && new Date(PLAN.next.day + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' }) };
  // the holds stay put all day: they go by your best before today
  const b = bests(climbs.filter(c => c.day < t)).at(-1), grades = onWall(b?.g ?? db.me.g0, GR.length), bestDay = b && new Date(b.day + 'T12:00').toLocaleDateString('en-GB', { month: 'short', ...(b.day.slice(0, 4) === t.slice(0, 4) ? {} : { year: '2-digit' }) });
  const svg = wallSvg({ state: st, grades, GR, best: b?.g ?? null, bestDay, goal: db.me.goal, sends }), at = perch(st, grades, b?.g ?? db.me.g0, sends), to = pose(st, at), was = drawYou.pose;
  if (drawYou.last !== svg) { const f = document.activeElement?.dataset?.send; drawYou.last = svg; drawYou.pose = null; $('h-you').innerHTML = svg; if (f) $('h-you').querySelector(`[data-send="${f}"]`)?.focus({ preventScroll: true }); }   // redraw only when something changed
  if (JSON.stringify(drawYou.pose) !== JSON.stringify(to)) { swing($('h-you').querySelector('.me'), was, to, $('v-home').hidden || matchMedia('(prefers-reduced-motion: reduce)').matches); drawYou.pose = to; }
  document.body.dataset.day = sends.length ? 'done' : { fresh: 'fresh', steady: 'steady', tired: 'tired', wait: 'wait' }[st] || 'rest'; tint();
  const protein = round(live('food').filter(x => x.day === t).reduce((a, x) => a + x.protein, 0));
  if (part) {
    const move = live('move').filter(x => !x.ref && x.climbSec).sort((a, b) => b.upd - a.upd)[0];
    const [txt, btn, go] = partText(part, { R, protein, target: proTarget(), move });
    $('h-say').innerHTML = `<p>${esc(txt)}</p><button type="button" class="link" data-go="${go}">${btn}</button>`;
  } else $('h-say').innerHTML = `<p>${esc(headline(st, ctx))}</p>`;
  const nums = $('h-nums'); nums.hidden = !R || !raw;
  if (R) nums.innerHTML = readouts({ R, protein, target: proTarget(), today: t, dayAdd }).map(([p, l, w, v, k]) => `<button type="button" data-part="${p}" aria-pressed="${part === p}" class="${k}"><span>${esc(l)}</span><b>${esc(w)}</b>${v == null ? '' : `<i class="meter" role="img" aria-label="${Math.round(v)} of 100"><i style="width:${Math.max(4, Math.min(100, v))}%"></i></i>`}</button>`).join('');
}
$('h-nums').onclick = e => { const g = e.target.closest('[data-part]'); if (!g) return; const p = g.dataset.part; part = part === p ? null : p; drawYou(); $('h-nums').querySelector(`[data-part=${p}]`)?.focus({ preventScroll: true }); };
{ const go = e => { const h = e.target.closest('[data-send]'); if (!h) return; e.preventDefault(); logSend(+h.dataset.send, h, today()); };
  $('h-you').addEventListener('click', go); $('h-you').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(e); }); }
// the phone's status bar takes the colour of the screen's top
function tint() { const c = getComputedStyle($('top')).backgroundColor; if (c !== tint.c) { tint.c = c; document.querySelectorAll('meta[name=theme-color]').forEach(m => m.content = c); } }
// your usual day: the middle answer on each line over your last 14 check-ins; before 5 of them, a plain "good"
let CKX = null;   // the line that is open on the check-in
function usualDay(checks, t) {
  const p = checks.filter(c => c.day < t).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14), own = p.length >= 5;
  const v = Object.fromEntries(ITEMS.map(([k]) => { const v = p.map(c => +c[k] || 3).sort((a, b) => a - b); return [k, own ? v[(v.length - 1) >> 1] : 4]; }));
  const last = p[0]; if (last && last.day >= dayAdd(t, -2) && +last.fingers <= 2) v.fingers = Math.min(v.fingers, +last.fingers);   // achy or painful fingers are not assumed gone
  return { own, v };
}
// how you feel, in five words. Tapping one and picking another is the whole check-in; the rest is taken as shown.
function drawFeel(raw, u) {
  const el = $('h-feel'); el.hidden = !!raw && !ckEdit; if (el.hidden || !$('h-start').hidden) { el.hidden = true; el.innerHTML = ''; return; }
  const at = k => CK[k] ?? raw?.[k] ?? u.v[k], it = ITEMS.find(([k]) => k === CKX);
  el.innerHTML = `${raw ? '<div class="hrow"><h2>How you feel</h2><button type="button" class="link" id="r-shut">Done</button></div>' : u.own ? '<div class="fl-top"><p>This is for a usual day. Different? Tap it.</p><button type="button" id="r-usual">Spot on</button></div>' : '<div class="fl-top"><p>How are you today? Tap anything that’s off.</p><button type="button" class="pri" id="r-usual">All good</button></div>'}
   <div class="feel">${ITEMS.map(([k, l, w]) => `<button type="button" data-cx="${k}" aria-expanded="${CKX === k}" class="${at(k) <= 2 ? 'low' : ''}"><span>${l}</span><b>${w[at(k) - 1]}</b></button>`).join('')}</div>
   ${it ? `<div class="chips fit feelw" data-ck="${it[0]}" role="group" aria-label="${it[1]} today">${it[2].map((w, i) => `<button type="button" data-v="${i + 1}" aria-pressed="${at(it[0]) === i + 1}">${w}</button>`).join('')}</div>` : ''}`;
}
function saveCheck(quiet) {
  const checks = live('check'), old = checks.find(c => c.day === today()), u = usualDay(checks, today()), v = { ...u.v, ...(old ? Object.fromEntries(ITEMS.map(([k]) => [k, old[k]])) : {}), ...CK }, quick = ITEMS.every(([k]) => v[k] === u.v[k]);
  const rec = { ...(old || {}), kind: 'check', day: today(), ...v }; delete rec.sc; if (quick) rec.quick = true; else delete rec.quick; if (!sessOf(today())) delete rec.adv;
  CKX = null; Object.keys(CK).forEach(k => delete CK[k]); put(rec); if (quiet) return;
  if (old) toast('Updated'); else toast(quick ? 'Checked in' : 'Got it. Today is planned around that', () => { const c = live('check').find(x => x.day === today()); if (c) put({ ...c, deleted: true }); });
}
$('h-feel').onclick = e => {
  if (e.target.closest('#r-usual')) return saveCheck();
  if (e.target.closest('#r-shut')) { ckEdit = false; CKX = null; drawReady(); return; }
  const x = e.target.closest('[data-cx]'), b = e.target.closest('[data-ck] button'), k = x?.dataset.cx || b?.parentElement.dataset.ck; if (!k) return;
  if (x) { CKX = CKX === k ? null : k; drawReady(); } else { CK[k] = +b.dataset.v; saveCheck(); }
  $('h-feel').querySelector(`[data-cx=${k}]`)?.focus({ preventScroll: true });
};
$('r-card').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('li[data-go]')) e.target.click(); });
$('r-card').addEventListener('click', e => {
  const fq = e.target.closest('[data-fit] button'); if (fq) { const x = db.items.find(i => i.id === fq.closest('[data-fit]').dataset.fit), v = fq.dataset.v; if (x) undoable(v === 'skip' ? 'Skipped' : 'Thanks, Send will use that', () => put({ ...x, fit: v === 'skip' ? null : +v })); return; }
  if (e.target.closest('#r-climb')) { fixDay(today(), 'climb'); toast('Today is now a climbing day'); return; }
  if (e.target.closest('#r-edit')) { ckEdit = true; drawReady(); $('h-feel').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
});

/* ================= WHAT SEND KNOWS ABOUT YOU (advice.js works it out, knows.js draws it) ================= */
let LEARNED = null;
const learnNow = (checks, loads, climbs) => learn({ checks, loads, climbs, scores: checks.filter(c => c.sc).map(c => ({ day: c.day, climb: c.sc[0] })), today: today(), dayAdd, off: isOff('half') });
function drawKnows() {
  if ($('v-knows').hidden || !LEARNED) return;
  const t = today(), climbs = live('climb'), checks = live('check'), best = maxGrade(climbs, t, dayAdd), recs = [...climbs, ...live('hang'), ...live('hangs'), ...live('train')];
  const loads = topLoads(recs.map(x => ({ day: x.day, kind: x.kind, type: x.type, rpe: +x.rpe || 0, top: x.hard ?? -1, ...fingerLoad(x, best) })).filter(l => l.fl > 0), best);
  const changed = [...TUNE.facts], seen = [], half = LEARNED.facts.filter(f => f[3] === 'half'), st = suits(climbs, dayAdd(t, -84));
  if (half.length) changed.push({ key: 'half', text: `Your fingers recover ${half[0][1] === 'like the default' ? 'at about the speed Send expected' : half[0][1].split(' ')[0] + ' than Send expected'}`, change: `Your finger score now uses your own speed${half[1] ? '. ' + half[1][0] : ''}`, from: `${LEARNED.n} check-ins`, w: half[0][2], off: isOff('half') });
  if (st.weak) changed.push({ key: 'weak:' + st.weak, text: `${styleName(st.weak)[0].toUpperCase() + styleName(st.weak).slice(1)} are where you have most to gain`, change: 'Easier days and drills lean towards them', from: `${(st.wall[st.weak] || st.hold[st.weak]).n} problems`, w: (st.wall[st.weak] || st.hold[st.weak]).n / 30, off: isOff('weak:' + st.weak) });
  if (st.strong) seen.push({ text: `${styleName(st.strong)[0].toUpperCase() + styleName(st.strong).slice(1)} suit you`, from: `${(st.wall[st.strong] || st.hold[st.strong]).n} problems` });
  const raw = learnPortions(live('food').filter(x => x.parts), { today: t, dayAdd }), pf = portionFacts(raw, c => (byCode(c)?.en || c).split(',')[0]);
  if (pf.length && !FOODS.length && !foodsP) loadFoods();   // for the names
  if (pf.length) changed.push({ key: 'portions', text: 'Your portions differ from the photo guesses', change: pf.slice(0, 3).join('. '), from: `${live('food').filter(x => x.parts && x.edited).length} meals you corrected`, w: .5, off: isOff('portions') });
  const dull = Object.keys(db.me.dskip || {}).filter(id => db.me.dskip[id] >= 3 && !drillLog().some(d => d.id === id)).map(id => DRILLS.find(d => d.id === id)?.name).filter(Boolean);
  if (dull.length) changed.push({ key: 'drills', text: `You keep skipping ${dull.length === 1 ? 'one drill' : dull.length + ' drills'}`, change: `${dull.join(', ')} now ${dull.length === 1 ? 'comes' : 'come'} up last`, from: 'your taps', w: .6, off: isOff('drills') });
  { const g = gentleOf(db.me, t, dayAdd); if (g) changed.push({ key: 'gentle', text: g.stage === 'new' ? 'You are new to climbing' : 'You are back after a break', change: `No max hangs until ${fmtD(g.until)}, and ${g.first ? 'no hard days until ' + fmtD(g.firstUntil) : 'one hard day a week at most'}`, from: 'your own answer', w: 1, off: isOff('gentle') }); }
  const sec = secondPart();
  if (sec !== 'food') changed.push({ key: 'second', text: `After climbing, you use ${PARTN[sec]} most`, change: 'It comes first after Climbs on Home', from: 'the last 8 weeks', w: 1, off: isOff('second') });
  for (const [a, b, w, k] of LEARNED.facts) if (!k && !/^No clear link|finger-load/.test(a)) seen.push({ text: a, from: b, w });
  const h = adviceHistory({ checks, climbs, loads, today: t, dayAdd }), timed = climbs.filter(c => (c.probs || []).some(p => p.t?.length)).length, fits = climbs.filter(c => c.fit != null).length;
  const todo = [['How fast your fingers recover: morning check-ins', LEARNED.n, 14], ['How much is right for you: sessions you rated', fits, 11], ['How long to rest and climb: guided sessions', timed, 6], ['Which walls suit you: problems with the wall marked', climbs.filter(c => c.day >= dayAdd(t, -84)).flatMap(c => c.probs || []).filter(p => p.w && p.n).length, 24], ['Whether the advice works: days with a check-in', h.length, 7]].map(([text, have, need]) => ({ text, have, need })).filter(x => x.have < x.need);
  $('kn-body').innerHTML = knowsHtml({ changed, seen, todo, report: adviceReport(h) });
}
$('kn-body').onclick = e => { const b = e.target.closest('[data-notme]'); if (!b) return; const k = b.dataset.notme, a = db.me.notme || [], no = a.includes(k); setMe({ notme: no ? a.filter(x => x !== k) : [...a, k] }); toast(no ? 'Send uses it again' : 'Send will leave that alone'); };

// The shelf on Home: every part of Send. What you use most after climbing comes second (secondButton in advice.js).
const PARTN = { climb: 'Climbs', food: 'Food', hang: 'Fingers', train: 'Train', move: 'Film' };
const secondPart = () => secondButton(usedDays(db.items, today(), dayAdd), 'food');
function drawShelf() {
  const s = isOff('second') ? 'food' : secondPart(), html = [...new Set(['climb', s, 'food', 'hang', 'train', 'move'])].map(k => `<a href="#${k}" class="sf-${k}"><i><svg class="art" viewBox="0 0 96 56" aria-hidden="true"><use href="#art-${k}"/></svg></i>${PARTN[k]}</a>`).join('');
  if (drawShelf.last !== html) { drawShelf.last = html; $('h-shelf').innerHTML = html; }
}

/* ================= STRAVA ================= */
// The refresh token stays on this phone (localStorage), never in the synced log. Imported workouts are 'act' records.
const SK = 'send.strava', stGet = () => { try { return JSON.parse(localStorage.getItem(SK)); } catch { return null; } };
// older entries hold any number from 1 to 10: show the nearest word
const rateChips = x => `<div class="chips rate" data-rate="${esc(x.id)}">${RATE.map(([v, w]) => `<button type="button" data-v="${v}" aria-pressed="${!!x.rpe && nearRate(x.rpe) === v}">${w}</button>`).join('')}</div>`;
const actLabel = x => x.kind === 'climb' ? x.type : x.kind === 'hangs' ? 'Hangboard: ' + (x.name || 'session') : `${x.sport.replace(/([a-z])([A-Z])/g, '$1 $2')}${x.km ? ' ' + x.km + ' km' : ''}`;
document.addEventListener('click', e => {
  const rr = e.target.closest('[data-rerate]'); if (rr) { const x = db.items.find(i => i.id === rr.dataset.rerate); if (x) put({ ...x, rpe: null, rpeAuto: false, rpeManual: true }); return; }
  const b = e.target.closest('[data-rate] button'); if (!b) return;
  const x = db.items.find(i => i.id === b.parentElement.dataset.rate); if (x) put({ ...x, rpe: +b.dataset.v });
});
function drawStrava() {
  const st = stGet(), on = !!st?.refresh;
  $('st-go').hidden = on; $('st-now').hidden = !on; $('st-off').hidden = !on;
  if (on) $('st-st').textContent = `Connected${st.name ? ' as ' + st.name : ''}.${st.last ? ' Last import ' + new Date(st.last).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : ''} Rate each workout's effort so it counts.`;
}
async function importStrava(quiet) {
  const st = stGet(); if (!st?.refresh || importStrava.busy) return;
  importStrava.busy = true; if (!quiet) toast('Importing from Strava…');
  try {
    const r = await fetch('/api/strava', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh: st.refresh, after: st.since ? st.since - 3 * 864e2 : 0 }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Strava import failed.');
    let n = 0, since = st.since || 0;
    for (const a of d.items) {
      const id = 'strava-' + a.id, old = db.items.find(x => x.id === id);
      since = Math.max(since, Math.floor(new Date(a.start).getTime() / 1000) || 0);
      if (old?.deleted) continue;
      const rec = { ...(old || {}), id, kind: 'act', day: a.start.slice(0, 10), src: 'Strava', name: a.name, sport: a.sport, min: a.min, km: a.km, elev: a.elev, hr: a.hr, rpe: old?.rpe ?? null };
      if (old && ['day', 'name', 'sport', 'min', 'km'].every(k => old[k] === rec[k])) continue;
      rec.upd = Date.now(); rec.dirty = true; if (old) Object.assign(old, rec); else { db.items.push(rec); n++; }
    }
    localStorage.setItem(SK, JSON.stringify({ ...st, refresh: d.refresh || st.refresh, since, last: Date.now() }));
    saveLocal(); pushSoon(); render();
    if (!quiet || n) toast(n ? `${n} new workout${n > 1 ? 's' : ''} from Strava` : 'Up to date');
  } catch (e) { if (!quiet) toast(e.message); }
  importStrava.busy = false; drawStrava();
}
$('st-go').onclick = () => { const s = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('send.strava.state', s); location.href = '/api/strava?op=start&state=' + s; };
$('st-now').onclick = () => importStrava(false);
$('st-off').onclick = () => { localStorage.removeItem(SK); drawStrava(); toast('Disconnected. Imported workouts stay. To revoke fully: Strava > Settings > My Apps.'); };

/* ================= APPLE HEALTH (via the user's Shortcut + clipboard) ================= */
// Effort from average heart rate, when your age is set: % of predicted max heart rate (Tanaka et al. 2001,
// J Am Coll Cardiol 37:153, PMID 11153730: 208 - 0.7 x age), banded into the five heart-rate zones
// used by Edwards' TRIMP (50-60, 60-70, 70-80, 80-90, 90-100%). Turning a zone into a 1-10 effort is this app's own
// rough mapping, so these are marked "from heart rate" and you can change them.
const hrEffort = hr => { const age = +db.me.age; if (!hr || !age) return null; const p = hr / (208 - .7 * age); return p < .6 ? 2 : p < .7 ? 3 : p < .8 ? 5 : p < .9 ? 7 : 9; };
const isClimb = sport => /climb|boulder/i.test(sport || '');
function autoEffort() {
  let n = 0;
  for (const x of db.items) if (!x.deleted && x.src === 'Apple Health' && x.rpe == null && !x.rpeManual && x.hr && !isClimb(x.sport)) { const r = hrEffort(x.hr); if (r) { x.rpe = r; x.rpeAuto = true; x.upd = Date.now(); x.dirty = true; n++; } }
  // workouts tracked as climbing on the watch belong in Climb, not Off-wall
  for (const x of db.items) if (!x.deleted && x.kind === 'act' && x.src === 'Apple Health' && isClimb(x.sport)) { Object.assign(x, { kind: 'climb', type: 'Climbing (watch)', sends: [], hard: null, notes: '' }); x.upd = Date.now(); x.dirty = true; n++; }
  if (n) { saveLocal(); pushSoon(); }
}
async function importHealth(text) {
  const { parseWorkouts } = await import('./health.js'), { items, bad } = parseWorkouts(text);
  if (!items.length) { toast(bad.length ? 'Could not read those lines: check the Shortcut text' : 'Nothing to import'); return false; }
  let n = 0, fixed = 0;
  for (const a of items) {
    const id = 'health-' + a.start + '-' + a.sport.toLowerCase().replace(/[^a-z]/g, ''), old = db.items.find(x => x.id === id);
    // already imported: correct the measured fields (earlier versions misread "3,290 secs"), keep your rating
    // deleted earlier (for example to re-import): pasting again brings it back with the new numbers
    if (old?.deleted) { Object.assign(old, { deleted: false, min: a.min, km: a.km, kcal: a.kcal, hr: a.hr, rpe: isClimb(a.sport) ? null : hrEffort(a.hr), rpeAuto: !isClimb(a.sport) && !!hrEffort(a.hr), rpeManual: false, upd: Date.now(), dirty: true }); n++; continue; }
    if (old) { if (old.min !== a.min || old.km !== a.km || old.kcal !== a.kcal || old.hr !== a.hr) { Object.assign(old, { min: a.min, km: a.km, kcal: a.kcal, hr: a.hr, upd: Date.now(), dirty: true }); if (old.rpeAuto) { old.rpe = null; old.rpeAuto = false; } fixed++; } continue; }
    // climbing: average heart rate is diluted by rests between attempts and does not reflect finger load, so you rate those
    const r = isClimb(a.sport) ? null : hrEffort(a.hr), base = { id, day: a.day, start: a.start, src: 'Apple Health', name: a.sport, sport: a.sport, min: a.min, km: a.km, kcal: a.kcal, hr: a.hr, rpe: r, rpeAuto: !!r, upd: Date.now(), dirty: true };
    db.items.push(isClimb(a.sport) ? { ...base, kind: 'climb', type: 'Climbing (watch)', sends: [], hard: null, notes: '' } : { ...base, kind: 'act' }); n++;
  }
  localStorage.setItem('send.healthAt', Date.now());
  saveLocal(); pushSoon(); render(); autoJoin();
  autoEffort(); const left = db.items.filter(x => x.src === 'Apple Health' && !x.deleted && x.rpe == null).length;
  toast(n ? `${n} new workout${n > 1 ? 's' : ''}${fixed ? `, ${fixed} corrected` : ''}${left ? '. Rate the ones without heart rate.' : ', effort from heart rate.'}` : fixed ? `${fixed} workout${fixed > 1 ? 's' : ''} corrected` : 'Already up to date');
  if (n && items.every(a => isClimb(a.sport))) location.hash = 'climb';
  else if (n) { location.hash = 'train'; setTimeout(() => $('l-act-h').scrollIntoView({ behavior: 'smooth' }), 150); }
  return true;
}
async function pasteHealth() {
  try { const t = await navigator.clipboard.readText(); if (t?.trim() && await importHealth(t)) return; } catch { }
  location.hash = 'set'; $('hk-box').hidden = false; setTimeout(() => $('hk-text').focus(), 100);
}
$('hk-paste').onclick = pasteHealth; $('hk-paste2').onclick = pasteHealth;
$('hk-go').onclick = async () => { if (await importHealth($('hk-text').value)) { $('hk-text').value = ''; $('hk-box').hidden = true; } };

/* ================= RENDER ================= */
function drawDays(days, mx, hot) {
  const svg = $('h-chart'), W = svg.clientWidth || 340, H = 120, base = 96, cw = W / days.length;
  let g = `<path d="M0 ${base + .5}H${W}" stroke="var(--line)"/>`;
  days.forEach(([d, v], i) => {
    const x = i * cw + cw / 2, h = v ? Math.max(3, v / mx * 80) : 0, wd = new Date(d + 'T12:00');
    if (h) g += `<path d="M${x} ${base}V${base - h}" stroke="${hot(i, v) ? 'var(--hot)' : 'var(--sage)'}" stroke-width="${Math.min(10, cw * .42)}" stroke-linecap="round"/>`;
    else g += `<circle cx="${x}" cy="${base}" r="1.6" fill="var(--line)"/>`;
    if (i % 2 === 1 || i === days.length - 1) g += `<text x="${x}" y="${H - 6}" text-anchor="middle">${i === days.length - 1 ? 'today' : wd.toLocaleDateString('en-GB', { weekday: 'short' }) + ' ' + wd.getDate()}</text>`;
  });
  if (!days.some(x => x[1])) g += `<text x="${W / 2}" y="52" text-anchor="middle">Your sessions will draw here</text>`;
  svg.innerHTML = g; drawDays.last = [days, mx, hot];
}
new ResizeObserver(() => drawDays.last && drawDays(...drawDays.last)).observe($('h-chart'));
const loadOf = x => (+x.min || 0) * (+x.rpe || 0);
function li(x, main, sub) { return `<li><div><b>${main}</b><small>${sub}</small></div><button class="x" data-rm-id="${esc(x.id)}" aria-label="Delete">${XI}</button></li>`; }
document.addEventListener('click', e => { const b = e.target.closest('[data-rm-id]'); if (!b) return;
  const page = b.matches('#pj-del, #s-body [data-rm-id]'), x = db.items.find(i => i.id === b.dataset.rmId), joined = x?.kind === 'climb' && x.joined?.length;
  // deleting a joined watch workout keeps the problems you tapped
  undoable(joined ? 'Watch workout deleted. Your own log is kept.' : 'Deleted', () => { if (joined) splitJoin(x, true); remove(b.dataset.rmId); }); if (page) { toast.keep = true; location.replace('#climb'); } });   // the Undo stays up on the page you land on
// a little chalk puff where you tapped a send
function puff(el) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect(), box = document.createElement('div'); box.className = 'puff'; box.style.left = r.left + r.width / 2 + 'px'; box.style.top = r.top + r.height / 2 + 'px';
  box.innerHTML = Array.from({ length: 9 }, (_, i) => `<i style="--a:${i * 40 + Math.round(Math.random() * 20)}deg;--d:${18 + Math.round(Math.random() * 16)}px"></i>`).join('');
  document.body.appendChild(box); setTimeout(() => box.remove(), 800);
}
export function render() {
  autoEffort();
  const t = today(), climbs = live('climb'), trains = live('train'), acts = live('act'), all = [...climbs, ...trains, ...acts];
  $('h-date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const sum = (a, b) => all.filter(x => x.day > dayAdd(t, -b) && x.day <= dayAdd(t, -a)).reduce((s, x) => s + loadOf(x), 0);
  const wk = sum(0, 7), prev = sum(7, 14);
  $('h-load').textContent = !wk && !prev ? '' : !prev ? 'Your first week. Next week Send can compare.' : wk > prev * 1.1 ? `A bigger week than the one before, by ${round((wk - prev) / prev * 100)}%.` : wk < prev * .9 ? `A lighter week than the one before, by ${round((prev - wk) / prev * 100)}%.` : 'About the same as the week before.';
  const foods = live('food').filter(x => x.day === F.day), tot = foods.reduce((a, x) => ({ k: a.k + x.kcal, p: a.p + x.protein, c: a.c + x.carb, f: a.f + x.fat }), { k: 0, p: 0, c: 0, f: 0 });
  const pt = proTarget(), kt = +db.me.kcal || 0;
  const days = []; for (let i = 13; i >= 0; i--) { const d = dayAdd(t, -i); days.push([d, all.filter(x => x.day === d).reduce((a, x) => a + loadOf(x), 0)]); }
  const mx = Math.max(1, ...days.map(x => x[1]));
  const hot = (i, v) => { const prior = days.slice(Math.max(0, i - 7), i).map(x => x[1]).filter(Boolean); const a = prior.reduce((s, x) => s + x, 0) / (prior.length || 1); return prior.length >= 2 && v > 1.5 * a; };
  drawDays(days, mx, hot);
  { const rt = retestState(live('retest'), t), due = !!(rt.last && rt.due); $('tab-you').classList.toggle('due', due); $('tab-you').setAttribute('aria-label', due ? 'You, monthly retest due' : 'You'); }
  $('l-climb').innerHTML = climbs.sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd).slice(0, drawClimb.past ? 60 : 5).map(climbLi).join('') + (climbs.length > 5 && !drawClimb.past ? '<li><button type="button" class="link" data-past>Older sessions</button></li>' : '') || '<li class="hint">No sessions yet.</li>';
  drawClimb(); drawProj(); drawStart(); if (!$('v-wall').hidden && W.s?.phase === 'done') drawWall(); if (!$('v-project').hidden && !J.play) drawProject(); if (!$('v-progress').hidden) drawProgress();
  $('l-hang').innerHTML = [...live('hang'), ...live('hangs')].sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd).slice(0, 30).map(x => x.kind === 'hangs'
    ? (x.rpe ? li(x, `${esc(fmtD(x.day))} · ${esc(x.name)}`, `${x.sets} × ${x.reps} · ${x.on} s on · ${x.min} min · ${EFFORT[x.rpe]}`) : `<li><div><b>${esc(fmtD(x.day))} · ${esc(x.name)}</b><small>${x.sets} × ${x.reps} · ${x.on} s on · how hard was it?</small>${rateChips(x)}</div></li>`)
    : li(x, `${esc(fmtD(x.day))} · ${round(pct(x))}%`, `${x.edge} mm ${esc(x.grip.toLowerCase())} · ${esc(x.hand.toLowerCase())} · ${x.time} s · ${x.add > 0 ? '+' : ''}${x.add} kg at ${x.bw} kg`)).join('') || '<li class="hint">No tests yet.</li>';
  $('l-train').innerHTML = trains.sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd).slice(0, 30).map(x => li(x, `${esc(longD(x.day))}`, `${esc(focusName(x.focus))} · ${x.min} min · felt ${EFFORT[x.rpe] || '–'}<br>${x.rows.map(r => esc(exTxt(r))).join(', ')}`)).join('') || '<li class="hint">No sessions yet.</li>';
  const M = [['Protein', tot.p, pt, 'g'], ['kcal', tot.k, kt, ''], ['Carbs', tot.c, 0, 'g'], ['Fat', tot.f, 0, 'g']];
  // a ring only where there is a target to fill; the rest are plain numbers
  $('f-macros').innerHTML = M.map(([n, v, tg, u]) => tg ? `<div class="macro"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="tr" cx="32" cy="32" r="27"/><circle class="pr" cx="32" cy="32" r="27" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${1 - Math.min(1, v / tg)}"/></svg><b>${round(v)}${u && ' ' + u}</b><span>${n}<br>of ${tg}${u && ' ' + u}</span></div>` : `<div class="macro c"><b>${round(v)}${u && ' ' + u}</b><span>${n}</span></div>`).join('');
  drawFoodHelp(tot, pt, kt);
  $('l-food').innerHTML = foods.sort((a, b) => a.upd - b.upd).map(x => { const can = (x.parts?.length && FOODS.length) || foodOf(x.key);
    return `<li><div${can ? ` data-edit="${esc(x.id)}" role="button" tabindex="0"` : ''}><b>${esc(shortName(x.name))}</b><small>${esc(x.meal)} · ${can ? `<u>${esc(x.amount)}</u>` : esc(x.amount)} · ${round(x.protein)} g protein · ${round(x.kcal)} kcal</small></div><button class="x" data-rm-id="${esc(x.id)}" aria-label="Delete">${XI}</button></li>`; }).join('') || '<li class="hint">Nothing yet. A photo is the quickest way.</li>';
  $('f-dayname').textContent = 'Eaten ' + (F.day === t ? 'today' : F.day === dayAdd(t, -1) ? 'yesterday' : 'on ' + fmtD(F.day));
  { // protein over the last 7 days; days with nothing logged stay empty, because an unlogged day is not a day without food
    const w = [6, 5, 4, 3, 2, 1, 0].map(i => dayAdd(t, -i)).map(d => { const xs = live('food').filter(x => x.day === d); return [d, xs.length ? round(xs.reduce((a, x) => a + x.protein, 0)) : null]; });
    const past = w.slice(0, 6).filter(x => x[1] != null), mx = Math.max(pt * 1.15, 1, ...w.map(x => x[1] || 0)); $('f-week').hidden = past.length < 2;
    $('f-weekbars').innerHTML = w.map(([d, v]) => `<button type="button" data-fday="${d}" aria-label="${esc(fmtD(d))}: ${v == null ? 'nothing logged' : v + ' g protein'}"><span>${v ?? '–'}</span><i class="${pt && v >= pt ? 'ok' : ''}" style="height:${v ? Math.max(3, v / mx * 56) : 2}px"></i><small>${new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'narrow' })}</small></button>`).join('');
    const avg = past.length ? round(past.reduce((a, x) => a + x[1], 0) / past.length) : 0; $('f-weektxt').textContent = `About ${avg} g a day on the ${past.length} days you logged${pt ? `, aiming for ${pt} g` : ''}. Tap a day to add to it.`; }
  $('l-serv').innerHTML = live('serving').sort((a, b) => a.name.localeCompare(b.name)).map(x => li(x, esc(x.label), `${esc(x.name)} · ${unitTxt(x.g, x.key.startsWith('dish:'))}`)).join('') || '<li class="hint">None yet. Pick a food, set the amount, then Save as my serving.</li>';
  { const fac = portionFactors(), n = live('food').filter(x => x.parts && x.edited).length, facts = portionFacts(fac, c => (byCode(c)?.en || c).split(',')[0]);
    $('f-learnst').textContent = n ? `Learning from ${n} photo dish${n > 1 ? "es" : ""} you corrected. A food needs 3 corrections before it shows here; changes are capped at ±50%.` : 'When you change the grams on a photo, Send learns which foods it over- or underestimates for you and adjusts the next photo.';
    $('f-learn').innerHTML = facts.map(f => `<li><small>${esc(f)}</small></li>`).join(''); }
  $('l-dish').innerHTML = live('dish').map(x => li(x, esc(x.name), `${x.ing.map(i => esc(i.en.split(',')[0]) + ' ' + i.g + ' g').join(', ')} · ${round(x.kcal)} kcal, ${round(x.protein)} g protein`)).join('');
  $('l-act-h').hidden = !acts.length;
  $('l-act').innerHTML = acts.sort((a, b) => b.day.localeCompare(a.day)).slice(0, 30).map(x => `<li><div><b>${esc(fmtD(x.day))} · ${esc(actLabel(x))}</b><small>${esc(x.src === 'Apple Health' ? 'Health' : x.name)} · ${x.min} min${x.kcal ? ' · ' + x.kcal + ' kcal' : ''}${x.hr ? ' · ' + x.hr + ' bpm' : ''}${x.rpe ? ' · felt ' + EFFORT[x.rpe] + (x.rpeAuto ? ', going by your heart rate <button class="link" data-rerate="' + esc(x.id) + '">change</button>' : '') : ''}</small>${x.rpe ? '' : rateChips(x)}</div><button class="x" data-rm-id="${esc(x.id)}" aria-label="Delete">${XI}</button></li>`).join('');
  $('m-names').innerHTML = [...new Set([...openProj().map(p => p.name), ...live('move').map(x => x.what).filter(Boolean)])].map(n => `<option value="${esc(n)}">`).join('');
  $('l-move').innerHTML = live('move').sort((a, b) => b.upd - a.upd).slice(0, 20).map(x => li(x, `${esc(fmtD(x.day))}${x.what ? ' · ' + esc(x.what) : ''}${x.ref ? ' · ' + esc(x.who || 'reference') : ''}`, x.climbSec ? `${x.climbSec} s · flow ${x.gie ?? '–'} · ${x.stops} stops · legs led ${x.legUps}/${x.ups} moves` : `${x.frames} frames · straight arms ${x.straightArms}% · open hips ${x.openHips}%`)).join('') || '<li class="hint">Nothing saved yet.</li>';
  drawBegin(); drawReady(); drawStrava(); drawData(); sGoal(); if (document.activeElement !== $('s-name')) $('s-name').value = db.me.name || ''; showS?.(); showG?.(); showPct(); drawSettings(); drawGentleHang(); drawHome(); drawHang(); drawSync();
}

// Safe start: if the last start never finished (the phone froze or was closed on a white screen), don't try again
// blindly. Show a recovery card that saves this phone's copy as a file, so the cause can be found.
const stuck = localStorage.getItem('send.booting');
if (stuck && !location.hash.includes('force')) {
  document.body.insertAdjacentHTML('afterbegin', `<div id="rescue" style="position:fixed;inset:0;z-index:100;background:var(--bg);color:var(--ink);padding:calc(env(safe-area-inset-top) + 24px) 20px 20px;font:16px/1.5 var(--sans)">
    <h2 style="font:400 28px var(--serif);margin:0 0 8px">Send didn't finish starting</h2>
    <p>Your log is safe. Tap <b>Save my data</b> to keep a copy of it, then tap <b>Try again</b>.</p>
    <p><button class="save" id="rs-dl">Save my data</button></p><p><button class="ghost" id="rs-go">Try again</button></p></div>`);
  window.__sendUp = true; document.getElementById('boot-slow')?.remove();
  $('rs-dl').onclick = () => { const raw = localStorage.getItem(LS) || '{}', f = new File([raw], 'send-data-' + today() + '.json', { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] })) navigator.share({ files: [f] }).catch(() => { }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); } };
  window.__bug?.ask('The last start did not finish', '', 'Report this problem?');
  $('rs-go').onclick = () => { localStorage.removeItem('send.booting'); location.reload(); };
  throw new Error('safe start');
}
// On a phone Send can stay open for days. When it comes back on a new day, or after an hour away, the day and meal choices move on with it.
{ let seen = Date.now(), day = today();
  const wakeUp = () => {
    if (document.visibilityState !== 'visible') { seen = Date.now(); return; }
    if (Date.now() - seen > 36e5) { navigator.serviceWorker?.controller?.postMessage('look'); F.meal = mealNow(); fMeal(); }
    if (day !== today()) { day = today(); C.day = O.day = F.day = day; ckEdit = false; CKX = null; part = null; Object.keys(CK).forEach(k => delete CK[k]); cWhen(); oWhen(); fWhen(); render(); }
    seen = Date.now();
  };
  document.addEventListener('visibilitychange', wakeUp); addEventListener('pageshow', wakeUp); }
$('f-weekbars').onclick = e => { const b = e.target.closest('[data-fday]'); if (!b) return; F.day = b.dataset.fday; fWhen(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
localStorage.setItem('send.booting', String(Date.now()));
loadLocal(); route(); render(); window.__sendUp = true; document.getElementById('boot-slow')?.remove();
localStorage.removeItem('send.booting');
if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => { });
// a newer Send has arrived in the background: it is used the next time Send opens, or now with a tap. Never offered in the middle of a session, a hang or filming.
navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'newer' && !run && !$('toast').classList.contains('act') && $('v-wall').hidden && $('v-move').hidden) toast('A newer Send is ready', () => location.reload(), 'Use it now'); });
merged = mergeIdb(); merged.then(sweepPhotos).catch(() => { }); navigator.storage?.persist?.().then(g => { store.persisted = g; }).catch(() => { });
{ const m = localStorage.getItem('send.strava.msg'); if (m) { localStorage.removeItem('send.strava.msg'); setTimeout(() => toast(m), 300); }
  const st = stGet(); if (st?.refresh && (!st.last || Date.now() - st.last > 3 * 36e5)) setTimeout(() => importStrava(!!st.last), 800); }
merged.then(() => initSync({ db, saveLocal, afterSync, drawSync, adopt, askConsent, askJoin, shareWeek, say: toast, cfg: { url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY } }));
