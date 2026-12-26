// The week ahead: which days to climb, how hard, and when to rest. Worked out again every time you log or check in.
// It tries every way of filling the next 7 days and keeps the best one by the rules in score(). The rules follow the direction
// of the evidence in PLAN_RESEARCH, but no study has tested this plan or any weekly plan for boulderers: the numbers are Send's own.
import { daysBetween } from './fingers.js';

export const REST = 0, CLIMB = 1, HARD = 2;
const GAP = 2;                  // days between hard finger days (about 48 h, the same rule as the Finger score): the default and the least
const READY = 75;               // Finger score needed for a hard day (same as in readiness.js): the default and the least
export const SUPPORT = ['Push / antagonist', 'Shoulders', 'Core', 'Legs & mobility'];   // names match the templates in Train
const wdOf = s => new Date(s + 'T12:00').getDay();

// how many days a week you climb now, from the last 4 weeks (3 until there is enough to go on)
export function usualCount(climbDays, today, dayAdd) {
  const first = [...climbDays].sort()[0]; if (!first || daysBetween(first, today) < 13) return 3;
  const span = Math.min(28, daysBetween(first, today) + 1), n = [...climbDays].filter(d => d > dayAdd(today, -span) && d <= today).length;
  return n < 3 ? 3 : Math.max(2, Math.min(5, Math.round(n / span * 7)));
}

// at most two hard days a week, one if you climb twice or less, or are still new to it
export const maxHard = (n, best) => n <= 2 || best == null || best <= 2 ? 1 : 2;

/* Inputs: climbDays = Set of days you climbed; loads = finger loads (fingers.js) with .hard (needs a day's gap after it)
   and .top (counts as one of the week's hard days: maximal hangs, limit or board climbing, effort 8+, or a send at your best grade); trains = off-wall sessions;
   R = today's readiness or null before the check-in; fingers = today's tap 1-5 or null; n = climbing days a week;
   allowed = weekdays you can climb (0 = Sunday), empty = any; fix = { day: 'climb' | 'off' } set by you; best = best grade, 90 days;
   gap and ready = your own values from advice.js, never below the defaults; most = upper limit on hard days, lower during a gentle start (setup.js) */
export function planWeek({ today, dayAdd, climbDays, loads, trains = [], R = null, fingers = null, n, allowed = [], fix = {}, best = null, gap = GAP, ready: need = READY, most = 2 }) {
  gap = Math.max(GAP, gap); need = Math.max(READY, need);
  const days = [0, 1, 2, 3, 4, 5, 6].map(d => dayAdd(today, d)), past = [6, 5, 4, 3, 2, 1].map(d => dayAdd(today, -d));
  const hardDays = new Set(loads.filter(l => l.hard).map(l => l.day)), topDays = new Set(loads.filter(l => l.top).map(l => l.day)), climbed = climbDays.has(today);
  const pastT = past.map(d => +topDays.has(d));
  const pastC = past.map(d => +climbDays.has(d)), pastH = past.map(d => +hardDays.has(d)), hMax = Math.min(most, maxHard(n, best));
  // your usual weekdays (climbed on 40% or more of the last 8 weeks) break ties
  const wk = Math.max(1, Math.min(8, Math.ceil(daysBetween([...climbDays].sort()[0] || today, today) / 7))), from = dayAdd(today, -56), habit = [0, 0, 0, 0, 0, 0, 0];
  for (const d of climbDays) if (d > from) habit[wdOf(d)]++;
  const usual = habit.map(x => wk >= 3 && x / wk >= .4);
  const sore = fingers != null && fingers <= 2, hurt = fingers != null && fingers <= 1, fc = R?.finger.forecast;

  // what each day may be
  const may = days.map((d, i) => {
    if (i === 0 && climbed) return [hardDays.has(d) ? HARD : CLIMB];
    if (fix[d] === 'off') return [REST];
    const forced = fix[d] === 'climb';
    if (!forced) {
      if (allowed.length && !allowed.includes(wdOf(d))) return [REST];
      if (hurt && i < 3) return [REST];                          // painful fingers: no climbing for now
      if (i === 0 && R && R.climb.score < 55) return [REST];     // a low day
    }
    const o = forced ? [CLIMB] : [REST, CLIMB];
    const ready = !sore && (!fc || (fc[Math.min(i, 4)] >= need));
    if (ready && !(i === 0 && (!R ? false : R.climb.band !== 'ok')) && !(i === 0 && hardDays.has(d))) o.push(HARD);
    return o;
  });

  const score = p => {
    const c = [...pastC, ...p.map(x => +(x > 0))], hd = p.map(x => +(x === HARD)), h = [...pastH, ...hd], q = [...pastT, ...(climbed ? [+topDays.has(today), ...hd.slice(1)] : hd)]; let s = 0;
    for (let i = 6; i < 13; i++) {
      const d = i - 6, forced = fix[days[d]] === 'climb';
      const cs = c.slice(i - 6, i + 1).reduce((a, x) => a + x, 0), hs = q.slice(i - 6, i + 1).reduce((a, x) => a + x, 0);
      if (cs > n) s -= 3 * (cs - n);
      if (hs > hMax && hd[d] && !(d === 0 && climbed)) return -1e9;                   // never plan a hard day above the weekly limit
      if (h[i]) { for (let g = 1; g < gap; g++) if (h[i - g]) return -1e9; s += 2.2 - d * .02; if (!c[i - 1]) s += .5; }
      if (c[i] && c[i - 1]) s -= n >= 5 ? .4 : 1.2;                                     // back-to-back days
      if (c[i] && c[i - 1] && c[i - 2]) s -= 2;
      if (c[i] && usual[wdOf(days[d])]) s += .8;
      if (c[i] && !forced && sore && d === 0) s -= 1.5;
    }
    s -= 2.5 * Math.abs(n - p.filter(x => x > 0).length);
    if (R && R.climb.band === 'ok' && p[0] === HARD) s += 2.5;                            // fresh today counts for more than fresh later
    return s;
  };
  let bestP = null, top = -Infinity;
  const walk = (i, p) => { if (i === 7) { const s = score(p); if (s > top) { top = s; bestP = [...p]; } return; } for (const t of may[i]) { p[i] = t; walk(i + 1, p); } };
  walk(0, []);
  // two forced days side by side can leave no legal plan with a hard day: every day still allows an easier one, so this always finds something
  bestP ||= may.map(m => m[0]);

  // off-wall work goes on days without climbing, away from the day before a hard one, and one day stays completely free
  const doneS = trains.filter(x => x.day > dayAdd(today, -6) && x.day <= today && SUPPORT.includes(x.focus)).length;
  const free = days.map((d, i) => i).filter(i => !bestP[i] && fix[days[i]] !== 'off' && !(i === 0 && (R?.climb.band === 'fix' || trains.some(x => x.day === today))));
  const rests = bestP.filter(x => !x).length, want = Math.max(0, Math.min((n >= 5 ? 1 : 2) - doneS, rests - 1)), sup = [];
  while (sup.length < want) {
    const c = free.filter(i => !sup.includes(i)).map(i => [i, (bestP[i + 1] === HARD ? -2 : 0) + (sup.some(j => Math.abs(j - i) === 1) ? -1.5 : 0) - i * .05]).sort((a, b) => b[1] - a[1])[0];
    if (!c) break; sup.push(c[0]);
  }
  const lastOf = f => trains.filter(x => x.focus === f).map(x => x.day).sort().at(-1) || '';
  const order = [...SUPPORT].sort((a, b) => lastOf(a).localeCompare(lastOf(b)));
  sup.sort((a, b) => a - b);

  let easy = 0;
  const out = days.map((day, i) => {
    const t = bestP[i], fixed = fix[day] || null;
    if (i === 0 && climbed) return { day, type: 'done', hard: t === HARD, fixed };
    if (t === HARD) return { day, type: 'hard', fixed };
    if (t === CLIMB) return { day, type: sore ? 'gentle' : easy++ % 2 ? 'technique' : 'volume', fixed };
    if (sup.includes(i)) return { day, type: 'support', focus: order[sup.indexOf(i) % order.length], fixed };
    return { day, type: 'rest', fixed };
  });
  const did = pastC.reduce((a, x) => a + x, 0) + +climbed;
  // why today is not a climbing day, in one sentence
  const t0 = out[0]; let why = '';
  if (t0.type === 'rest' || t0.type === 'support') {
    const run = [1, 2, 3].findIndex(d => !climbDays.has(dayAdd(today, -d)));
    why = fix[today] === 'off' ? 'You marked today as a day off.' : hurt ? 'Your fingers hurt, so no climbing for now.' : R && R.climb.score < 55 ? 'Your body needs an easier day.'
      : allowed.length && !allowed.includes(wdOf(today)) ? 'Today is not one of your climbing days.'
        : did >= n ? `You have climbed ${did} days in the last 7${did > n ? ', more than your usual' : ''}.` : run !== 0 ? (run === 1 ? 'You climbed yesterday.' : `You climbed ${run < 0 ? 3 : run} days in a row.`) : 'A day off now leaves you fresher for the next one.';
  }
  return { days: out, n, did, hMax, why, sore, next: out.find((d, i) => i && ['hard', 'volume', 'technique', 'gentle'].includes(d.type)) || null };
}

// stored names stay as they are; this is what the screen says
export const focusName = f => ({ 'Push / antagonist': 'Push muscles', 'Legs & mobility': 'Legs and stretching' })[f] || f;
const TITLE = { hard: 'Hard day', volume: 'Lots of easier climbs', technique: 'Technique', gentle: 'Big holds only', support: 'Training off the wall', rest: 'Rest', done: 'Climbed' };
const SHORT = { hard: 'Hard', volume: 'Easier', technique: 'Skills', gentle: 'Gentle', support: 'Train', rest: 'Rest', done: 'Done' };

// [title, what to do, screen] for one planned day. hangs = you use a hangboard; load = weight line for max hangs
export function dayText(d, { GR, best, hangs, project, session, weak, shift = 0, mins = null, atHome = false }) {
  const g = (a, b) => { a = Math.max(0, a); b = Math.max(0, b); return a === b ? GR[a] : `${GR[a]}–${GR[b]}`; };
  switch (d.type) {
    case 'hard': return [hangs ? 'Max hangs, then hard climbing' : 'Hard climbing', (project ? `Give ${project.name} (${GR[project.grade]}) your best tries` : best != null ? `Try ${g(best, Math.min(GR.length - 1, best + 1))}` : 'Your hardest problems') + ', with 3–5 min rest between them. Stop when moves get sloppy.', hangs ? 'hang' : 'climb'];
    case 'volume': return ['Lots of easier climbs', (best != null ? `Lots of ${g(best - 3 + shift, best - 2 + shift)}` : 'Lots of easy problems') + `, each one done well${weak ? `, mostly on ${weak}, where you have most to gain` : ''}. Finish with something left.`, 'climb'];
    case 'technique': return ['Technique', (best != null ? `${g(best - 3 + shift, best - 2 + shift)}, slowly: ` : 'Easy problems, slowly: ') + 'quiet feet and straight arms. Film one and look at it in Move.', 'move'];
    case 'gentle': return ['Big holds only', 'If your fingers feel fine that day: jugs and slopers, open hand, no hard moves. Skip it if they are still sore.', 'climb'];
    case 'support': return [focusName(d.focus), `${mins || '30–45'} min ${atHome ? 'at home, with what you have' : 'off the wall'}, nothing too hard. Your fingers get the day off.`, 'train'];
    case 'done': return ['Climbed', session || '', 'climb'];
  }
  return ['Rest', 'Sleep, eat, walk. Recovery is part of the plan.', null];
}

// the week drawn as a route: hard days are the high holds, rest is on the ground
export function weekSvg(plan, today, sel = -1) {
  const Y = { hard: 20, done: 34, volume: 46, technique: 46, gentle: 58, support: 68, rest: 84 }, X = i => 25 + i * 50, y = d => d.type === 'done' && d.hard ? 20 : Y[d.type];
  const pts = plan.days.map((d, i) => [X(i), y(d)]);
  let rope = `M${pts[0]}`; for (let i = 1; i < 7; i++) { const m = (pts[i - 1][0] + pts[i][0]) / 2; rope += `C${m} ${pts[i - 1][1]} ${m} ${pts[i][1]} ${pts[i]}`; }
  const wd = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
  const mark = (d, x, y) => d.type === 'hard' ? `<path class="hold" transform="translate(${x - 12} ${y - 9})" d="M1 10c2-8 13-11 19-5s4 13-4 14-17-1-15-9z"/>`
    : d.type === 'done' ? `<circle class="wdone" cx="${x}" cy="${y}" r="9"/><path class="wtick" d="M${x - 4} ${y}l3 3.4 5-6.4"/>`
      : d.type === 'support' ? `<circle class="wsup" cx="${x}" cy="${y}" r="5"/>` : d.type === 'rest' ? `<path class="wrest" d="M${x - 6} ${y}h12"/>`
        : `<ellipse class="past wclimb" cx="${x}" cy="${y}" rx="10" ry="7" transform="rotate(-8 ${x} ${y})"/>`;
  const label = plan.days.map((d, i) => (i ? wd(d.day) : 'Today') + ': ' + TITLE[d.type]).join(', ');
  return `<svg class="week" viewBox="0 0 350 128" role="img" aria-label="${label}"><path class="ground" d="M0 92c80-3 180 3 350-1"/><path class="rope" d="${rope}"/>
  ${plan.days.map((d, i) => mark(d, ...pts[i]) + `<text class="wd${i ? '' : ' now'}" x="${X(i)}" y="110" text-anchor="middle">${i ? wd(d.day) : 'Today'}</text><text x="${X(i)}" y="125" text-anchor="middle">${SHORT[d.type]}</text>`).join('')}</svg>`;
}

export const PLAN_RESEARCH = `<details class="more research"><summary>Why these days</summary>
<p><b>What Send does.</b> It plans the next 7 days again whenever you log something or check in. Hard days go only where your finger score is forecast at 75 or more, with at least a day between them. The rest of your climbing days are easier. A missed day is not added on later.</p>
<p><b>Two hard finger days a week.</b> Trials in which finger strength went up used two hangboard sessions a week, for 4 and for 10 weeks, on top of normal climbing. Whether two is better than one or three has not been tested.
<small>Hermans et al. 2022, Front Sports Act Living, doi:10.3389/fspor.2022.888158 · Devise et al. 2022, Front Sports Act Living, doi:10.3389/fspor.2022.862782.</small></p>
<p><b>Climbing comes first.</b> In 31 advanced boulderers, 5 weeks of extra finger training made fingers stronger, but bouldering did not improve. So hangs are a small part of a hard day, not a day of their own.
<small>Saeterbakken et al. 2024, Front Physiol, doi:10.3389/fphys.2024.1461820.</small></p>
<p><b>Rest between.</b> After a bouldering competition grip strength was back within 24 h, but climbers only felt ready again after 60 h.
<small>Gáspari et al. 2024, Front Sports Act Living, doi:10.3389/fspor.2024.1251047.</small></p>
<p><b>Off-wall days.</b> Among 488 climbers seen for a finger injury at two clinics, those who also did strength training had an inflamed finger joint less often. It is a link, not proof that the training protected them.
<small>Schöffl et al. 2026, Front Sports Act Living, doi:10.3389/fspor.2026.1994765.</small></p>
<p><b>Send's own choices.</b> The number of hard, easy and off-wall days, and the order. No study has tested a weekly plan for boulderers, so if it feels like too much, take the day off: it plans around you.</p>
</details>`;
