// POST /api/food  { image: "data:image/jpeg;base64,..." }
// Asks a vision AI to name the dishes in a meal photo and split each into ingredients chosen ONLY from the
// Food Composition Table for Bangladesh (app/data/fctb.json), with gram estimates. It returns codes and grams,
// never nutrient numbers: the app calculates every kcal and macro from the table itself.
//
// Set in Vercel > Project > Settings > Environment Variables (never in code):
//   GEMINI_API_KEY  a free key from Google AI Studio (preferred)
//   GEMINI_MODEL    optional, default "gemini-flash-latest"
// (Vercel AI Gateway was tried: its free credit needs a credit card on the account, so it is not used.)

import { askGemini } from './_gemini.js';

let CATALOG = null;
async function catalog(origin) {
  if (CATALOG) return CATALOG;
  const r = await fetch(origin + '/data/fctb.json');
  if (!r.ok) throw new Error('food table unavailable');
  const d = await r.json();
  CATALOG = { codes: new Set(d.map(f => f.code)), text: d.map(f => `${f.code}|${f.en}${f.bn ? ' (' + f.bn + ')' : ''}`).join('\n') };
  return CATALOG;
}

const PROMPT = (cat, hints) => `You look at a photo of a meal, usually Bangladeshi home or restaurant food, and estimate what was served.
For each separate dish or food on the plate:
- name: short English name, e.g. "Chicken curry", "Plain rice", "Masoor dal"
- bn: the Bangla name in English letters, e.g. "Murgir torkari", "Bhat", "Masoor dal"
- confidence: "high", "medium" or "low"
- parts: the ingredients as eaten, chosen ONLY from the catalogue below by its code, each with estimated grams ("g").
Rules:
- Use only codes that appear in the catalogue. Never invent a code. Rice and lentils: always the boiled form, never raw grain.
- Curries and bhuna: split into the main item + cooking oil + onion + other visible vegetables.
- Meat and fish: grams of the edible part only (no bones, no skin you would leave), as the raw weight before cooking. Cooked meat looks smaller than raw, so do not inflate it twice.
- Oil: count only the oil that is eaten with the food, not oil left in gravy on the plate. Dry foods (rice, ruti, boiled egg, salad, fruit) have no oil.
- Estimate grams from what is actually visible: its area and height on the plate. A full dinner plate is about 26 cm across; one egg is about 50 g edible. Do not assume a heaped plate unless you see one. When unsure between two sizes, pick the smaller one.
- Include only food that is clearly visible. If it is not food, return no items.${hints.length ? `
This person's usual servings (use them as the size reference when a portion looks like their usual one):
${hints.map(h => `${h.code}|${h.name}: ${h.g} g`).join('\n')}` : ''}
Return JSON only: {"items":[{"name":"","bn":"","confidence":"","parts":[{"code":"","g":0}]}],"note":"one short sentence if something is uncertain, else empty"}

Catalogue (code|name):
${cat}`;

function json(status, body) { return Response.json(body, { status, headers: { 'cache-control': 'no-store' } }); }

export async function POST(request) {
  const origin = new URL(request.url).origin, from = request.headers.get('origin');
  if (from && from !== origin) return json(403, { error: 'Not allowed.' });
  let body; try { body = await request.json(); } catch { return json(400, { error: 'Bad request.' }); }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body?.image || '');
  if (!m) return json(400, { error: 'Send a JPEG photo.' });
  if (m[1].length > 3_000_000) return json(413, { error: 'Photo too large.' });

  try {
    const cat = await catalog(origin);
    const hints = (Array.isArray(body.servings) ? body.servings : []).slice(0, 20)
      .filter(h => cat.codes.has(h?.code) && +h.g > 0 && +h.g <= 1500)
      .map(h => ({ code: h.code, name: String(h.name || '').replace(/[^\w ,()'-]/g, '').slice(0, 40), g: Math.round(+h.g) }));
    const prompt = PROMPT(cat.text, hints);
    const key = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '').trim();
    if (!key) return json(503, { error: 'Photo recognition is not switched on yet. Use search for now.' });
    const text = await askGemini(key, prompt, [m[1]]);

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
