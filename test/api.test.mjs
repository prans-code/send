// The server routes against made-up answers from Google, Strava, Supabase and the push services. Nothing leaves this machine.
// Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GEMINI_API_KEY = 'test'; process.env.STRAVA_CLIENT_ID = '1'; process.env.STRAVA_CLIENT_SECRET = 'test';
const { POST: food } = await import('../api/food.js'), { POST: climb } = await import('../api/climb.js');
const strava = await import('../api/strava.js'), nudge = await import('../api/nudge.js');

const J = (b, status = 200) => new Response(JSON.stringify(b), { status });
const post = (route, body, headers = { authorization: 'Bearer a.b.c' }) => route(new Request('https://x.test/api', { method: 'POST', headers, body: JSON.stringify(body) }));
const PHOTO = 'data:image/jpeg;base64,AAAA', MEAL = { items: [{ name: 'Curry', parts: [{ code: 'U1', g: 100 }, { code: 'made-up', g: 50 }] }] };
// w: what the outside world answers. invite, usda (false = down), gemini(model) -> Response or throws
let w, asked;
globalThis.fetch = async (url, o) => {
  const u = String(url);
  if (u.includes('/rpc/my_invite')) return w.invite === 401 ? J({}, 401) : J(w.invite);
  if (u.endsWith('/fctb.json')) return J([{ code: '01_0001', en: 'Rice' }]);
  if (u.endsWith('/usda.json')) return w.usda ? J({ cols: ['code', 'en', 'dish'], foods: [['U1', 'Curry', 1]] }) : J({}, 500);
  if (u.includes('googleapis.com/v1beta')) { const m = /models\/([^:]+)/.exec(u)[1]; asked.push([m, JSON.parse(o.body)]); return w.gemini(m); }
  return w.other(u, o);
};
const says = x => J({ candidates: [{ content: { parts: [{ text: typeof x === 'string' ? x : JSON.stringify(x) }] } }] });
test.beforeEach(() => { asked = []; w = { invite: 'ai', usda: true, gemini: () => says(MEAL), other: () => J({}, 404) }; });

test('AI routes answer only a signed-in account with AI on, and only this site', async () => {
  for (const route of [food, climb]) {
    assert.equal((await post(route, {}, {})).status, 401);
    assert.equal((await post(route, {}, { authorization: 'Bearer a.b.c', origin: 'https://evil.test' })).status, 403);
    for (const [invite, status] of [['yes', 403], ['no', 403], [401, 401]]) { w.invite = invite; assert.equal((await post(route, {})).status, status); }
    w.invite = 'ai';
  }
  assert.equal(asked.length, 0);
});

test('a food table that fails once is asked for again', async () => {   // first photo of the run: nothing is kept yet
  w.usda = false; assert.deepEqual((await (await post(food, { image: PHOTO })).json()).items, []);
  w.usda = true; assert.deepEqual((await (await post(food, { image: PHOTO })).json()).items[0].parts, [{ code: 'U1', g: 100 }]);
});

test('one empty item does not spoil the whole answer', async () => {
  w.gemini = () => says({ items: [null, { name: 'Rice', parts: [null, { code: '01_0001', g: 9999 }] }] });
  assert.deepEqual((await (await post(food, { image: PHOTO })).json()).items[0].parts, [{ code: '01_0001', g: 1500 }]);
  w.gemini = () => says({ frames: [null, { see: 'High step', tip: '' }], tips: ['Breathe'] });
  assert.equal((await (await post(climb, { frames: [{ t: 1, img: PHOTO }, { t: 2, img: PHOTO }] })).json()).frames[1].see, 'High step');
  assert.equal((await post(climb, { frames: [null, null] })).status, 400);
});

test('the next model is tried when one is gone, busy, refuses, hangs up or answers nonsense', async () => {
  for (const bad of [() => J({}, 404), () => J({}, 429), () => J({}, 503), () => J({ error: { message: 'no' } }, 400), () => { throw new Error('timeout'); }, () => says('null'), () => says('sorry')]) {
    asked = []; let n = 0; w.gemini = () => n++ ? says(MEAL) : bad();
    assert.equal((await post(food, { image: PHOTO })).status, 200); assert.equal(asked.length, 2);
  }
  assert.equal('temperature' in asked[0][1].generationConfig, false);
  w.gemini = () => J({}, 503); assert.match((await (await post(food, { image: PHOTO })).json()).error, /busy/);
  w.gemini = () => J({ error: { message: 'API key not valid' } }, 400); assert.match((await (await post(food, { image: PHOTO })).json()).error, /key not valid/);
});

test('slow models stop before a phone would give up', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  w.gemini = () => { t.mock.timers.tick(30000); throw new Error('timeout'); };
  await post(food, { image: PHOTO }); assert.equal(asked.length, 2);
});

test('Strava: text from outside can not start a script on the page', async () => {
  const evil = '</script><script>alert(1)</script>'; w.other = () => J({ access_token: 'a', refresh_token: 'b', athlete: { firstname: evil } });
  const html = await (await strava.GET(new Request('https://x.test/api/strava?op=back&code=c&scope=activity:read_all&state=' + encodeURIComponent(evil)))).text();
  assert.equal(html.match(/<script>/g).length, 1); assert.equal(html.match(/<\/script>/g).length, 1);
  const kept = {}, box = { getItem: () => evil, setItem: (k, v) => { kept[k] = v; }, removeItem() { } };   // the page still works as before
  new Function('localStorage', 'location', /<script>(.*)<\/script>/s.exec(html)[1])(box, { replace() { } });
  assert.deepEqual(JSON.parse(kept['send.strava']), { refresh: 'b', name: evil, since: 0 });
});

test('Strava: the new token reaches the phone even when the import fails', async () => {
  w.other = u => u.includes('oauth') ? J({ access_token: 'a', refresh_token: 'new' }) : J({}, 429);
  const r = await post(strava.POST, { refresh: 'a'.repeat(40) }, {}); assert.equal(r.ok, false); assert.equal((await r.json()).refresh, 'new');
});

test('reminders go only to real notification services, signed and empty', async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), sent = [];
  const pub = Buffer.from(await crypto.subtle.exportKey('raw', k.publicKey)).toString('base64url'), priv = (await crypto.subtle.exportKey('jwk', k.privateKey)).d;
  w.other = (u, o) => { sent.push(o); return new Response(null, { status: u.includes('gone') ? 410 : u.includes('down') ? 503 : 201 }); };
  const A = 'https://web.push.apple.com/', to = [A + 'a', A + 'gone', A + 'down', 'https://evil.test/x', 'http://web.push.apple.com/c', 'https://web.push.apple.com.evil.test/d', 'https://web.push.apple.com:8443/e'];
  assert.deepEqual(await (await post(nudge.POST, { pub, priv, to })).json(), { sent: 1, failed: 2, again: [A + 'down'] });
  const [head, body, sig] = /t=(.+), k=/.exec(sent[0].headers.authorization)[1].split('.');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(head + '.' + body)));
  assert.equal(sent.length, 3); assert.equal(sent[0].body, undefined);
  assert.equal((await post(nudge.POST, { to: [A] })).status, 400);
});
