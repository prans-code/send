// Daily readiness: a 5-tap morning check-in plus recent training load, turned into a score and today's suggestions.
// Sources checked on PubMed, 19 December 2026 (see RESEARCH). There is NO validated readiness score for climbers:
// the weights, bands and rules below are this app's own cautious design.

export const ITEMS = [
  ['sleep', 'Sleep', ['awful', 'poor', 'ok', 'good', 'great']],
  ['energy', 'Energy', ['drained', 'low', 'ok', 'good', 'buzzing']],
  ['sore', 'Muscles', ['very sore', 'sore', 'a bit', 'fine', 'fresh']],
  ['fingers', 'Fingers', ['painful', 'achy', 'tight', 'fine', 'perfect']],
  ['mood', 'Mind', ['stressed', 'tense', 'ok', 'calm', 'great']],
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

const BODY = ['sleep', 'energy', 'sore', 'mood'];
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
// A session counts as hard on the fingers if it was a hangboard session, a board / limit session, or a climb at effort 7+.
const fingerHard = s => s.kind === 'hang' || (s.kind === 'climb' && (/board|limit/i.test(s.type || '') || (+s.rpe || 0) >= 7));

// checks: all daily check-ins; sessions: climb/train/act records with day, min, rpe; hangs: hang records
export function readiness({ check, checks, sessions, hangs = [], today, dayAdd }) {
  if (!check) return null;
  const v = k => +check[k] || 3;

  /* ---------- CLIMB readiness: whole body (sleep, energy, muscles, mind) + recent training load ---------- */
  const well = mean(BODY.map(v));
  const past = checks.filter(c => c.day < today && c.day >= dayAdd(today, -28)).map(c => mean(BODY.map(k => +c[k] || 3)));
  const usual = past.length >= 5 ? mean(past) : null;
  let score = (well - 1) / 4 * 100;
  if (usual != null) score += (well - usual) * 20;
  const load = d0 => sessions.filter(s => s.day > dayAdd(today, -d0 - 3) && s.day <= dayAdd(today, -d0)).reduce((a, s) => a + (+s.min || 0) * (+s.rpe || 0), 0);
  const typical = mean([3, 6, 9, 12, 15, 18, 21, 24].map(load).filter(x => x > 0));
  const ratio = typical ? load(0) / typical : null;
  const hardDays = sessions.filter(s => (+s.rpe || 0) >= 8).map(s => s.day).sort().reverse();
  const sinceHard = hardDays.length ? daysBetween(hardDays[0], today) : null;
  if (ratio != null && ratio > 1.5) score -= 10;
  if (sinceHard === 0 || sinceHard === 1) score -= 10;
  score = Math.max(0, Math.min(100, Math.round(score)));
  let cb, ct, cp;
  if (score >= 75 && !(sinceHard === 0 || sinceHard === 1)) { cb = 'ok'; ct = 'Ready to push'; cp = [['Limit bouldering', 'Your hardest problems, 3–5 min rest between real attempts. Stop when moves get sloppy.', 'climb']]; }
  else if (score >= 55) { cb = 'info'; ct = 'Climb, keep it moderate'; cp = [['Volume or technique', 'Many problems 2–3 grades below your max. Quiet feet, straight arms.', 'climb'], ['Or film a problem', 'Good day for movement work with the video coach.', 'move']]; }
  else if (score >= 40) { cb = 'info'; ct = 'Easy day'; cp = [['Mobility and antagonists', 'Shoulders, push work and hips. 30–45 min, effort 4–5.', 'train']]; }
  else { cb = 'fix'; ct = 'Rest today'; cp = [['Recover', 'Sleep, eat well and walk. Hard training on a low day rarely pays off.', null]]; }
  const cw = [];
  if (usual != null) cw.push(well < usual - .3 ? 'You feel worse than your usual.' : well > usual + .3 ? 'You feel better than your usual.' : 'You feel about as usual.');
  if (sinceHard === 0) cw.push('Hard session today already.'); else if (sinceHard === 1) cw.push('Hard session yesterday.');
  if (ratio != null) cw.push(ratio > 1.5 ? `Last 3 days: ${Math.round(ratio * 10) / 10}× your usual load.` : ratio < .5 ? 'Light last 3 days.' : 'Normal load last 3 days.');
  if (v('sleep') <= 2) cw.push('Poor sleep.');

  /* ---------- FINGER readiness: how your fingers feel + time since hard finger work ---------- */
  const fv = v('fingers');
  let f = [0, 10, 35, 65, 85, 100][fv];
  const fh = [...sessions, ...hangs].filter(fingerHard).map(s => s.day).sort().reverse();
  const sinceF = fh.length ? daysBetween(fh[0], today) : null;
  if (sinceF === 0) f -= 35; else if (sinceF === 1) f -= 20; else if (sinceF === 2) f -= 8;
  const fingerDays = new Set(fh.filter(d => d > dayAdd(today, -7))).size;
  if (fingerDays >= 4) f -= 10;
  if (fv <= 1) f = Math.min(f, 15); else if (fv === 2) f = Math.min(f, 40);
  f = Math.max(0, Math.min(100, Math.round(f)));
  let fb, ft, fp;
  if (fv <= 2) { fb = 'fix'; ft = 'Rest your fingers'; fp = [['No hangs, no hard crimps', 'Open-hand, big-hold climbing at most. Legs, core and mobility are fine.', 'train'], ['See a physio if…', 'Sharp pain, a pop, swelling, or the tendon lifting off the bone when you bend the finger.', null]]; }
  else if (f >= 75) { fb = 'ok'; ft = 'Ready for max hangs'; fp = [['Max hangs', '10 s on your test edge, 3 min rest, 5 sets. Stop if a finger feels sharp.', 'hang']]; }
  else if (f >= 50) { fb = 'info'; ft = 'Light finger day'; fp = [['Easy hangs or skip', 'Sub-max hangs (well below your best), or no board at all. Avoid full crimps.', 'hang']]; }
  else { fb = 'fix'; ft = 'Let them recover'; fp = [['No hangboard today', 'Climb on jugs and slopers only, or rest the fingers fully.', null]]; }
  // the climbing plan must respect the fingers: no limit crimping when finger readiness is low
  if (f < 50 && cb !== 'fix') cp = [['Climb, spare the fingers', 'Hard moves on big holds, slopers and compression only. Skip small crimps and the board.', 'climb']];
  else if (f < 75 && cb === 'ok') cp = [['Limit bouldering, open-hand', 'Hard problems, but favour open-hand grips over full crimps. Stop when moves get sloppy.', 'climb']];
  const fw = [`Fingers feel ${ITEMS[3][2][fv - 1]}.`];
  if (sinceF === 0) fw.push('Hard finger work today already.'); else if (sinceF === 1) fw.push('Hard finger work yesterday.'); else if (sinceF === 2) fw.push('Hard finger work 2 days ago.');
  if (fingerDays >= 4) fw.push(`${fingerDays} hard finger days this week.`);

  return { climb: { score, band: cb, title: ct, plan: cp, why: cw }, finger: { score: f, band: fb, title: ft, plan: fp, why: fw } };
}

export const RESEARCH = `<details class="more research"><summary>How this works</summary>
<p><b>Check-in.</b> How you feel (sleep, fatigue, soreness, stress) reflected training load more sensitively and consistently than common objective measures, in a review of 56 studies. Single questions like these are widely used, though their measurement properties are still being established.
<small>Saw, Main & Gastin 2016, Br J Sports Med, doi:10.1136/bjsports-2015-094758 · Duignan et al. 2020, J Athl Train, doi:10.4085/1062-6050-0528.19.</small></p>
<p><b>Your usual.</b> After 5 check-ins, the score compares today with your own last 4 weeks, because adjusting load to each athlete's response is the recommended approach.
<small>Impellizzeri et al. 2020, J Athl Train, doi:10.4085/1062-6050-501-19.</small></p>
<p><b>Load.</b> Minutes × effort (session-RPE), validated against heart rate in other sports, not in climbing, and it can't tell slab from crimping. "Last 3 days vs usual" is shown as context only: it is not a valid injury predictor.
<small>Foster et al. 2001, J Strength Cond Res, PMID 11708692 · Impellizzeri et al. 2021, Sports Med, doi:10.1007/s40279-020-01378-6.</small></p>
<p><b>Two scores.</b> Climb readiness uses sleep, energy, muscles, mind and recent load. Finger readiness uses how your fingers feel and days since hard finger work (hangboard, board or limit sessions, climbs at effort 7+). After loading, tendon collagen building peaked around 24 h and stayed raised for about 3 days in general tendon research; no study gives rest days for finger pulleys, so the day penalties are this app's own.
<small>Magnusson, Langberg & Kjaer 2010, Nat Rev Rheumatol, doi:10.1038/nrrheum.2010.43.</small></p>
<p><b>Fingers.</b> Pulley injuries are the most common overuse injury in climbers, mostly from crimping; higher intensity, bouldering, crimping and previous injury are linked to more overuse injury. Resting sore fingers is this app's cautious rule, not a tested one.
<small>Miro et al. 2021, Wilderness Environ Med, doi:10.1016/j.wem.2021.01.011 · Quarmby et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1269870.</small></p>
<p><b>Sleep.</b> Losing sleep reduced sports performance, most for high-intensity and skill work.
<small>Gong et al. 2024, Nat Sci Sleep, doi:10.2147/NSS.S467531.</small></p>
<p><b>Not proven.</b> The score's weights and bands are the app's own; no readiness score is validated for climbers, and no study gives rest days needed after hard finger training.</p>
</details>`;
