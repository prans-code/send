// Sends the climbing-day reminder. Called by the database, at most every quarter of an hour (nudge_run in supabase/schema.sql), which hands over
// the signing key and the phones that are due, so no key is kept here. The message is empty: the phone fills in the words (app/sw.js).
const SITE = 'https://send-iota-six.vercel.app';
// only the browsers' own notification services, so this address can't be used to reach anything else
const HOST = /^(?:[\w-]+\.)*(?:push\.apple\.com|notify\.windows\.com)$|^fcm\.googleapis\.com$|^updates\.push\.services\.mozilla\.com$/;
const b64 = b => Buffer.from(b).toString('base64url');

export async function sign(pub, priv, aud, now = Date.now()) {
  const p = Buffer.from(pub, 'base64url'), jwk = { kty: 'EC', crv: 'P-256', x: b64(p.subarray(1, 33)), y: b64(p.subarray(33, 65)), d: priv };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const body = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE }));
  return body + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(body)));
}

export async function POST(request) {
  let b; try { b = await request.json(); } catch { b = null; }
  const to = Array.isArray(b?.to) ? b.to.slice(0, 500).flatMap(x => { try { const u = new URL(x); return u.protocol === 'https:' && !u.port && HOST.test(u.hostname) ? [u] : []; } catch { return []; } }) : [];
  if (typeof b?.pub !== 'string' || typeof b?.priv !== 'string' || !to.length) return Response.json({ error: 'Nothing to send' }, { status: 400 });
  const jwt = {}; let sent = 0, failed = 0; const again = [];   // again: worth another try; a phone that is gone (404, 410) is not
  try { for (const o of new Set(to.map(u => u.origin))) jwt[o] = await sign(b.pub, b.priv, o); } catch { return Response.json({ error: 'Bad key' }, { status: 400 }); }
  for (let i = 0; i < to.length; i += 50) await Promise.all(to.slice(i, i + 50).map(async u => {
    try { const r = await fetch(u, { method: 'POST', redirect: 'error', headers: { TTL: '14400', Urgency: 'normal', Topic: 'climbing-day', authorization: `vapid t=${jwt[u.origin]}, k=${b.pub}` }, signal: AbortSignal.timeout(8000) }); if (r.ok) sent++; else { failed++; if (r.status === 429 || r.status >= 500) again.push(u.href); } } catch { failed++; again.push(u.href); }
  }));
  return Response.json({ sent, failed, again });
}
