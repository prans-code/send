// "Work on next": the one thing most worth your time now, and what stands between you and the next grade.
// An injury always comes first. The rest is ordered by how far each thing is from its own mark. Those marks, and comparing
// unlike things this way, are Send's own judgement: no study ranks them. Things that depend on tries passed their own test for luck first.
import { styleName } from './session.js';
import { averageAt, hangPct, BAND } from './hangs.js';
import { daysBetween } from './fingers.js';

const TRIES = 8, BASE = 4;        // tries on the next grade in 4 weeks, and sends at your best grade in 90 days, that count as enough (Send's own)
export const RETEST = 28;         // days between monthly retests
const clamp1 = v => Math.max(0, Math.min(1, v)), low = s => s[0].toLowerCase() + s.slice(1), times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times';

// what your log says about the next grade: tries on it, and sends at your best. null = the log can't tell
export function nextFacts({ climbs, projs, best, today, dayAdd }) {
  const m = dayAdd(today, -28), q = dayAdd(today, -90), cs = climbs.filter(c => c.day > m && c.day <= today);
  const loose = cs.flatMap(c => c.probs || []).filter(p => !p.p && p.g > best).reduce((a, p) => a + (p.n || 0), 0);
  const proj = projs.filter(p => p.grade > best).flatMap(p => p.tries || []).filter(t => t.d > m && t.d <= today).reduce((a, t) => a + t.n, 0);
  const seen = cs.filter(c => c.probs?.length).length >= 3 || (proj > 0 && cs.length >= 3);   // falls are only known from guided sessions and projects
  const sends = climbs.filter(c => c.day > q && c.day <= today).flatMap(c => c.sends || []);
  return { tries: seen ? loose + proj : null, base: sends.length >= 10 ? sends.filter(g => g === best).length : null };
}

// each: { k, t: title, why, how, go: screen, link, gap 0-1, label } ; label is the short name in the list for the next grade
export function focusList({ sore = null, suits = null, fade = null, hang = null, move = null, facts = null, noMax = null, first = false, GR, best }) {
  const out = [], easy = best == null ? 'easy problems' : `${GR[Math.max(0, best - 2)]} and ${GR[Math.max(0, best - 1)]}`, next = best == null || best + 1 >= GR.length ? null : best + 1;
  if (suits?.weak) { const x = suits.wall[suits.weak] || suits.hold[suits.weak]; out.push({ k: 'style', t: `Climb more on ${styleName(suits.weak)}`, why: `You sent ${x.sent} of ${x.n} there, fewer than you usually do at those grades.`, how: `Give half of your easy days to them, at ${easy}, until they feel ordinary.`, go: 'wall!', link: 'Start climbing', gap: clamp1(-x.d / x.n / .35) }); }
  if (move?.stopsKnown >= 3 && move.straightStops / move.stopsKnown < .5) out.push({ k: 'move', t: 'Rest on straight arms', why: `In your last filmed climb your arms were straight in ${move.straightStops} of ${move.stopsKnown} pauses.`, how: 'Before each reach, drop onto a straight arm and move your hips first.', go: 'move', link: 'See the drills', gap: clamp1((.5 - move.straightStops / move.stopsKnown) / .5) * .8 });
  if (fade) out.push({ k: 'fade', t: 'Try hard things earlier', why: `You send less from about ${fade} minutes into a session.`, how: 'Warm up, then go straight to your hardest problem. Leave the easy ones for the end.', go: 'wall!', link: 'Start climbing', gap: .45 });
  if (next != null && facts?.tries != null && facts.tries < TRIES && !first) out.push({ k: 'tries', t: `Try more ${GR[next]}`, why: facts.tries ? `You tried ${GR[next]} or harder ${times(facts.tries)} in the last 4 weeks.` : `You have not tried ${GR[next]} in the last 4 weeks.`, how: 'Pick one that suits you and give it three or four rested tries on your next hard day.', go: 'wall!', link: 'Start climbing', gap: clamp1((TRIES - facts.tries) / TRIES) * .8 });
  if (next != null && facts?.base != null && facts.base < BASE) out.push({ k: 'base', t: `Make ${GR[best]} ordinary`, why: facts.base ? `You sent ${GR[best]} ${times(facts.base)} in the last three months.` : `You have not sent ${GR[best]} in the last three months.`, how: `Send a few more, on different walls and holds, and ${GR[next]} will feel closer.`, go: 'wall!', link: 'Start climbing', gap: clamp1((BASE - facts.base) / BASE) * .7 });
  const avg = next == null ? null : averageAt(next) || averageAt(best), at = next != null && averageAt(next) ? next : best;
  if (hang && avg && !noMax) { const d = hangPct(hang) - avg[0]; if (d < -BAND) out.push({ k: 'hang', t: 'Build finger strength', why: `Your hang is ${Math.round(-d)} points of bodyweight below the lower published average for ${GR[at]}.`, how: 'Max hangs on hard days, twice a week at most, only when your fingers feel fine.', go: 'hang', link: 'Open Fingers', gap: clamp1(-d / 25) }); }
  out.sort((a, b) => b.gap - a.gap);
  if (sore) out.unshift({ k: 'sore', t: `Let your ${sore.name} heal`, why: sore.why, how: 'Everything else can wait for it.', go: 'hand', link: 'Open the hand', gap: 1 });
  return out;
}

// how you stand against the next grade, one word each: [name, word, state]. state: ok, work or none (Send can't tell yet)
export function nextRows({ list, suits, fade, hang, move, facts, noMax, first, best, GR }) {
  if (best == null || best + 1 >= GR.length) return [];
  const has = k => list.some(x => x.k === k), g = GR[best + 1], rows = [];
  if (!first) rows.push([`Tries on ${g}`, facts.tries == null ? 'use Start climbing to count them' : `${facts.tries} in 4 weeks`, facts.tries == null ? 'none' : has('tries') ? 'work' : 'ok']);
  rows.push([`${GR[best]} sent`, facts.base == null ? 'log a few more sends' : `${facts.base ? times(facts.base) : 'not'} in 3 months`, facts.base == null ? 'none' : has('base') ? 'work' : 'ok']);
  rows.push(['Walls and holds', suits?.weak ? styleName(suits.weak) + ' hold you back' : suits?.enough ? 'no clear weak spot' : 'mark the wall in each session', suits?.weak ? 'work' : suits?.enough ? 'ok' : 'none']);
  rows.push(['Movement', move?.stopsKnown >= 3 ? has('move') ? 'bent arms when you pause' : 'straight arms when you pause' : 'film a climb in Move', move?.stopsKnown >= 3 ? has('move') ? 'work' : 'ok' : 'none']);
  if (fade) rows.push(['Staying power', `drops from ${fade} min`, 'work']);
  if (!noMax && (averageAt(best + 1) || averageAt(best))) rows.push(['Finger strength', hang ? has('hang') ? 'below average' : 'about average or better' : 'not tested in the last 6 months', hang ? has('hang') ? 'work' : 'ok' : 'none']);
  return rows;
}

export function focusHtml(list, { rows = [], next = null, retest = '' } = {}) {
  const [a, ...more] = list, sore = a?.k === 'sore', aim = next && a && !sore ? `<small class="mut">What holds you back most from ${next}</small>` : '';
  return `<h2>Work on next</h2>` + (a ? `<div class="focus">${aim}<b>${a.t}</b><p>${a.why} ${a.how}</p><button type="button" class="link" data-focus="${a.go}">${a.link}</button></div>${more.length ? `<p class="hint">${sore && next ? `Then, what holds you back most from ${next}` : 'After that'}: ${more.map(m => low(m.t)).join(', then ')}.</p>` : ''}`
    : '<p class="prs">Nothing stands out yet. Log with <b>Start climbing</b> and mark the wall each time. After about eight sessions Send can say what suits you, how long you stay good, and the one thing to work on.</p>')
    + (next && rows.length ? `<details class="more inl"><summary><span>You and ${next}</span><small>${rows.filter(r => r[2] === 'ok').length} of ${rows.length} on track</small></summary><ul class="nx">${rows.map(([n, w, s]) => `<li class="${s}"><b>${n}</b><span>${w}</span></li>`).join('')}</ul><p class="hint">The biggest gap comes first. What counts as enough is Send’s own judgement, except finger strength, which uses Lattice Training’s published averages.</p></details>` : '') + retest;
}

/* ---------- monthly retest ---------- */
// { kind: 'retest', day, best, on: what Send put first that day, pull, push, hollow }. Compared only with your own last one:
// no average for these by bouldering grade was found.
export const TESTS = [['pull', 'Pull-ups in a row'], ['push', 'Push-ups in a row'], ['hollow', 'Hollow hold (s)']];
export const canPull = me => !me.where?.length || me.where.includes('gym') || ['bar', 'board'].some(k => me.gear?.includes(k));
export function retestState(tests, today) {
  const s = [...tests].sort((a, b) => b.day.localeCompare(a.day) || b.upd - a.upd), last = s[0] || null, n = last ? daysBetween(last.day, today) : null;
  return { last, prev: last ? s.find(x => daysBetween(x.day, last.day) >= 14) || null : null, due: !last || n >= RETEST, inDays: last ? Math.max(0, RETEST - n) : 0 };
}
export function retestLines({ last, prev }, GR) {
  if (!last) return [];
  const one = ([k, l]) => { if (last[k] == null) return null; const name = l.replace(' in a row', '').replace(' (s)', ''), u = k === 'hollow' ? ' s' : '', d = prev?.[k] == null ? null : last[k] - prev[k]; return `${name} ${last[k]}${u}` + (d == null ? '' : d ? `, ${d > 0 ? 'up' : 'down'} from ${prev[k]}${u}` : ', the same'); };
  const out = [TESTS.map(one).filter(Boolean).join('. ')].filter(Boolean).map(x => x + '.');
  if (prev && last.best != null && prev.best != null && last.best !== prev.best) out.push(`Best grade ${GR[prev.best]}, now ${GR[last.best]}.`);
  if (prev?.on && last.on) out.push(prev.on === last.on ? `First on the list both times: ${low(last.on)}.` : `Last time the first thing was: ${low(prev.on)}. Now it is: ${low(last.on)}.`);
  return out;
}
