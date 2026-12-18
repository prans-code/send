// POST /api/food  { image: "data:image/jpeg;base64,..." }
// Asks a vision AI to name the dishes in a meal photo and split each into ingredients chosen ONLY from the
// Food Composition Table for Bangladesh (app/data/fctb.json), with gram estimates. It returns codes and grams,
// never nutrient numbers: the app calculates every kcal and macro from the table itself.
//
// Set in Vercel > Project > Settings > Environment Variables (never in code):
//   GEMINI_API_KEY  a free key from Google AI Studio (preferred)
//   GEMINI_MODEL    optional, default "gemini-flash-latest"
// (Vercel AI Gateway was tried: its free credit needs a credit card on the account, so it is not used.)

let CATALOG = null;
async function catalog(origin) {
  if (CATALOG) return CATALOG;
  const r = await fetch(origin + '/data/fctb.json');
  if (!r.ok) throw new Error('food table unavailable');
  const d = await r.json();
  CATALOG = { codes: new Set(d.map(f => f.code)), text: d.map(f => `${f.code}|${f.en}${f.bn ? ' (' + f.bn + ')' : ''}`).join('\n') };
  return CATALOG;
}

const PROMPT = cat => `You look at a photo of a meal, usually Bangladeshi home or restaurant food, and estimate what was served.
For each separate dish or food on the plate:
- name: short English name, e.g. "Chicken curry", "Plain rice", "Masoor dal"
- bn: the Bangla name in English letters, e.g. "Murgir torkari", "Bhat", "Masoor dal"
- confidence: "high", "medium" or "low"
- parts: the ingredients as eaten, chosen ONLY from the catalogue below by its code, each with estimated grams ("g").
Rules:
- Use only codes that appear in the catalogue. Never invent a code. Pick the closest match (cooked/boiled forms for rice and lentils when available).
- Curries and bhuna: split into the main item (meat or fish edible portion, raw weight) + cooking oil + onion + other visible vegetables, in typical Bangladeshi home proportions (oil often 8-15 g per serving).
- Estimate grams from visual size: a full dinner plate is about 26 cm; a heaped plate of rice is about 250-350 g cooked; a bowl of dal about 150-200 g; one egg about 50 g edible.
- Include only food that is clearly visible. If it is not food, return no items.
Return JSON only: {"items":[{"name":"","bn":"","confidence":"","parts":[{"code":"","g":0}]}],"note":"one short sentence if something is uncertain, else empty"}

Catalogue (code|name):
${cat}`;

function json(status, body) { return Response.json(body, { status, headers: { 'cache-control': 'no-store' } }); }

async function askGemini(key, prompt, b64) {
  // Free models get busy: if one is missing, overloaded, rate-limited or slow, try the next.
  const models = [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest'].filter(Boolean))];
  let last = '', busy = false;
  for (const m of models) {
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(35000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
      });
    } catch { last = m + ' timed out'; busy = true; continue; }
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) { last = 'model ' + m + ' not found'; continue; }
    if (r.status === 429 || r.status >= 500) { last = j.error?.message || 'Gemini error ' + r.status; busy = true; continue; }
    if (!r.ok) throw new Error(j.error?.message || 'Gemini error ' + r.status);
    return (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  }
  throw new Error(busy ? 'Google\'s free AI is busy right now. Try again in a minute.' : last);
}

export async function POST(request) {
  const origin = new URL(request.url).origin, from = request.headers.get('origin');
  if (from && from !== origin) return json(403, { error: 'Not allowed.' });
  let body; try { body = await request.json(); } catch { return json(400, { error: 'Bad request.' }); }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body?.image || '');
  if (!m) return json(400, { error: 'Send a JPEG photo.' });
  if (m[1].length > 3_000_000) return json(413, { error: 'Photo too large.' });

  try {
    const cat = await catalog(origin), prompt = PROMPT(cat.text);
    const key = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '').trim();
    if (!key) return json(503, { error: 'Photo recognition is not switched on yet. Use search for now.' });
    const text = await askGemini(key, prompt, m[1]);

    let out; try { out = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()); } catch { return json(502, { error: 'The AI answer could not be read. Try again.' }); }
    const items = (Array.isArray(out.items) ? out.items : []).slice(0, 8).map(d => ({
      name: String(d.name || 'Food').slice(0, 60), bn: String(d.bn || '').slice(0, 60),
      confidence: ['high', 'medium', 'low'].includes(d.confidence) ? d.confidence : 'medium',
      parts: (Array.isArray(d.parts) ? d.parts : []).filter(p => cat.codes.has(p.code)).slice(0, 10)
        .map(p => ({ code: p.code, g: Math.max(0, Math.min(1500, Math.round(+p.g || 0))) })).filter(p => p.g > 0),
    })).filter(d => d.parts.length);
    return json(200, { items, note: String(out.note || '').slice(0, 200) });
  } catch (e) {
    return json(502, { error: 'Photo recognition failed: ' + String(e.message || e).slice(0, 160) });
  }
}
