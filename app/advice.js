// Advice that checks itself. Each morning Send keeps what it suggested; the log then shows what you did and how the next
// mornings felt. From that, tune() adjusts a few settings to you. Pure functions; app.js keeps the state and the screen.
//
// No study has tested these adjustments: every threshold is Send's own. Three rules hold for all of them:
//  - A pattern has to beat luck (SURE standard errors) before it changes anything. Checked on made-up logs with no pattern.
//  - Changes are small and limited (see LIMITS). The gap between hard finger days never goes below 2 days (about 48 h) and
//    the finger score needed for a hard day never goes below 75. Pain rules live in readiness.js and plan.js and are not tuned here.
//  - Food and body weight are never used here.
import { daysBetween } from './fingers.js';

export const LIMITS = { gap: [2, 3], ready: [75, 85], restK: [.75, 1.75], shift: [-1, 1], len: [45, 180], cap: [2, 5] };
export const DEFAULTS = { gap: 2, ready: 75, restK: 1, shift: 0, len: null, cap: null };
const SURE = 2.5;
const BODY = ['sleep', 'energy', 'sore', 'mood'];
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const vari = a => { const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
// difference of two averages in standard errors; the floor stops a run of identical answers from looking certain
const gapSE = (a, b) => (mean(a) - mean(b)) / Math.sqrt(Math.max(.2, vari(a)) / a.length + Math.max(.2, vari(b)) / b.length);

export const HARDTYPE = 'hard', EASY = ['volume', 'technique', 'gentle'];
// what to keep with a check-in: the kind of day the plan gave, and whether the fingers were ready. Null once you have climbed.
export const adviceOf = (plan, R) => { const d = plan?.days[0]; return !d || d.type === 'done' ? null : { t: d.type, ...(d.fixed ? { own: 1 } : {}), f: R?.finger.score ?? null }; };

// every past day with advice: { day, t: suggested, did: 'hard' | 'easy' | 'rest', ok: followed or not, fit, next: the morning after }
export function history({ checks, climbs, loads, today, dayAdd }) {
  const by = new Map(checks.map(c => [c.day, c])), top = new Set(loads.filter(l => l.top).map(l => l.day)), cl = new Map(climbs.map(c => [c.day, c]));
  const past = checks.filter(c => c.fingers && c.day < today), usual = past.length ? mean(past.map(c => +c.fingers)) : null;
  return checks.filter(c => c.adv && c.day < today).sort((a, b) => a.day.localeCompare(b.day)).map(c => {
    const t = c.adv.t, did = top.has(c.day) ? 'hard' : cl.has(c.day) ? 'easy' : 'rest', want = t === HARDTYPE ? 'hard' : EASY.includes(t) ? 'easy' : 'rest';
    const n = by.get(dayAdd(c.day, 1)), rank = { rest: 0, easy: 1, hard: 2 };
    return { day: c.day, t, did, ok: did === want, more: rank[did] > rank[want], own: !!c.adv.own, fit: cl.get(c.day)?.fit ?? null, next: n && usual != null ? { fingers: +n.fingers, fine: +n.fingers >= 3 && +n.fingers >= usual - 1 } : null };
  });
}

// how the advice is doing, in two short lines (null until there are enough days)
export function report(h) {
  const d = h.filter(x => !x.own); if (d.length < 7) return { n: d.length, lines: [] };
  const f = d.filter(x => x.ok), lines = [`You did what Send suggested on ${f.length} of ${d.length} days.`];
  const a = d.filter(x => x.ok && x.next), b = d.filter(x => x.more && x.next), pc = l => Math.round(l.filter(x => x.next.fine).length / l.length * 100);
  if (a.length >= 5) lines.push(`Your fingers were fine the next morning after ${pc(a)}% of those${b.length >= 5 ? `, and after ${pc(b)}% of the days you did more than it suggested` : ''}.`);
  return { n: d.length, lines };
}

// "too much" and "too easy" are your own words, so few are needed: at least 5 one way, half of all answers or more
const say = xs => { const m = xs.filter(x => x > 0).length, e = xs.filter(x => x < 0).length, s = Math.abs(m - e) >= 2.1 * Math.sqrt(m + e) && Math.max(m, e) >= 5 && Math.max(m, e) * 2 >= xs.length; return s ? (m > e ? 1 : -1) : 0; };

/* Works out your settings. off = things you said are not you (keys), which go back to the default.
   Returns { gap, ready, restK, shift, len, cap, facts: [{ key, text, change, from, w, off }] } */
export function tune({ checks, climbs, loads, best = null, fade = null, today, dayAdd, off = [] }) {
  const T = { ...DEFAULTS, facts: [] };
  const add = (key, text, change, from, w, set) => { const no = off.includes(key); T.facts.push({ key, text, change, from, w: Math.min(1, w), off: no }); if (!no) Object.assign(T, set); };
  const from = dayAdd(today, -180), cs = checks.filter(c => c.day >= from && c.day <= today && c.fingers), cl = climbs.filter(c => c.day >= from);

  /* 1. Fingers two mornings after a hard day, against your other mornings. Clearly worse: leave one more day between hard days. */
  {
    const hard = new Set(loads.filter(l => l.hard).map(l => l.day)), two = [], rest = [];
    for (const c of cs) { let d = 1; while (d < 8 && !hard.has(dayAdd(c.day, -d))) d++; if (d === 2) two.push(+c.fingers); else if (d > 2) rest.push(+c.fingers); }
    if (two.length >= 8 && rest.length >= 8) {
      const diff = mean(rest) - mean(two);
      if (diff >= .4 && gapSE(rest, two) >= SURE) add('gap', 'Your fingers need a third day after a hard one', 'Send now leaves two days between hard finger days, not one', `${two.length} mornings two days after a hard day`, two.length / 24, { gap: 3 });
    }
  }

  /* 2. What you said about sessions. Easy days change grade by one step; hard days that are too much need a higher finger score first. */
  {
    const type = new Map(checks.filter(c => c.adv).map(c => [c.day, c.adv.t])), f = cl.filter(c => c.fit != null).sort((a, b) => a.day.localeCompare(b.day));
    const easy = f.filter(c => EASY.includes(type.get(c.day)) && type.get(c.day) !== 'gentle').slice(-12).map(c => c.fit), hard = f.filter(c => type.get(c.day) === HARDTYPE).slice(-12).map(c => c.fit), e = say(easy), h = say(hard);
    if (e) add('shift', e > 0 ? 'Easy days have been too much for you' : 'Easy days have been too easy for you', `Easier days are now planned one grade ${e > 0 ? 'lower' : 'higher'}`, `your last ${easy.length} answers`, easy.length / 12, { shift: -e });
    if (h > 0) add('ready', 'Hard days have been too much for you', 'Send now waits for a finger score of 85 before a hard day, not 75', `your last ${hard.length} answers`, hard.length / 12, { ready: 85 });
  }

  /* 3. How long a session suits you: sessions you called too much, against the ones you called right. Otherwise the point where sends drop off. */
  {
    const m = v => cl.filter(c => c.fit === v && +c.min >= 20).map(c => +c.min), ok = m(0), much = m(1);
    if (ok.length >= 6 && much.length >= 5 && mean(much) - mean(ok) >= 15 && (mean(much) - mean(ok)) / Math.sqrt(Math.max(100, vari(ok)) / ok.length + Math.max(100, vari(much)) / much.length) >= SURE) {
      const len = clamp(Math.round(median(ok) / 5) * 5, LIMITS.len);
      add('len', `Sessions of about ${len} minutes suit you`, 'Send says when you reach that during a session', `${ok.length + much.length} sessions you rated`, (ok.length + much.length) / 24, { len });
    } else if (fade) { const len = clamp(fade + 15, LIMITS.len); add('len', `Your sends drop off from about ${fade} minutes in`, 'Send tells you when you get there', 'the times of your tries', .7, { len }); }
  }

  /* 4. Rest before a hard try: longer against shorter, split at your own middle rest, allowing for the grade. */
  if (best != null) {
    const tr = [], rate = {};
    for (const c of cl) {
      const all = (c.probs || []).flatMap(p => (p.t || []).map((t, i) => ({ t, g: p.g, s: +(!!p.s && i === p.t.length - 1) }))).sort((a, b) => a.t - b.t);
      all.forEach((x, i) => { const r = i ? x.t - all[i - 1].t : 0; if (x.g >= best - 1 && r >= 30 && r <= 900) tr.push({ ...x, r }); });
    }
    for (const x of tr) { const r = rate[x.g] ||= [0, 0]; r[0] += x.s; r[1]++; }
    if (tr.length >= 60) {
      const mid = median(tr.map(x => x.r)), L = tr.filter(x => x.r > mid), S = tr.filter(x => x.r <= mid), ex = x => rate[x.g][0] / rate[x.g][1], d = a => a.reduce((s, x) => s + x.s - ex(x), 0) / a.length, v = a => a.reduce((s, x) => s + ex(x) * (1 - ex(x)), 0) / a.length ** 2;
      if (L.length && S.length) {
        const dif = d(L) - d(S), z = dif / Math.sqrt(v(L) + v(S) || 1), better = median((dif > 0 ? L : S).map(x => x.r)), k = clamp(better / 210, LIMITS.restK), lim = `${tr.length} timed hard tries`;
        if (z >= SURE && k > 1.05) add('rest', 'You send hard problems more often after a longer rest', `Rest on hard problems is now ${Math.round((k - 1) * 100)}% longer`, lim, tr.length / 200, { restK: k });
        else if (z <= -SURE && k < .95) add('rest', 'You send hard problems just as well, or better, after a shorter rest', `Rest on hard problems is now ${Math.round((1 - k) * 100)}% shorter`, lim, tr.length / 200, { restK: k });
      }
    }
  }

  /* 5. Climbing days a week: your average morning in busier weeks against quieter ones. Clearly worse: an upper limit when Send picks the number. */
  {
    const wk = [], days = new Set(cl.map(c => c.day));
    for (let w = 0; w < 25; w++) {
      const in7 = d => daysBetween(d, today) >= w * 7 && daysBetween(d, today) < w * 7 + 7, m = cs.filter(c => in7(c.day)).map(c => mean([...BODY, 'fingers'].map(k => +c[k] || 3)));
      if (m.length >= 4) wk.push({ n: [...days].filter(in7).length, m: mean(m) });
    }
    let hit = null;
    for (let c = 3; c <= 6; c++) {
      const hi = wk.filter(x => x.n >= c).map(x => x.m), lo = wk.filter(x => x.n < c && x.n > 0).map(x => x.m); if (hi.length < 4 || lo.length < 4) continue;
      const z = (mean(lo) - mean(hi)) / Math.sqrt(Math.max(.02, vari(lo)) / lo.length + Math.max(.02, vari(hi)) / hi.length);
      if (mean(lo) - mean(hi) >= .25 && z >= 3 && (!hit || z > hit.z)) hit = { c, z, n: hi.length + lo.length };
    }
    if (hit) { const cap = clamp(hit.c - 1, LIMITS.cap); add('cap', `You feel worse in weeks with ${hit.c} or more climbing days`, `When Send picks the number, it plans ${cap} at most`, `${hit.n} weeks`, hit.n / 20, { cap }); }
  }
  return T;
}

// the climb to ask "how was it?" about: today's or yesterday's latest, finished, not answered or skipped
export function askFit(climbs, today, dayAdd, running) {
  return climbs.filter(c => c.day >= dayAdd(today, -1) && c.day <= today && c.fit === undefined && c.rpe && !(running && c.day === today) && (c.probs?.length || c.sends?.length)).sort((a, b) => b.day.localeCompare(a.day))[0] || null;
}

/* ---------- which parts of Send you use ---------- */
const PART = { climb: 'climb', hang: 'hang', hangs: 'hang', train: 'train', act: 'train', food: 'food', dish: 'food', move: 'move' };
// days in the last 8 weeks on which you logged something in each part
export function usedDays(items, today, dayAdd) {
  const from = dayAdd(today, -56), u = { climb: new Set(), hang: new Set(), train: new Set(), food: new Set(), move: new Set() };
  for (const x of items) if (!x.deleted && PART[x.kind] && x.day > from && x.day <= today) u[PART[x.kind]].add(x.day);
  // looking after a sore finger is using Fingers too, but it must not put the hangboard on Home, so it is counted apart
  const care = new Set(items.filter(x => !x.deleted && x.kind === 'niggle').flatMap(x => (x.log || []).map(l => l.d)).filter(d => d > from && d <= today));
  return { ...Object.fromEntries(Object.entries(u).map(([k, s]) => [k, s.size])), care: care.size };
}
// parts to fold under More: nothing logged for 8 weeks and opened on one day at most, once Send has watched for 4 weeks and 10 days of use.
// opened = { since: 'YYYY-MM-DD', days: n, v: { food: [days] } }, kept on this phone only. Climb never folds.
export function unusedParts(used, opened, today) {
  if (!opened?.since || daysBetween(opened.since, today) < 28 || opened.days < 10) return [];
  return ['hang', 'train', 'food', 'move'].filter(k => !used[k] && !(k === 'hang' && used.care) && (opened.v[k]?.length || 0) < 2);
}
// the second button on Home: what you use most after climbing. It moves only for a clear lead, so it does not jump about.
export function secondButton(used, now = 'food') {
  const c = ['food', 'hang', 'train', 'move'].sort((a, b) => used[b] - used[a])[0];
  return used[c] >= 6 && used[c] >= 1.5 * (used[now] || 0) ? c : now;
}
