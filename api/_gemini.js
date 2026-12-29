// Shared Gemini call (files starting with _ are not served as routes by Vercel). Returns the JSON object the prompt asked for.
// Free models get busy: if one is missing, overloaded, rate-limited, slow or refuses, the next is tried, until the time is up.
const MODELS = ['gemini-flash-latest', 'gemini-3.6-flash', 'gemini-flash-lite-latest'], ONE = 35000, ALL = 55000;   // ms; a phone may give up at 60 s

export async function askGemini(prompt, images) {
  const key = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '').trim();
  if (!key) throw new Error('AI is not switched on yet.');
  const models = [...new Set([process.env.GEMINI_MODEL, ...MODELS].filter(Boolean))], end = Date.now() + ALL;
  let last = '', busy = false;
  for (const m of models) {
    const left = Math.min(ONE, end - Date.now()); if (left < 5000) break;
    let r, j;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(left),
        // no temperature: Gemini 3.6 ignores it, and later models will refuse the request (Google's notes, October 2026)
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, ...images.map(data => ({ inline_data: { mime_type: 'image/jpeg', data } }))] }], generationConfig: { responseMimeType: 'application/json' } }),
      });
      j = await r.json();
    } catch { if (!r || r.ok || r.status >= 500) busy = true; last = m + ' did not answer'; continue; }
    if (!r.ok) { last = j?.error?.message || 'Gemini error ' + r.status; busy ||= r.status === 429 || r.status >= 500; continue; }
    const text = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
    let out; try { out = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()); } catch { }
    if (out && typeof out === 'object') return out;
    last = 'The AI answer could not be read. Try again.';
  }
  throw new Error(busy ? 'Google\'s free AI is busy right now. Try again in a minute.' : last);
}
