// The private results page (/results): not part of the app and not linked from it. The database decides who may see the
// numbers: group_results() answers only the owner's account, and gives a head count alone below 10 people.
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
import { bandName } from './share.js';
// r = group_results() from the database; it holds no numbers at all until enough people share
function groupHtml(r) {
  if (!r) return '<p class="hint">This page is private, and this account can’t open it.</p>';
  if (r.n < r.need) return `<div class="say"><p>${r.n} of ${r.need} people are sharing.</p></div><p class="hint">Results appear from ${r.need} people, so nobody can be picked out easily.</p>`;
  const pc = v => v == null ? 'Too few people yet' : Math.round(v * 100) + '%', row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<div class="say"><p>${r.n} people shared in the last 12 weeks.</p></div>
  <dl class="sum">${row('Climbing days a week', r.days == null ? 'Too few people yet' : (+r.days).toFixed(1))}${row('Days Send’s suggestion was followed', pc(r.followed))}${row('Fingers fine after following it', pc(r.ok_followed))}${row('Fingers fine after doing more', pc(r.ok_more))}${row('Time for tired fingers to half recover', r.half == null ? 'Too few people yet' : `about ${Math.round(r.half)} hours`)}</dl>
  ${r.bands?.length ? `<h2>By grade</h2><dl class="sum">${r.bands.map(b => row(bandName(b.band), `${b.n} people, ${(+b.days).toFixed(1)} days a week`)).join('')}</dl>` : ''}
  <p class="hint">Everyone counts the same, however many weeks they shared. These are people who chose to share, so they may not be like everyone else. A difference here does not show that the advice caused it: people may do more on days they already feel good.</p>`;
}
const box = document.getElementById('box'), btn = document.getElementById('go'), who = document.getElementById('who');
let sb;
async function draw() {
  const { data } = await sb.auth.getSession(), u = data.session?.user; who.textContent = u ? 'Signed in as ' + u.email : ''; btn.textContent = u ? 'Use another account' : 'Continue with Google'; btn.hidden = false;
  if (!u) { box.innerHTML = '<p>This page is private. Sign in to open it.</p>'; return; }
  const { data: r, error } = await sb.rpc('group_results');
  box.innerHTML = groupHtml(error ? null : r); if (error) box.innerHTML = '<p>Could not load the results. The database file may still need to be run.</p>'; else if (r) { btn.hidden = true; await own().catch(() => { }); }
}

// for the owner only: problem reports, and the one-time switch that makes reminders possible
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function own() {
  const [{ data: bugs, error }, key] = await Promise.all([sb.rpc('bug_list'), sb.rpc('nudge_key')]); if (error || key.error) return;   // the database file has not been run since these were added
  document.getElementById('own').hidden = false;
  document.getElementById('bugs').innerHTML = (bugs || []).map(b => `<details><summary>${esc(b.what)} <small>${b.n === 1 ? 'once' : b.n + ' times'}, last on ${new Date(b.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</small></summary><p>${esc((b.screens || []).join(', '))}<br>${(b.phones || []).map(esc).join('<br>')}<br>Send ${esc(b.app)}</p><pre>${esc(b.place)}</pre></details>`).join('') || '<p>None in the last 90 days.</p>';
  const go = document.getElementById('rm-go'), say = document.getElementById('rm'); go.hidden = !!key.data;
  say.textContent = key.data ? 'On. Each person decides for themselves in Settings.' : 'Off. Switching on makes a signing key in this browser and stores it in your database. After that, everyone can choose a reminder in Settings.';
  go.onclick = async () => {
    go.disabled = true; const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    const { data, error: e } = await sb.rpc('nudge_setup', { p_pub: b64(await crypto.subtle.exportKey('raw', k.publicKey)), p_priv: (await crypto.subtle.exportKey('jwk', k.privateKey)).d });
    go.disabled = false; if (e || !data) { say.textContent = 'That did not work. Try again in a minute.'; return; } await own();
  };
}
btn.onclick = async () => { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/results', queryParams: { prompt: 'select_account' } } }); if (error) box.textContent = error.message; };
try {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
  sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true } }); await draw();
} catch { box.innerHTML = '<p>Could not load. Check your connection and open the page again.</p>'; }
