// Strava import. Set in Vercel > Project > Settings > Environment Variables (never in code):
//   STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET   from your own app at https://www.strava.com/settings/api
//   (its "Authorization Callback Domain" must be this site's domain)
// GET  /api/strava?op=start&state=…   sends you to Strava to approve read access
// GET  /api/strava?op=back…           Strava returns here; the page stores the refresh token on your phone only
// POST /api/strava {refresh, after}   swaps the refresh token for a fresh one and returns your workouts since `after`
// The server keeps nothing: no database, no logs of tokens.
import { elsewhere, json } from './_who.js';

const ID = () => (process.env.STRAVA_CLIENT_ID || '').trim(), SECRET = () => (process.env.STRAVA_CLIENT_SECRET || '').trim();
// '<' is written as a code, so text from outside (state, a name) can't end the script and start its own
const page = script => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Send</title><body style="font:16px system-ui;padding:24px">Connecting…<script>${script.replace(/</g, '\\u003c')}</script>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

async function token(params) {
  const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10000), body: JSON.stringify({ client_id: ID(), client_secret: SECRET(), ...params }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(r.status === 400 || r.status === 401 ? 'Strava refused the connection. Connect again in Settings.' : 'Strava did not answer. Try again later.');
  return d;
}

export async function GET(request) {
  const u = new URL(request.url), op = u.searchParams.get('op'), back = u.origin + '/api/strava?op=back';
  if (!ID() || !SECRET()) return op === 'start' ? page(`localStorage.setItem('send.strava.msg', 'Strava is not switched on yet: its keys are missing in Vercel.'); location.replace('/#set');`) : json(503, { error: 'Strava is not switched on yet: add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in Vercel.' });
  if (op === 'start') {
    const state = (u.searchParams.get('state') || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
    const q = new URLSearchParams({ client_id: ID(), redirect_uri: back, response_type: 'code', approval_prompt: 'auto', scope: 'activity:read_all', state });
    return Response.redirect('https://www.strava.com/oauth/authorize?' + q, 302);
  }
  if (op === 'back') {
    const state = JSON.stringify(u.searchParams.get('state') || ''), code = u.searchParams.get('code');
    const fail = m => page(`localStorage.setItem('send.strava.msg', ${JSON.stringify(m)}); location.replace('/#set');`);
    if (!code || !/activity:read/.test(u.searchParams.get('scope') || '')) return fail('Strava was not connected: allow access to your activities.');
    let d; try { d = await token({ code, grant_type: 'authorization_code' }); } catch (e) { return fail(e.message); }
    const keep = JSON.stringify({ refresh: d.refresh_token, name: d.athlete?.firstname || '', since: 0 });
    // Only save if this phone started the connection (state matches), so nobody can plant their account on yours.
    return page(`if (localStorage.getItem('send.strava.state') === ${state}) { localStorage.setItem('send.strava', ${JSON.stringify(keep)}); localStorage.setItem('send.strava.msg', 'Strava connected. Importing your workouts…'); } else localStorage.setItem('send.strava.msg', 'Strava connection did not match this phone. Try again.'); localStorage.removeItem('send.strava.state'); location.replace('/#set');`);
  }
  return json(400, { error: 'Unknown request.' });
}

export async function POST(request) {
  const no = elsewhere(request); if (no) return no;
  if (!ID() || !SECRET()) return json(503, { error: 'Strava is not switched on yet.' });
  let body; try { body = await request.json(); } catch { return json(400, { error: 'Bad request.' }); }
  const refresh = String(body?.refresh || ''); if (!/^[a-f0-9]{20,80}$/i.test(refresh)) return json(400, { error: 'Connect Strava again in Settings.' });
  const after = Math.max(0, Math.floor(+body.after || 0)) || Math.floor(Date.now() / 1000) - 60 * 864e2; // first import: last 60 days
  let t;
  try {
    t = await token({ refresh_token: refresh, grant_type: 'refresh_token' });
    const items = [];
    for (let p = 1; p <= 3; p++) {
      const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100&page=${p}`, { headers: { authorization: 'Bearer ' + t.access_token }, signal: AbortSignal.timeout(10000) });
      if (r.status === 429) throw new Error('Strava limit reached. Try again in 15 minutes.');
      if (!r.ok) throw new Error('Strava did not answer. Try again later.');
      const a = await r.json(); if (!Array.isArray(a)) break;
      for (const x of a) items.push({
        id: String(x.id), name: String(x.name || '').slice(0, 80), sport: String(x.sport_type || x.type || 'Workout').slice(0, 40),
        start: String(x.start_date_local || '').slice(0, 16), min: Math.round((+x.moving_time || 0) / 60),
        km: x.distance ? Math.round(x.distance / 100) / 10 : 0, elev: Math.round(+x.total_elevation_gain || 0),
        hr: x.average_heartrate ? Math.round(x.average_heartrate) : null,
      });
      if (a.length < 100) break;
    }
    return json(200, { refresh: t.refresh_token, items });
  } catch (e) { return json(502, { error: e.message, refresh: t?.refresh_token }); }   // the old token died when Strava gave this one, so the phone needs it even now
}
