import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../app/config.js';

// Shared by the routes: a JSON answer, and who is asking.
export const json = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
// a request that another website's page made: the refusal, else null
export const elsewhere = request => { const from = request.headers.get('origin'); return from && from !== new URL(request.url).origin ? json(403, { error: 'Not allowed.' }) : null; };

// The AI answers use the owner's allowance and send photos to Google, so they need a signed-in account
// with ai switched on in the invites table (supabase/schema.sql). Returns null when allowed, else the refusal.
export async function refuse(request) {
  const no = elsewhere(request); if (no) return no;
  const auth = request.headers.get('authorization') || '';
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return json(401, { error: 'Sign in under Settings to use this.' });
  let r; try { r = await fetch(SUPABASE_URL + '/rest/v1/rpc/my_invite', { method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: auth, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) }); } catch { return json(503, { error: 'Could not check your account. Try again in a minute.' }); }
  if (r.status === 401 || r.status === 403) return json(401, { error: 'Your sign-in has run out. Sign in again under Settings.' });
  if (!r.ok) return json(503, { error: 'Could not check your account. Try again in a minute.' });
  return await r.json().catch(() => '') === 'ai' ? null : json(403, { error: 'This is not switched on for your account.' });
}
