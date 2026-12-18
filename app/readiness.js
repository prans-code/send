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

// checks: all daily check-ins; sessions: climb/train records with day, min, rpe; today, dayAdd from app.js
export function readiness({ check, checks, sessions, today, dayAdd }) {
  if (!check) return null;
  const vals = ITEMS.map(([k]) => +check[k] || 3);
  const well = mean(vals);                                   // 1..5
  // compare with your own usual (last 28 days of check-ins), once there are at least 5
  const past = checks.filter(c => c.day < today && c.day >= dayAdd(today, -28)).map(c => mean(ITEMS.map(([k]) => +c[k] || 3)));
  const usual = past.length >= 5 ? mean(past) : null;
  let score = (well - 1) / 4 * 100;
  if (usual != null) score += (well - usual) * 20;            // below your own norm pulls it down, above lifts it
  // recent load (minutes x effort) over the last 3 days vs your usual 3 days in the past 4 weeks: context only
  const load = d0 => sessions.filter(s => s.day > dayAdd(today, -d0 - 3) && s.day <= dayAdd(today, -d0)).reduce((a, s) => a + (+s.min || 0) * (+s.rpe || 0), 0);
  const windows = [3, 6, 9, 12, 15, 18, 21, 24].map(load);
  const typical = mean(windows.filter(x => x > 0));
  const ratio = typical ? load(0) / typical : null;
  const hardDays = sessions.filter(s => (+s.rpe || 0) >= 8).map(s => s.day).sort().reverse();
  const sinceHard = hardDays.length ? Math.round((new Date(today) - new Date(hardDays[0])) / 864e5) : null;
  if (ratio != null && ratio > 1.5) score -= 10;
  if (sinceHard === 0 || sinceHard === 1) score -= 10;
  score = Math.max(0, Math.min(100, Math.round(score)));
  const fingers = +check.fingers || 3;

  let band, title, plan;
  if (fingers <= 2) {
    band = 'fix'; title = 'Fingers first';
    plan = [['Rest the fingers', 'No hangboard and no hard crimping today. Easy open-hand climbing, mobility or legs instead.', 'train'],
      ['See a physio if…', 'Sharp pain, a pop, swelling, or the tendon lifting off the bone when you bend the finger: get it checked rather than climbing through it.', null]];
  } else if (score >= 75 && !(sinceHard === 0 || sinceHard === 1)) {
    band = 'ok'; title = 'Ready to push';
    plan = [['Limit bouldering', 'Your hardest problems, 3–5 min rest between real attempts. Stop when moves get sloppy.', 'climb'],
      ['Or max hangs', '10 s hangs on your test edge, 3 min rests, 5 sets.', 'hang']];
  } else if (score >= 55) {
    band = 'info'; title = 'Climb, keep it moderate';
    plan = [['Volume or technique', 'Many problems 2–3 grades below your max. Focus on quiet feet and straight arms.', 'climb'],
      ['Or film a problem', 'Good day to work on movement with the video coach.', 'move']];
  } else if (score >= 40) {
    band = 'info'; title = 'Easy day';
    plan = [['Mobility and antagonists', 'Shoulders, push work and hips. 30–45 min, effort 4–5.', 'train'],
      ['Or easy mileage', 'Easy climbing only, nothing near your limit.', 'climb']];
  } else {
    band = 'fix'; title = 'Rest today';
    plan = [['Recover', 'Sleep, eat well and walk. Hard training on a low day rarely pays off.', null]];
  }
  const why = [];
  if (usual != null) why.push(well < usual - .3 ? 'You feel worse than your usual.' : well > usual + .3 ? 'You feel better than your usual.' : 'You feel about as usual.');
  if (sinceHard === 0) why.push('You trained hard today already.'); else if (sinceHard === 1) why.push('Hard session yesterday.');
  if (ratio != null) why.push(ratio > 1.5 ? `Last 3 days: ${Math.round(ratio * 10) / 10}× your usual load.` : ratio < .5 ? 'Light last 3 days.' : 'Normal load last 3 days.');
  if (+check.sleep <= 2) why.push('Poor sleep.');
  return { score, band, title, plan, why };
}

export const RESEARCH = `<details class="more research"><summary>How this works</summary>
<p><b>Check-in.</b> How you feel (sleep, fatigue, soreness, stress) reflected training load more sensitively and consistently than common objective measures, in a review of 56 studies. Single questions like these are widely used, though their measurement properties are still being established.
<small>Saw, Main & Gastin 2016, Br J Sports Med, doi:10.1136/bjsports-2015-094758 · Duignan et al. 2020, J Athl Train, doi:10.4085/1062-6050-0528.19.</small></p>
<p><b>Your usual.</b> After 5 check-ins, the score compares today with your own last 4 weeks, because adjusting load to each athlete's response is the recommended approach.
<small>Impellizzeri et al. 2020, J Athl Train, doi:10.4085/1062-6050-501-19.</small></p>
<p><b>Load.</b> Minutes × effort (session-RPE), validated against heart rate in other sports, not in climbing, and it can't tell slab from crimping. "Last 3 days vs usual" is shown as context only: it is not a valid injury predictor.
<small>Foster et al. 2001, J Strength Cond Res, PMID 11708692 · Impellizzeri et al. 2021, Sports Med, doi:10.1007/s40279-020-01378-6.</small></p>
<p><b>Fingers.</b> Pulley injuries are the most common overuse injury in climbers, mostly from crimping; higher intensity, bouldering, crimping and previous injury are linked to more overuse injury. Resting sore fingers is this app's cautious rule, not a tested one.
<small>Miro et al. 2021, Wilderness Environ Med, doi:10.1016/j.wem.2021.01.011 · Quarmby et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1269870.</small></p>
<p><b>Sleep.</b> Losing sleep reduced sports performance, most for high-intensity and skill work.
<small>Gong et al. 2024, Nat Sci Sleep, doi:10.2147/NSS.S467531.</small></p>
<p><b>Not proven.</b> The score's weights and bands are the app's own; no readiness score is validated for climbers, and no study gives rest days needed after hard finger training.</p>
</details>`;
