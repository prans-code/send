// Shared Gemini call (files starting with _ are not served as routes by Vercel).
// Free models get busy, so it falls back across several.
export async function askGemini(key, prompt, images) {
  // Free models get busy: if one is missing, overloaded, rate-limited or slow, try the next.
  const models = [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest'].filter(Boolean))];
  let last = '', busy = false;
  for (const m of models) {
    let r;
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(35000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, ...images.map(data => ({ inline_data: { mime_type: 'image/jpeg', data } }))] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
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


export const geminiKey = () => (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '').trim();
