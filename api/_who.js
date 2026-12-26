// Who is asking? The AI answers use the owner's allowance and send photos to Google, so they need a signed-in account
// with ai switched on in the invites table (supabase/schema.sql). Returns null when allowed, else [status, message].
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from '../app/config.js';

export async function refuse(request) {
  const auth = request.headers.get('authorization') || '';
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return [401, 'Sign in under Settings to use this.'];
  let r; try { r = await fetch(SUPABASE_URL + '/rest/v1/rpc/my_invite', { method: 'POST', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: auth, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(8000) }); } catch { return [503, 'Could not check your account. Try again in a minute.']; }
  if (r.status === 401 || r.status === 403) return [401, 'Your sign-in has run out. Sign in again under Settings.'];
  if (!r.ok) return [503, 'Could not check your account. Try again in a minute.'];
  return await r.json().catch(() => '') === 'ai' ? null : [403, 'This is not switched on for your account.'];
}
