// Accounts and sync. The app works fully offline without them.
// Table `entries` (see supabase/schema.sql): id text, user_id uuid, kind text, upd bigint, deleted bool, body jsonb.
// On the server every id ends in ':' + the account's id, so two people can both have a 'me' row or the same watch workout.
// Rows saved before 26 December 2026 have no ending: they are still read, and the newest copy of an entry wins.
import { CONSENT_V } from './account.js';
const SB_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
let sb = null, user = null, ctx = null, timer = null, busy = false, again = false, lastErr = '', lastSync = 0, invited = null, nudge = null, share = null;   // share: { on } from the server

export const wire = (id, uid) => id + ':' + uid;
export const unwire = (id, uid) => id.endsWith(':' + uid) ? id.slice(0, -uid.length - 1) : id;

async function client() {
  if (sb) return sb;
  const { createClient } = await import(SB_URL);
  return sb = createClient(ctx.cfg.url, ctx.cfg.key, { auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce', detectSessionInUrl: true } });
}
// coming back from Google with a refusal: say it, and tidy the address
function cameBack() {
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), e = q.get('error_description') || h.get('error_description');
  if (!e) return; lastErr = /access_denied|denied/i.test(q.get('error') || h.get('error') || '') ? 'Sign-in was cancelled.' : e; history.replaceState(null, '', location.pathname + '#set'); ctx.say(lastErr);
}
// an invite link (/#join=code): keep the code through the trip to Google, and take it out of the address
const JOIN = 'send.join', joinCode = () => { try { return localStorage.getItem(JOIN) || ''; } catch { return ''; } }, dropJoin = () => { try { localStorage.removeItem(JOIN); } catch { } };
function readLink() {
  const c = /^#join=([\w-]{16,64})$/.exec(location.hash)?.[1]; if (!c) return false;
  try { localStorage.setItem(JOIN, c); } catch { } history.replaceState(null, '', location.pathname + '#home'); return true;
}
// the account that is signed in now takes over the log on this phone (ctx.adopt puts another person's log away first)
async function enter(u) {
  await ctx.adopt(u.id); user = u; invited = null; share = null; nudge = null; ctx.drawSync();
  let { data, error } = await sb.rpc('my_invite');
  if (!error && data === 'no' && joinCode()) {
    ({ data, error } = await sb.rpc('join_send', { p_code: joinCode() }));
    if (!error && data === 'no') ctx.say('That invite link no longer works. Ask for a new one.');
  }
  if (!error) dropJoin();
  if (!error) { invited = data; try { localStorage.setItem('send.ai', data === 'ai' ? '1' : '0'); } catch { } ctx.afterSync(); }
  if (invited === 'no') { ctx.drawSync(); return; }
  const state = sb.rpc('share_state').then(r => { if (user?.id === u.id) { share = r.error ? null : r.data; ctx.drawSync(); } }, () => { });
  sb.rpc('nudge_key').then(r => { if (user?.id === u.id) { nudge = r.error ? null : r.data; ctx.drawSync(); } }, () => { });
  await syncNow(); await state;
  if (user?.id === u.id && lastSync && !lastErr) ctx.shareWeek();   // only from an up-to-date log, never before the first sync
}

export async function initSync(c) {
  ctx = c; if (!ctx.cfg.url || !ctx.cfg.key) return;
  cameBack(); const fresh = readLink();
  addEventListener('hashchange', () => { if (!readLink()) return; if (!user) ctx.askJoin(); else if (invited === 'no') enter(user).catch(e => { lastErr = e.message; ctx.drawSync(); }); else dropJoin(); });
  addEventListener('online', () => user ? syncNow() : start());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  await start(); if (fresh && !user) ctx.askJoin();
}
async function start() {
  try { await client(); const { data } = await sb.auth.getSession(); if (data.session?.user && !user) await enter(data.session.user); }
  catch (e) { lastErr = e.message; } ctx.drawSync();
}

export async function google() {
  await client();
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } });
  if (error) throw new Error(error.message);
}
export async function signIn(email, pw) {
  await client();
  const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });
  if (error) throw new Error(error.message);
  lastErr = ''; await enter(data.user); return 'Signed in';
}
// this phone only; other phones stay signed in
export async function signOut() { try { await sb?.auth.signOut({ scope: 'local' }); } catch { } user = null; invited = null; share = null; nudge = null; lastErr = ''; }
// everything is on the server: true only when nothing on this phone is still waiting to be sent
export async function allSent() { await syncNow(); return !!user && !lastErr && lastSync > 0 && !ctx.db.items.some(x => x.dirty); }
// deletes the account and everything stored for it on the server
export async function deleteAccount() {
  if (!sb || !user) throw new Error('Sign in first'); clearTimeout(timer);
  const { error } = await sb.rpc('delete_me'); if (error) throw new Error('Nothing was deleted: ' + error.message);
  await signOut();
}
// the opt-in weekly summary (share.js). null: not signed in, not agreed, or the database does not have it yet
export const shareInfo = () => user && invited !== 'no' && agreed() ? share : null;
export async function setShare(on) { const { error } = await sb.rpc('share_set', { p_on: on }); if (error) throw new Error(error.message); share = { ...share, on }; }
export async function sendWeek(p) { const { data, error } = await sb.rpc('share_week', { p }); if (error) throw new Error(error.message); if (!data) share = { ...share, on: false }; return data; }
// the climbing-day reminder (remind.js). null: not signed in, not agreed, or reminders are not set up in the database
const call = async (f, a) => { const { error } = await sb.rpc(f, a); if (error) throw new Error('Could not reach the reminders just now. Try again in a minute.'); };
export const nudgeApi = () => user && nudge && invited !== 'no' && agreed() ? { key: nudge, off: ep => call('nudge_off', { p_endpoint: ep }),
  set: (ep, h, days) => call('nudge_set', { p_endpoint: ep, p_hour: h, p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone, p_days: days }) } : null;
export async function token() { if (!sb || !user) return ''; const { data } = await sb.auth.getSession(); return data.session?.access_token || ''; }

export const signedIn = () => !!user;
export const aiOn = () => !!user && localStorage.getItem('send.ai') !== '0';
export function syncState() {
  if (!user) return { signedIn: false, text: lastErr ? 'Sign-in problem: ' + lastErr : joinCode() ? 'You’re invited. Continue with Google to join. Until then, your log is saved on this phone only.' : 'Not signed in. Your log is saved on this phone only.' };
  if (invited === 'no') return { signedIn: true, invited: false, text: `${user.email} has not been invited yet, so nothing is stored online. Ask the person who told you about Send for the invite link, and open it on this phone.` };
  if (!agreed()) return { signedIn: true, asking: true, email: user.email, text: `Signed in as ${user.email}. Nothing is sent until you agree.` };
  const when = lastSync ? new Date(lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'not yet';
  return { signedIn: true, text: `Signed in as ${user.email}. Last synced ${when}.${lastErr ? ' Problem: ' + lastErr : ''}` };
}
const agreed = () => (ctx.db.items.find(x => x.id === 'me')?.consent?.v || 0) >= CONSENT_V;
export function pushSoon() { if (!user) return; clearTimeout(timer); timer = setTimeout(syncNow, 800); }

async function syncNow() {
  if (!sb || !user || invited === 'no' || !navigator.onLine) return;
  if (busy) { again = true; return; }
  busy = true; lastErr = '';
  const db = ctx.db, uid = user.id, mineStill = () => { if (user?.id !== uid || db.owner !== uid) throw new Error('changed account'); };
  try {
    mineStill();
    // pull, in pages (the API returns at most 1000 rows per request). After the first full pull, only rows
    // changed since the last pull (with a week of overlap, in case another phone's clock was behind);
    // a full pull again every 7 days as a safety net.
    const full = !db.pulledAt || Date.now() - (db.fullPullAt || 0) > 7 * 864e5, since = full ? 0 : db.pulledAt - 7 * 864e5;
    const data = [];
    for (let from = 0; ; from += 1000) {
      let q = sb.from('entries').select('id,kind,upd,deleted,body').order('id').range(from, from + 999);
      if (since > 0) q = q.gt('upd', since);
      const { data: page, error } = await q;
      mineStill(); if (error) throw new Error(error.message);
      data.push(...page); if (page.length < 1000) break;
    }
    db.pulledAt = Math.min(Date.now(), data.reduce((m, r) => Math.max(m, r.upd), db.pulledAt || 0)); if (full) db.fullPullAt = Date.now();   // never later than now: a phone whose clock is ahead must not hide newer rows
    const byId = new Map(db.items.map(x => [x.id, x]));
    for (const r of data) {
      const id = unwire(r.id, uid), mine = byId.get(id);
      if (!mine || r.upd > mine.upd) {
        const rec = { ...r.body, id, kind: r.kind, upd: r.upd, deleted: r.deleted };
        if (mine) Object.assign(mine, rec, { dirty: false }); else { db.items.push(rec); byId.set(id, rec); }
      } else if (r.upd === mine.upd) mine.dirty = false;
    }
    // push, only after you agreed to it
    const dirty = agreed() ? db.items.filter(x => x.dirty) : [];
    for (let i = 0; i < dirty.length; i += 500) {
      const part = dirty.slice(i, i + 500), sent = part.map(x => x.upd);
      const rows = part.map(x => { const { id, kind, upd, deleted, dirty: _d, ...body } = x; return { id: wire(id, uid), kind, upd, deleted: !!deleted, body, user_id: uid }; });
      const { error: e2 } = await sb.from('entries').upsert(rows, { onConflict: 'id' });
      mineStill(); if (e2) throw new Error(e2.message);
      part.forEach((x, j) => { if (x.upd === sent[j]) x.dirty = false; });   // changed again while it was being sent: goes with the next one
    }
    const first = !lastSync; lastSync = Date.now();
    ctx.afterSync(); ctx.saveLocal(); if (!agreed()) ctx.askConsent(); else if (!first) ctx.shareWeek();
  } catch (e) { if (e.message !== 'changed account') lastErr = e.message; }
  busy = false; ctx.drawSync(); if (again) { again = false; pushSoon(); }
}
