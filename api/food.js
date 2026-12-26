// POST /api/food  { image: "data:image/jpeg;base64,...", servings: [{code, name, g}] }
// Asks a vision AI to name the dishes in a meal photo and, for each, pick foods ONLY from the two food tables
// with gram estimates:
//   - USDA FoodData Central FNDDS 2021-2023 (app/data/usda.json, codes 'U' + food code): foods as eaten, incl. cooked
//     dishes such as chicken curry, biryani, pasta. Public domain (CC0 1.0).
//   - Food Composition Table for Bangladesh 2013 (app/data/fctb.json, codes like 01_0037): mostly raw ingredients.
// It returns codes and grams, never nutrient numbers: the app calculates every kcal and macro from the tables.
// The USDA table has about 5,000 foods, too many to send each time, so the AI sees a shortlist (usdaShortlist):
// mixed dishes with short names, South Asian foods and plain cooked basics. Any valid code is still accepted back.
//
// Set in Vercel > Project > Settings > Environment Variables (never in code):
//   GEMINI_API_KEY  a free key from Google AI Studio (preferred)
//   GEMINI_MODEL    optional, default "gemini-flash-latest"
// (Vercel AI Gateway was tried: its free credit needs a credit card on the account, so it is not used.)

import { askGemini } from './_gemini.js';
import { refuse } from './_who.js';

// Which USDA foods the AI is shown (app rule; about 950 of 5,000). Exported for offline tests.
const SA = /curry|\bdal\b|roti|chappatti|naan|paratha|biryani|samosa|pakora|kebab|kabob|tikka|tandoori|paneer|lentil|chickpea|khichuri/i;
const BASIC = /^(Rice, (white|brown), cooked$|Rice, cooked$|Egg, whole, (boiled|fried|cooked)|Egg omelet or scrambled egg$|Bread, (white|whole wheat)$|Pasta, cooked$|Oatmeal$|Potato, (boiled|baked)$|French fries$|Chicken (breast|drumstick|thigh|wing), (baked|grilled|fried|roasted)|Banana, raw|Apple, raw|Milk, whole$|Yogurt$|Noodles, cooked$|Salad, |Lettuce)/i;
const DROP = /restaurant|home recipe|ready-to-heat|frozen|school|fast food|canned|reduced fat|lowfat|low fat|nonfat|diet|light|fat free|baby|sodium|ns as to|from mix|lunchable/i;
export function usdaShortlist(usda) {
  if (!usda?.foods) return [];
  const c = usda.cols, iC = c.indexOf('code'), iE = c.indexOf('en'), iD = c.indexOf('dish');
  return usda.foods.filter(f => (f[iD] && (f[iE].match(/,/g) || []).length <= 1 && !DROP.test(f[iE])) || SA.test(f[iE]) || BASIC.test(f[iE]))
    .map(f => `${f[iC]}|${f[iE]}`);
}
export function buildCatalog(fctb, usda) {
  const codes = new Set([...(fctb || []).map(f => f.code), ...(usda?.foods || []).map(f => f[usda.cols.indexOf('code')])]);
  return { codes, fctb: (fctb || []).map(f => `${f.code}|${f.en}${f.bn ? ' (' + f.bn + ')' : ''}`).join('\n'), usda: usdaShortlist(usda).join('\n') };
}

let CATALOG = null;
async function catalog(origin) {
  if (CATALOG) return CATALOG;
  const get = u => fetch(origin + u).then(r => r.ok ? r.json() : null).catch(() => null);
  const [fctb, usda] = await Promise.all([get('/data/fctb.json'), get('/data/usda.json')]);
  if (!fctb && !usda) throw new Error('food tables unavailable');
  CATALOG = buildCatalog(fctb, usda);
  return CATALOG;
}

export const PROMPT = (cat, hints) => `You look at a photo of a meal from anywhere in the world (often South Asian home or restaurant food) and estimate what was served.
For each separate dish or food on the plate:
- name: short English name, e.g. "Chicken curry", "Plain rice", "Masoor dal", "Spaghetti bolognese"
- bn: the local name in English letters if there is one, e.g. "Murgir torkari", "Bhat", else empty
- confidence: "high", "medium" or "low"
- parts: foods chosen ONLY from the two catalogues below by code, each with estimated grams ("g").
Which catalogue:
- PREPARED (codes starting with U) lists foods as eaten, already cooked, including whole dishes. If one entry clearly matches the dish (e.g. chicken curry, biryani, fried rice, pasta with sauce, pizza, burger, boiled egg, cooked rice), use that ONE code with the grams of the whole served portion as it looks on the plate (cooked weight, sauce included). This is the preferred choice.
- INGREDIENTS (Bangladesh table, codes like 01_0037) is for dishes with no good PREPARED match, e.g. a Bangladeshi bhuna or bhorta: split into the main item + cooking oil + onion + other visible vegetables. Here meat and fish are the raw edible weight before cooking (cooked meat looks smaller than raw, so do not inflate it twice); count only oil that is eaten with the food. Rice and lentils: always the boiled form, never raw grain.
Rules:
- Use only codes that appear in the catalogues. Never invent a code.
- Estimate grams from what is actually visible: its area and height on the plate. A full dinner plate is about 26 cm across; one egg is about 50 g edible. Do not assume a heaped plate unless you see one. When unsure between two sizes, pick the smaller one.
- Include only food that is clearly visible. If it is not food, return no items.${hints.length ? `
This person's usual servings (use them as the size reference when a portion looks like their usual one):
${hints.map(h => `${h.code}|${h.name}: ${h.g} g`).join('\n')}` : ''}
Return JSON only: {"items":[{"name":"","bn":"","confidence":"","parts":[{"code":"","g":0}]}],"note":"one short sentence if something is uncertain, else empty"}

PREPARED catalogue (code|name), USDA FNDDS:
${cat.usda}

INGREDIENTS catalogue (code|name), Bangladesh food table:
${cat.fctb}`;

function json(status, body) { return Response.json(body, { status, headers: { 'cache-control': 'no-store' } }); }

export async function POST(request) {
  const origin = new URL(request.url).origin, from = request.headers.get('origin');
  if (from && from !== origin) return json(403, { error: 'Not allowed.' });
  const no = await refuse(request); if (no) return json(no[0], { error: no[1] });
  let body; try { body = await request.json(); } catch { return json(400, { error: 'Bad request.' }); }
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body?.image || '');
  if (!m) return json(400, { error: 'Send a JPEG photo.' });
  if (m[1].length > 3_000_000) return json(413, { error: 'Photo too large.' });

  try {
    const cat = await catalog(origin);
    const hints = (Array.isArray(body.servings) ? body.servings : []).slice(0, 20)
      .filter(h => cat.codes.has(h?.code) && +h.g > 0 && +h.g <= 1500)
      .map(h => ({ code: h.code, name: String(h.name || '').replace(/[^\w ,()'-]/g, '').slice(0, 40), g: Math.round(+h.g) }));
    const prompt = PROMPT(cat, hints);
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
