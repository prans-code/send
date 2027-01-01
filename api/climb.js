// POST /api/climb { frames: [{ t, img: "data:image/jpeg;base64,…" }], facts: {…} }
// Asks Gemini (GEMINI_API_KEY in Vercel) to look at up to 6 snapshots of one bouldering attempt, with the
// app's own measurements, and describe the technique in each frame plus three tips. It is a second opinion
// written by an AI: the app labels it as such. Nothing is stored.
import { askGemini, geminiKey } from './_gemini.js';
import { refuse } from './_who.js';

const json = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

const PROMPT = facts => `You are an experienced bouldering coach. The images are snapshots, in time order, of ONE attempt on an indoor or outdoor boulder problem, usually filmed from behind. A yellow stick figure from pose tracking may be drawn over the climber; trust the body in the photo over the stick figure.
The app measured this from the whole video (2-D, one camera, approximate):
${JSON.stringify(facts)}
Measured moments (these numbers come from the whole video; trust them, and explain them: say what the body was doing, why it costs energy or balance, and what to change):
${(facts.evidence || []).map(e => '- ' + e).join('\n') || '- none'}
For each snapshot, in order, write:
- "see": what the climber is doing, in plain words (body position, which limbs are on, hips square or turned, arms straight or bent, technique such as heel hook, toe hook, drop knee, flag, smear, high step, deadpoint, dyno, mantle). Say "unclear" if you cannot tell.
- "tip": one short, specific improvement for that moment, or "" if it looks good.
Then "tips": the three most useful things for this climber to change on this problem, most important first, each one sentence a climber can act on in the next attempt.
Send does not measure force: never say how much force or weight a hand or foot carried. Use the wall angle in facts.wall: on overhangs and roofs, hanging out from the feet, cutting feet and bent arms on big moves can be correct, and hips turn in to the wall; on slabs, weight over the feet and straight posture matter most.
Rules: never give "keep your hips close to the wall" as general advice (research found elite climbers kept their centre of mass slightly further from the wall); talk about hips only for a specific move, such as turning a hip in to reach further. Do not invent numbers or grades; tie each tip to a measured moment where one applies; do not just list the measurements back; no injury or medical advice; if the images are not climbing, return empty lists.
Return JSON only: {"frames":[{"see":"","tip":""}],"tips":["","",""]}`;

export async function POST(request) {
  const origin = new URL(request.url).origin, from = request.headers.get('origin');
  if (from && from !== origin) return json(403, { error: 'Not allowed.' });
  const no = await refuse(request); if (no) return json(no[0], { error: no[1] });
  let body; try { body = await request.json(); } catch { return json(400, { error: 'Bad request.' }); }
  const frames = (Array.isArray(body?.frames) ? body.frames : []).slice(0, 6).map(f => ({ t: +f.t || 0, m: /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(f.img || '') })).filter(f => f.m && f.m[1].length < 600_000);
  if (frames.length < 2) return json(400, { error: 'Not enough snapshots.' });
  const f = body.facts || {}, facts = {};
  facts.evidence = (Array.isArray(f.evidence) ? f.evidence : []).slice(0, 8).map(x => String(x).slice(0, 260));
  if (['slab', 'vertical', 'overhang', 'roof'].includes(f.wall)) facts.wall = f.wall;
  for (const k of ['moveBL', 'climbSec', 'riseBL', 'travelBL', 'pathRatio', 'stops', 'stopPct', 'longStop', 'restPct', 'waitPct', 'hidPct', 'longWait', 'straightStops', 'stopsKnown', 'ups', 'legUps', 'gie', 'verdict']) if (f[k] != null) facts[k] = typeof f[k] === 'string' ? f[k].slice(0, 120) : +f[k];
  facts.snapshotSeconds = frames.map(x => Math.round(x.t));
  const key = geminiKey(); if (!key) return json(503, { error: 'AI is not switched on yet.' });
  try {
    const text = await askGemini(key, PROMPT(facts), frames.map(x => x.m[1]));
    let out; try { out = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()); } catch { return json(502, { error: 'The AI answer could not be read. Try again.' }); }
    const s = (x, n) => String(x ?? '').slice(0, n);
    return json(200, {
      frames: (Array.isArray(out.frames) ? out.frames : []).slice(0, frames.length).map((x, i) => ({ t: frames[i].t, see: s(x.see, 300), tip: s(x.tip, 200) })),
      tips: (Array.isArray(out.tips) ? out.tips : []).slice(0, 3).map(x => s(x, 240)).filter(Boolean),
    });
  } catch (e) { return json(502, { error: e.message || 'The AI is busy. Try again in a minute.' }); }
}
