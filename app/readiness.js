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

import { loadLine } from './hangs.js';
import { daysBetween, fingerLoad, fatigueOn, maxGrade, DEFAULT_HALF, DEFAULT_REF } from './fingers.js';
const BODY = ['sleep', 'energy', 'sore', 'mood'];

// checks: daily check-ins; sessions: rated climb/train/act/hangboard records (for whole-body load);
// climbs: all climbs (rated or not); fingerRecs: hang tests, hangboard sessions, pulling sessions; learned: from learn();
// gap, ready: your own days between hard finger days and score for a hard day, from advice.js (never below 2 and 75)
// noMax: why there are no max hangs for you now, or null; first: the first weeks of a gentle start; mins: your time for a session (setup.js)
// hangLoad: the weight for max hangs, from maxHangLoad() (null without a recent test)
export function readiness({ check, checks, sessions, climbs = [], fingerRecs = [], hangLoad, learned, gap = 2, ready = 75, noMax = null, first = false, mins = null, today, dayAdd }) {
  gap = Math.max(2, gap); ready = Math.max(75, ready);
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
  if (score >= 75 && !(sinceHard === 0 || sinceHard === 1)) { cb = 'ok'; ct = first ? 'Fresh' : 'Ready to push'; cp = first ? [['Climb, and stay below your limit', 'Easy and medium problems on big holds. Finish while you still feel good.', 'climb']] : [['Your hardest problems', 'Rest 3–5 min between real tries. Stop when moves get sloppy.', 'climb']]; }
  else if (score >= 55) { cb = 'info'; ct = 'Climb, keep it moderate'; cp = [['Lots of easier climbs', '2–3 grades below your best. Quiet feet, straight arms.', 'climb'], ['Or film a problem', 'Good day for movement work with the video coach.', 'move']]; }
  else if (score >= 40) { cb = 'info'; ct = 'Easy day'; cp = [['Stretch and push muscles', 'Shoulders, push-ups and hips. ' + (mins || '30–45') + ' min, nothing too hard.', 'train']]; }
  else { cb = 'fix'; ct = 'Rest today'; cp = [['Recover', 'Sleep, eat well and walk. Hard training on a low day rarely pays off.', null]]; }
  const cw = [];
  if (usual != null) cw.push(well < usual - .3 ? 'You feel worse than your usual.' : well > usual + .3 ? 'You feel better than your usual.' : 'You feel about as usual.');
  if (sinceHard === 0) cw.push('Hard session today already.'); else if (sinceHard === 1) cw.push('Hard session yesterday.');
  if (ratio != null) cw.push(ratio > 1.5 ? `Last 3 days: ${Math.round(ratio * 10) / 10}× your usual load.` : ratio < .5 ? 'Light last 3 days.' : 'Normal load last 3 days.');
  if (v('sleep') <= 2) cw.push('Poor sleep.');

  /* ---------- FINGER readiness: how your fingers feel, minus finger fatigue left from climbing and hangboarding ---------- */
  const L = learned || { half: DEFAULT_HALF, sens: 1, ref: DEFAULT_REF, n: 0, facts: [] };
  const best = maxGrade(climbs, today, dayAdd);
  const loads = [...climbs, ...fingerRecs].map(x => ({ day: x.day, x, ...fingerLoad(x, best) })).filter(l => l.fl > 0);
  const fv = v('fingers');
  // feel: your tap, compared with your own usual once there are 5 check-ins
  const fpast = checks.filter(c => c.day < today && c.day >= dayAdd(today, -28) && c.fingers).map(c => +c.fingers);
  const fusual = fpast.length >= 5 ? mean(fpast) : null;
  let f = [0, 10, 35, 65, 85, 100][fv] + (fusual != null ? (fv - fusual) * 10 : 0);
  // fatigue: every climbing and hangboard session adds finger load, which halves every L.half hours
  const fat = fatigueOn(today, loads, L.half), rel = fat / L.ref;
  const pen = Math.min(50, 30 * rel * L.sens);
  f -= pen;
  const hardF = loads.filter(l => l.hard).sort((a, b) => b.day.localeCompare(a.day))[0];
  const sinceF = hardF ? daysBetween(hardF.day, today) : null;
  const fingerDays = new Set(loads.filter(l => l.hard && l.day > dayAdd(today, -7)).map(l => l.day)).size;
  if (fingerDays >= 4) f -= 10;
  if (fv <= 1) f = Math.min(f, 15); else if (fv === 2) f = Math.min(f, 40);
  f = Math.max(0, Math.min(100, Math.round(f)));
  // forecast: the same formula run forward, with no new finger load and the feel climbing one step a day back to your usual
  // (both are this app's own simplifications). No forecast for achy or painful fingers: those need watching, not a date.
  let forecast = null, readyIn = null;
  if (fv >= 3) {
    const back = Math.max(fv, Math.round(fusual ?? 4));
    forecast = [f, 1, 2, 3, 4].map((x, d) => {
      if (!d) return f;
      const lv = Math.min(back, fv + d), days = new Set(loads.filter(l => l.hard && l.day > dayAdd(today, d - 7)).map(l => l.day)).size;
      const s = [0, 10, 35, 65, 85, 100][lv] + (fusual != null ? (lv - fusual) * 10 : 0) - Math.min(50, 30 * rel * Math.pow(.5, d * 24 / L.half) * L.sens) - (days >= 4 ? 10 : 0);
      return Math.max(0, Math.min(100, Math.round(s)));
    });
    const i = forecast.findIndex((s, d) => s >= ready && (sinceF == null || sinceF + d >= gap)); readyIn = i < 0 ? null : i;
  }
  const lab = l => l.x.kind === 'climb' ? l.x.type.toLowerCase() + ' session' : l.x.kind === 'hangs' ? 'hangboard session' : l.x.kind === 'hang' ? 'max-hang test' : 'pulling session';
  const ago = d => d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
  let fb, ft, fp;
  const recentMax = sinceF != null && sinceF < gap;              // high-intensity finger work in the last ~48 h (or your own longer gap)
  if (fv <= 2) { fb = 'fix'; ft = 'Rest your fingers'; fp = [fv <= 1 ? ['No hangs, no climbing', 'Nothing that loads sore fingers today.', null] : ['No hangs, no hard crimps', 'Open-hand, big-hold climbing at most. Legs, core and mobility are fine.', 'train'], ['See a physio if…', 'Sharp pain, a pop, swelling, or the tendon lifting off the bone when you bend the finger.', null]]; }
  else if (f >= ready && !recentMax && noMax) { fb = 'ok'; ft = 'Fingers feel good'; fp = [['No max hangs for now', noMax, null]]; }
  else if (f >= ready && !recentMax) { fb = 'ok'; ft = 'Ready for max hangs'; fp = [['Max hangs, fresh', 'Once you are warm: 5 hangs of 10 s, 3 min rest. ' + (hangLoad ? '' : 'Do the strength test first and Send will tell you what weight to use. ') + 'Stop if a finger feels sharp.', 'hang']]; }
  else if (f >= 50) { fb = 'info'; ft = recentMax ? 'No max hangs today' : 'Light finger day'; fp = [[recentMax ? 'Skip max hangs' : 'Easy hangs, feet on the floor', recentMax ? `You did a ${lab(hardF)} ${ago(sinceF)}. Leave about ${gap * 24} h between maximal finger sessions.` : '10 minutes, only a light strain in the forearms, 6 h or more away from climbing. Or no board at all. Avoid full crimps.', 'hang']]; }
  else { fb = 'fix'; ft = 'Let them recover'; fp = [['No hangboard today', 'Climb on jugs and slopers only, or rest the fingers fully.', null]]; }
  const fw = [`Fingers feel ${ITEMS[3][2][fv - 1]}${fusual != null ? (fv < fusual - .4 ? ', worse than your usual' : fv > fusual + .4 ? ', better than your usual' : '') : ''}.`];
  if (pen >= 3) { const top = loads.filter(l => daysBetween(l.day, today) <= 3).sort((a, b) => b.fl * Math.pow(.5, daysBetween(b.day, today) * 24 / L.half) - a.fl * Math.pow(.5, daysBetween(a.day, today) * 24 / L.half))[0];
    fw.push(`Finger fatigue −${Math.round(pen)}${top ? `, mostly from ${lab(top)} ${ago(daysBetween(top.day, today))}` : ''}.`); }
  if (fingerDays >= 4) fw.push(`${fingerDays} hard finger days this week.`);

  /* ---------- CROSSOVER: the two plans must agree ---------- */
  if (fv <= 1 && cb !== 'fix') cp = [['Train around your fingers', 'Legs, core and hips today. Leave climbing until they stop hurting.', 'train']];
  else if (f < 50 && score >= 55) cp = [['Climb, but spare your fingers', (first ? 'Easy problems' : 'Hard moves') + ' on big holds and slopers. Skip small crimps and the board.', 'climb']];
  else if (f < 75 && cb === 'ok' && !first) cp = [['Hard problems, open hand', 'Try hard, but keep off full crimps. Stop when moves get sloppy.', 'climb']];
  if (score < 55 && fb !== 'fix') { fb = 'info'; fp = [['Skip the hangboard too', 'Your body needs an easier day; hanging hard on a low day brings little.', null]]; }
  if (cb === 'fix' && ft === 'Let them recover') fp = [['No hangboard today', 'Let your fingers rest with the rest of you.', null]];
  if (fb === 'ok' && cb === 'ok' && !noMax) cp = [['Hang first, then climb', 'Max hangs while fresh, then climb. Or split them across two days.', 'hang'], ...cp];

  return { climb: { score, band: cb, title: ct, plan: cp, why: cw }, finger: { score: f, band: fb, title: ft, plan: fp, why: fw, fatigue: Math.round(fat), ref: Math.round(L.ref), half: L.half, forecast, readyIn } };
}

export const RESEARCH = `<details class="more research"><summary>How this works</summary>
<p><b>Check-in.</b> How you feel (sleep, fatigue, soreness, stress) reflected training load more sensitively and consistently than common objective measures, in a review of 56 studies. Single questions like these are widely used, though their measurement properties are still being established.
<small>Saw, Main & Gastin 2016, Br J Sports Med, doi:10.1136/bjsports-2015-094758 · Duignan et al. 2020, J Athl Train, doi:10.4085/1062-6050-0528.19.</small></p>
<p><b>Your usual.</b> After 5 check-ins, the score compares today with your own last 4 weeks, because adjusting load to each athlete's response is the recommended approach.
<small>Impellizzeri et al. 2020, J Athl Train, doi:10.4085/1062-6050-501-19.</small></p>
<p><b>Load.</b> Minutes × effort (session-RPE), validated against heart rate in other sports, not in climbing, and it can't tell slab from crimping. "Last 3 days vs usual" is shown as context only: it is not a valid injury predictor.
<small>Foster et al. 2001, J Strength Cond Res, PMID 11708692 · Impellizzeri et al. 2021, Sports Med, doi:10.1007/s40279-020-01378-6.</small></p>
<p><b>Two scores.</b> Climb readiness uses sleep, energy, muscles, mind and recent whole-body load. Finger readiness uses how your fingers feel, minus the finger fatigue left from climbing and hangboarding.</p>
<p><b>Finger recovery.</b> After a bouldering competition, grip strength was back within 24 h, but climbers only felt ready to climb again after 60 h, and that varied a lot between people. Tendon collagen building peaked at 24 h and stayed raised at 72 h after hard exercise (measured in the knee tendon, not fingers). So Send halves finger fatigue every 24 h by default and learns your own rate; it asks for about 48 h between maximal finger sessions.
<small>Gáspari et al. 2024, Front Sports Act Living, doi:10.3389/fspor.2024.1251047 · Miller et al. 2005, J Physiol, doi:10.1113/jphysiol.2005.093690 · Magnusson et al. 2010, Nat Rev Rheumatol, doi:10.1038/nrrheum.2010.43.</small></p>
<p><b>What loads fingers most.</b> A crimp puts up to 36× more force on the A2 pulley than an open grip; small edges, eccentric loading and campus-style moves load pulleys hardest. So board and limit sessions count 1.3×, volume 0.8×, technique 0.6×, and sends within a grade of your best 1.15× (these weights are Send's own). Hangboard sessions and max-hang tests count too, pulling workouts and easy hangs with your feet on the floor a little.
<small>Vigouroux et al. 2006, J Biomech, doi:10.1016/j.jbiomech.2005.08.027 · Schöffl I et al. 2009, J Biomech, doi:10.1016/j.jbiomech.2009.04.049 · Fischer et al. 2026, Sports Biomech, doi:10.1080/14763141.2026.2621171.</small></p>
<p><b>Crossover.</b> Climbing and hangboarding load the same fingers, so each counts against the other. No study measures how much, or whether order matters; "hang first while fresh" is common coaching practice, not a tested rule. Adding hangboard training to climbing increased finger strength in trials.
<small>Mundry et al. 2021, Sci Rep, doi:10.1038/s41598-021-92898-2 · Hermans et al. 2022, Front Sports Act Living, doi:10.3389/fspor.2022.888158.</small></p>
<p><b>Learning you.</b> Each person responds differently to the same load, so after 14 check-ins Send compares how your fingers feel with the load before, and slowly shifts from the defaults to your own recovery rate and sensitivity (your data counts more as it grows). Fitting personal recovery curves is uncertain even in elite athletes, so changes stay small and limited.
<small>Saw et al. 2016, Br J Sports Med, doi:10.1136/bjsports-2015-094758 · Hellard et al. 2006, J Sports Sci, doi:10.1080/02640410500244697.</small></p>
<p><b>Fingers.</b> Pulley injuries are the most common overuse injury in climbers, mostly from crimping; higher intensity, bouldering, crimping and previous injury are linked to more overuse injury. Resting sore fingers is this app's cautious rule, not a tested one.
<small>Miro et al. 2021, Wilderness Environ Med, doi:10.1016/j.wem.2021.01.011 · Quarmby et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1269870.</small></p>
<p><b>Sleep.</b> Losing sleep reduced sports performance, most for high-intensity and skill work.
<small>Gong et al. 2024, Nat Sci Sleep, doi:10.2147/NSS.S467531.</small></p>
<p><b>Not proven.</b> The score's weights and bands are the app's own; no readiness score is validated for climbers, and no study gives rest days needed after hard finger training.</p>
</details>`;
