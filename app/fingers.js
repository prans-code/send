// Finger load, how it fades, and what Send learns about you.
// Evidence (PubMed, checked 19 December 2026) and the app's own choices are listed in readiness.js (RESEARCH).
// Nothing here is a validated climbing model: no study gives finger load per session or finger recovery in days,
// so every weight below is this app's own, chosen to match the direction of the evidence.

export const DEFAULT_HALF = 24;      // hours for finger fatigue to halve (app's own; grip back by 24 h, readiness by 60 h: Gáspari 2024)
export const DEFAULT_REF = 600;      // finger load of a typical big session (90 min at effort ~7) until we know yours

// How hard a session is on the fingers, relative to plain bouldering (app's own weights):
// board and limit climbing mean small edges, crimps and dynamic moves, which load the pulleys most (Vigouroux 2006; Schöffl 2009; Fischer 2026).
const TYPE_W = { 'Board': 1.3, 'Limit bouldering': 1.3, 'Outdoor bouldering': 1.1, 'Gym bouldering': 1, 'Climbing (watch)': 1, 'Volume': .8, 'Technique': .6 };
const ASSUMED_RPE = 5;               // unrated climbs still count, as a moderate session, until you rate them

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
// calendar days from a to b. Each date is worked out once and remembered: learning compares hundreds of thousands of pairs.
const dayNo = new Map(), num = s => { let n = dayNo.get(s); if (n === undefined) dayNo.set(s, n = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5); return n; };
export const daysBetween = (a, b) => num(b) - num(a);
const quant = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

// your best grade in the last 90 days (index into V-grades), from logged sends
export function maxGrade(climbs, today, dayAdd) {
  const from = dayAdd(today, -90); let m = -1;
  for (const c of climbs) if (c.day > from && c.hard != null) m = Math.max(m, c.hard);
  return m < 0 ? null : m;
}

// one record -> finger load points. Returns { fl, hard, why } (hard = a high-intensity finger session)
export function fingerLoad(x, best) {
  if (x.kind === 'climb') {
    const rpe = +x.rpe || ASSUMED_RPE, w = TYPE_W[x.type] ?? 1;
    const near = best != null && x.hard != null && x.hard >= best - 1;     // sends within a grade of your best
    const fl = (+x.min || 60) * rpe * w * (near ? 1.15 : 1);
    return { fl, hard: /Board|Limit/.test(x.type || '') || rpe >= 8 || near, near };
  }
  // easy hangs (feet on the floor, about 40% effort) are light finger work, unless you rate them hard
  if (x.kind === 'hangs' && x.easy) { const rpe = +x.rpe || 3; return { fl: (+x.min || 10) * rpe * .6, hard: rpe >= 7 }; }
  if (x.kind === 'hangs') return { fl: (+x.min || 15) * (+x.rpe || 7) * 1.3, hard: true };   // hangboard session (timer)
  if (x.kind === 'hang') return { fl: 120, hard: true };                                    // max-hang test
  if (x.kind === 'train' && /Pull/i.test(x.focus || '')) return { fl: (+x.min || 45) * (+x.rpe || 5) * .25, hard: false };
  return { fl: 0, hard: false };
}

// finger fatigue left on a given day from everything before (and on) it
export function fatigueOn(day, loads, half) {
  let f = 0;
  for (const l of loads) { const d = daysBetween(l.day, day); if (d < 0 || d > 7) continue; f += l.fl * Math.pow(.5, d * 24 / half); }
  return f;
}

/* ---------------- learning ---------------- */
// Pearson correlation and least-squares slope
function fit(xs, ys) {
  const n = xs.length, mx = mean(xs), my = mean(ys); let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return { r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, slope: sxx ? sxy / sxx : 0 };
}

// Learns, from your own check-ins and log: how fast your fingers recover, how much load bothers them,
// what a big session is for you, your usual week, and whether higher scores go with better sending.
// Personal values are blended with the defaults: weight n/(n+21), so they take over slowly as data grows.
// off: you said the recovery link is not you, so the defaults stay
export function learn({ checks, loads, climbs, scores, today, dayAdd, off = false }) {
  const L = { n: 0, half: DEFAULT_HALF, sens: 1, ref: DEFAULT_REF, facts: [], weight: 0 };
  const big = loads.filter(l => l.fl > 0 && l.day > dayAdd(today, -42)).map(l => l.fl);
  if (big.length >= 6) L.ref = Math.max(200, quant(big, .75));
  const past = checks.filter(c => c.day < today && c.fingers).sort((a, b) => a.day.localeCompare(b.day));
  L.n = past.length;
  if (past.length >= 14) {
    const usual = mean(past.map(c => +c.fingers));
    const ys = past.map(c => usual - c.fingers);                           // how much worse than usual your fingers felt
    let best = null;
    for (const h of [12, 18, 24, 36, 48]) {
      const xs = past.map(c => fatigueOn(dayAdd(c.day, -1), loads, h) * Math.pow(.5, 24 / h) / L.ref); // load before that morning
      const f = fit(xs, ys); if (!best || f.r > best.r) best = { h, ...f };
    }
    const w = past.length / (past.length + 21); L.weight = w;
    // a link has to beat luck, and with few check-ins luck looks strong: on made-up logs with no link at all, a flat 0.2 was
    // passed 31% of the time after 14 check-ins; this rule is passed about 3% of the time
    if (best && best.r > Math.max(.2, 2.1 / Math.sqrt(past.length))) {
      L.half = Math.round(DEFAULT_HALF * (1 - w) + best.h * w);
      // default: a full big session the evening before costs about 0.9 of a feel step (30 score points / 20 per step x 0.5 left, about 0.75)
      L.sens = Math.max(.5, Math.min(1.8, (1 - w) + w * (best.slope / .75)));
      L.facts.push([`Your fingers recover with a half-life of about ${L.half} h`, best.h < DEFAULT_HALF ? 'faster than the default' : best.h > DEFAULT_HALF ? 'slower than the default' : 'like the default', w, 'half']);
      if (Math.abs(L.sens - 1) > .15) L.facts.push([L.sens > 1 ? 'Load bothers your fingers more than average' : 'Your fingers tolerate load better than average', `finger penalty × ${L.sens.toFixed(1)}`, w, 'half']);
      if (off) { L.half = DEFAULT_HALF; L.sens = 1; }
    } else L.facts.push(['No clear link yet between your load and how your fingers feel', 'using the research defaults', w]);
  }
  // your usual climbing days
  const weeks = Math.max(1, Math.min(8, Math.ceil(daysBetween(climbs.map(c => c.day).sort()[0] || today, today) / 7)));
  if (climbs.length >= 6 && weeks >= 3) {
    const recent = climbs.filter(c => c.day > dayAdd(today, -56));
    const per = recent.length / Math.min(8, weeks);
    const wd = [0, 0, 0, 0, 0, 0, 0]; recent.forEach(c => wd[new Date(c.day + 'T12:00').getDay()]++);
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], usualDays = names.filter((_, i) => wd[i] / Math.min(8, weeks) >= .4);
    L.facts.push([`You climb about ${per.toFixed(1)}× a week${usualDays.length ? ', usually ' + usualDays.join(', ') : ''}`, 'last 8 weeks', Math.min(1, recent.length / 16)]);
    L.facts.push([`A big session for you is about ${Math.round(L.ref)} finger-load points`, 'top quarter of your sessions', Math.min(1, big.length / 12)]);
  }
  // do higher scores go with better sending? (needs 4+ sessions on each side)
  const best = maxGrade(climbs, today, dayAdd);
  if (best != null && scores.length) {
    const s = climbs.filter(c => c.hard != null).map(c => ({ c, sc: scores.find(x => x.day === c.day) })).filter(x => x.sc);
    const hi = s.filter(x => x.sc.climb >= 70), lo = s.filter(x => x.sc.climb < 70);
    if (hi.length >= 4 && lo.length >= 4) {
      const top = a => a.filter(x => x.c.hard >= best - 1).length / a.length;
      const a = top(hi), b = top(lo), m = (a * hi.length + b * lo.length) / s.length, se = Math.sqrt(m * (1 - m) * (1 / hi.length + 1 / lo.length));
      if (Math.abs(a - b) < 1.64 * se || !se) L.facts.push(['No clear link yet between your score and reaching your top grades', `${s.length} sessions`, Math.min(1, s.length / 20)]);
      else L.facts.push([`On days you score 70+, ${Math.round(top(hi) * 100)}% of sessions reach your top grades, vs ${Math.round(top(lo) * 100)}% on lower days`, `${s.length} sessions`, Math.min(1, s.length / 20)]);
    }
  }
  return L;
}
