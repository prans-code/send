// Optional sync to the user's own Supabase project. The app works fully offline without it.
// Table `entries` (see supabase/schema.sql): id text, user_id uuid, kind text, upd bigint, deleted bool, body jsonb.
const SB_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
let sb = null, user = null, ctx = null, timer = null, busy = false, lastErr = '', lastSync = 0;

async function client(cfg) {
  if (!cfg?.url || !cfg?.key) throw new Error('Enter your Supabase URL and publishable key first');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.url)) throw new Error('The URL should look like https://xxxx.supabase.co');
  const { createClient } = await import(SB_URL);
  sb = createClient(cfg.url.replace(/\/$/, ''), cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
  return sb;
}

export async function initSync(c) {
  ctx = c;
  const url = localStorage.getItem('send.sb.url'), key = localStorage.getItem('send.sb.key');
  if (!url || !key) return;
  try {
    await client({ url, key });
    const { data } = await sb.auth.getSession();
    user = data.session?.user || null;
    ctx.drawSync();
    if (user) await syncNow();
  } catch (e) { lastErr = e.message; ctx.drawSync(); }
  addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}

export async function signIn(cfg, email, pw) {
  await client(cfg);
  const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });
  if (error) throw new Error(error.message);
  user = data.user; ctx.db.pulledAt = 0; await syncNow(); return 'Signed in and synced';
}
export async function signUp(cfg, email, pw) {
  await client(cfg);
  const { data, error } = await sb.auth.signUp({ email, password: pw });
  if (error) throw new Error(error.message);
  if (data.session) { user = data.user; await syncNow(); return 'Account created and synced'; }
  return 'Check your email to confirm, then sign in here';
}
export async function signOut() { try { await sb?.auth.signOut(); } catch { } user = null; }

export const signedIn = () => !!user;
export function syncState() {
  if (!user) return { signedIn: false, text: lastErr ? 'Sync problem: ' + lastErr : 'Not connected. Your log is saved on this phone only.' };
  const when = lastSync ? new Date(lastSync).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : 'not yet';
  return { signedIn: true, text: `Signed in as ${user.email}. Last synced ${when}.${lastErr ? ' Problem: ' + lastErr : ''}` };
}

export function pushSoon() { if (!user) return; clearTimeout(timer); timer = setTimeout(syncNow, 800); }

async function syncNow() {
  if (!sb || !user || busy || !navigator.onLine) return;
  busy = true; lastErr = '';
  const db = ctx.db;
  try {
    // pull, in pages (the API returns at most 1000 rows per request). After the first full pull, only rows
    // changed since the last pull (with a week of overlap, in case another phone's clock was behind);
    // a full pull again every 7 days as a safety net.
    const full = !db.pulledAt || Date.now() - (db.fullPullAt || 0) > 7 * 864e5, since = full ? 0 : db.pulledAt - 7 * 864e5;
    const data = [];
    for (let from = 0; ; from += 1000) {
      let q = sb.from('entries').select('id,kind,upd,deleted,body').order('id').range(from, from + 999);
      if (since > 0) q = q.gt('upd', since);
      const { data: page, error } = await q;
      if (error) throw new Error(error.message);
      data.push(...page); if (page.length < 1000) break;
    }
    db.pulledAt = data.reduce((m, r) => Math.max(m, r.upd), db.pulledAt || 0); if (full) db.fullPullAt = Date.now();
    const byId = new Map(db.items.map(x => [x.id, x]));
    for (const r of data) {
      const mine = byId.get(r.id);
      if (!mine || (!mine.dirty && r.upd > mine.upd) || (mine.dirty && r.upd > mine.upd)) {
        const rec = { ...r.body, id: r.id, kind: r.kind, upd: r.upd, deleted: r.deleted };
        if (mine) Object.assign(mine, rec, { dirty: false }); else db.items.push(rec);
      } else if (mine && r.upd === mine.upd) mine.dirty = false;
    }
    // push
    const dirty = db.items.filter(x => x.dirty);
    if (dirty.length) {
      const rows = dirty.map(x => { const { id, kind, upd, deleted, dirty: _d, ...body } = x; return { id, kind, upd, deleted: !!deleted, body, user_id: user.id }; });
      const { error: e2 } = await sb.from('entries').upsert(rows, { onConflict: 'id' });
      if (e2) throw new Error(e2.message);
      dirty.forEach(x => x.dirty = false);
    }
    lastSync = Date.now();
    ctx.saveLocal(); ctx.afterSync();
  } catch (e) { lastErr = e.message; }
  busy = false; ctx.drawSync();
}
