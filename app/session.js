// At the wall: a session guide you can use between tries. Warm-up steps, how long to rest, one line of advice at a time,
// and what your tries say about the walls and holds that suit you. Pure functions; app.js keeps the state and the screen.
// Sources checked on PubMed, 24 December 2026 (see SESSION_RESEARCH). Rest times, thresholds and the order of the
// warm-up are Send's own: no study has tested them for bouldering.

export const WALLS = [['slab', 'Slab'], ['vert', 'Vertical'], ['over', 'Overhang'], ['roof', 'Roof']];
export const HOLDS = [['crimp', 'Crimps'], ['sloper', 'Slopers'], ['pinch', 'Pinches'], ['pocket', 'Pockets'], ['jug', 'Jugs']];
const NAME = { slab: 'slabs', vert: 'vertical walls', over: 'overhangs', roof: 'roofs', crimp: 'crimps', sloper: 'slopers', pinch: 'pinches', pocket: 'pockets', jug: 'jugs' };
export const styleName = k => NAME[k] || k;

const range = (GR, a, b) => { a = Math.max(0, a); b = Math.max(0, b); return a === b ? GR[a] : `${GR[a]}–${GR[b]}`; };

// one warm-up for each kind of day: [title, what to do, seconds or 0 for "tap when done"]
export function warmup(type, best, GR, noHang = false) {
  const b = best ?? 2, hard = type === 'hard';
  const steps = [
    ['Get warm', 'Walk fast, skip or do star jumps until you breathe harder.', 180],
    ['Shoulders and hands', 'Arm circles both ways. 8 shoulder shrugs hanging from a big hold. Then open and close your hands 20 times.', 120],
    ['Easy problems, big holds', `3 or 4 problems at ${range(GR, b - 4, b - 3)}. Move slowly and climb back down if you can.`, 0],
    ['Build up', `3 or 4 problems at ${range(GR, b - 2, hard ? b - 1 : b - 2)}, with smaller holds as you go. Rest about a minute between them.`, 0]];
  if (hard && !noHang) steps.push(['Wake your fingers up', '4 or 5 short hangs on a comfortable edge, 5 s each, feet on the floor. Take a little more weight each time. Nothing should hurt.', 0]);
  return steps;
}

// seconds to rest after a try, from how hard the problem is for you. Your hardest grades get the longest rest.
// k: your own factor for hard problems, from advice.js
export function restFor(g, best, k = 1) {
  if (best == null) return 120;
  return g >= best - 1 ? Math.round((g >= best ? 240 : 180) * k / 15) * 15 : 90;
}

const tries = p => p.n || 0;
// one line of advice for right now: { text, act } or null. cur = the problem you are on; probs = this session's earlier ones
export function advice({ cur, probs, best, finger, resting, len = null, mins = 0 }) {
  const n = tries(cur), all = [...probs, cur], usual = best == null ? null : best - 2;
  // falling on grades you nearly always send: the last three finished or tried problems at those grades went unsent
  const late = all.filter(p => tries(p) && usual != null && p.g <= usual).slice(-3);
  if (all.reduce((a, p) => a + tries(p), 0) >= 12 && late.length >= 2 && late.slice(-2).every(p => !p.s && tries(p) >= 2)) return { text: 'You are falling on grades you usually send. A good moment to stop: tired tries teach you little and load your fingers.', act: 'end' };
  if (n >= 6 && !cur.s) return { text: `${n} tries on this one. ${cur.p ? 'Leave it for a fresh day and climb something else.' : 'Keep it as a project and come back to it fresh.'}`, act: cur.p ? 'next' : 'proj' };
  if (finger != null && finger < 50 && cur.h === 'crimp') return { text: 'Your fingers are still tired today. Slopers or jugs would be kinder than crimps.' };
  if (n >= 3 && !cur.s) return { text: 'Change one thing this time: a foot, which way your hip faces, or the order of your hands.' };
  // measured from when you pressed Start, so allow for the warm-up; said between problems only
  if (!n && len && mins >= len) return { text: 'This is about as long as a session suits you. Easy problems or finish here, and keep the hard one for a fresh day.', act: 'end' };
  if (resting) return { text: n === 1 ? 'Let your arms hang while you rest. Where exactly did you come off?' : 'Let your arms hang while you rest.' };
  if (!n) return { text: 'Read it from the ground first: hands, feet, then the hardest move.' };
  return null;
}

// totals for one session
export function tally(probs) {
  const done = probs.filter(p => tries(p));
  return { probs: done.length, tries: done.reduce((a, p) => a + tries(p), 0), sent: done.filter(p => p.s).length, flash: done.filter(p => p.s && p.n === 1 && !p.p).length };
}

/* ---------- what suits you ---------- */
// For each wall or hold type: how often you send, compared with your own usual rate at the same grades, so that
// "overhangs are your weakness" can't just mean "you try harder problems on overhangs". Small samples are pulled
// towards zero, and nothing is said below MIN problems.
// SURE: how many standard errors from your usual before Send calls it. At 2.3, made-up logs with no real difference were
// called wrongly about 1 time in 20, and a real weakness was found in most logs of 8 sessions or more.
const MIN = 6, PULL = 5, CLEAR = .1, SURE = 2.3;
export function suits(climbs, from = '') {
  const ps = climbs.filter(c => c.day >= from).flatMap(c => c.probs || []).filter(p => tries(p) && p.g != null);
  const rate = {}; for (const p of ps) { const r = rate[p.g] ||= [0, 0]; r[0] += p.s ? 1 : 0; r[1]++; }
  const of = key => {
    const m = {};
    for (const p of ps) { const k = p[key]; if (!k) continue; const x = m[k] ||= { k, n: 0, sent: 0, flash: 0, top: -1, d: 0, v: 0 }; x.n++; if (p.s) { x.sent++; x.top = Math.max(x.top, p.g); if (p.n === 1) x.flash++; } const e = rate[p.g][0] / rate[p.g][1]; x.d += (p.s ? 1 : 0) - e; x.v += e * (1 - e); }
    for (const x of Object.values(m)) { x.score = x.d / (x.n + PULL); const clear = Math.abs(x.d) >= SURE * Math.sqrt(x.v || 1); x.word = x.n < MIN ? 'few' : clear && x.score > CLEAR ? 'strong' : clear && x.score < -CLEAR ? 'weak' : 'even'; }
    return m;
  };
  const wall = of('w'), hold = of('h'), rank = [...Object.values(wall), ...Object.values(hold)].filter(x => x.n >= MIN).sort((a, b) => a.score - b.score);
  return { n: ps.length, flash: ps.filter(p => p.s && p.n === 1 && !p.p).length, sent: ps.filter(p => p.s).length, wall, hold, weak: rank.find(x => x.word === 'weak')?.k || null, strong: rank.findLast(x => x.word === 'strong')?.k || null, enough: rank.length > 1 };
}
export function suitsLine(s) {
  if (!s.n) return 'Use Start climbing on Climb and mark the wall each time. After about 12 problems Send shows what suits you.';
  if (!s.enough) return `${s.n} problem${s.n > 1 ? 's' : ''} so far. Send needs ${MIN} on at least two kinds of wall before it compares them.`;
  if (s.strong && s.weak) return `${cap(NAME[s.strong])} suit you. ${cap(NAME[s.weak])} are where you have most to gain.`;
  if (s.weak) return `${cap(NAME[s.weak])} are where you have most to gain.`;
  if (s.strong) return `${cap(NAME[s.strong])} suit you best.`;
  return 'No clear difference between walls or holds yet.';
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// the cave: one wall drawn from slab to roof, each part coloured by how well it goes for you
export function caveSvg(s, GR) {
  // slab leans away from you, overhang leans over you, the roof is above
  const P = { slab: ['M20 118C30 92 44 58 58 30', 44], vert: ['M124 118C122 88 125 60 123 30', 124], over: ['M226 118C222 92 206 58 192 30', 208], roof: ['M280 118C280 92 278 62 284 44C300 36 326 38 340 36', 308] };
  return `<svg class="cave" viewBox="0 0 350 178" role="img" aria-label="${WALLS.map(([k, l]) => `${l}: ${s.wall[k] ? `${s.wall[k].sent} of ${s.wall[k].n} sent` : 'nothing yet'}`).join('. ')}">
  <path class="g" d="M0 119c90-3 210 3 350-1"/>${WALLS.map(([k, l]) => { const x = s.wall[k], [d, cx] = P[k], w = x?.word || 'none';
    return `<path class="w ${w}" d="${d}"/><text class="l" x="${cx}" y="140" text-anchor="middle">${l}</text><text x="${cx}" y="156" text-anchor="middle">${x ? `${x.sent} / ${x.n} sent` : '–'}</text><text x="${cx}" y="171" text-anchor="middle">${x && x.top >= 0 ? 'best ' + GR[x.top] : ''}</text>`; }).join('')}</svg>`;
}
export const holdsHtml = s => HOLDS.filter(([k]) => s.hold[k]).map(([k, l]) => { const x = s.hold[k]; return `<div class="pyr hd ${x.word}"><b>${l}</b><div><i style="width:${Math.max(3, x.sent / x.n * 100)}%"></i></div><span>${x.sent} / ${x.n}</span></div>`; }).join('');

export const SESSION_RESEARCH = `<details class="more research"><summary>Why Send guides it this way</summary>
<p><b>Warm up.</b> In four climbers, the finger tendons moved 30% further away from the bone at the A2 pulley after a warm-up, a sign that the tissue had loosened. Ten minutes of climbing-specific warm-up made shoulders and elbows stronger and more mobile in 22 climbers, but not fingers. A review found no clear link between warming up and overuse injury, so this is for climbing well, not a promise.
<small>Schweizer 2001, J Biomech, doi:10.1016/S0021-9290(00)00184-6 · Han et al. 2025, J Sports Sci Med, doi:10.52082/jssm.2025.84 · Quarmby et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1269870.</small></p>
<p><b>Rest.</b> In weight training, trained people gained most strength with more than 2 minutes between sets. Send gives 4 minutes at your best grade or harder, 3 just below it and 90 seconds on easier problems. Those exact times are Send's own.
<small>Grgic et al. 2018, Sports Med, doi:10.1007/s40279-017-0788-x.</small></p>
<p><b>Arms down, and walk.</b> Oxygen came back to the forearm about 2.4 times more slowly with the arm raised than with it down by the side, lying down. Between exhausting hangs, walking kept more strength than easy climbing or easy hanging.
<small>Štěpánová et al. 2026, BMC Sports Sci Med Rehabil, doi:10.1186/s13102-026-02089-7 · Krupková et al. 2024, Front Sports Act Living, doi:10.3389/fspor.2024.1480205.</small></p>
<p><b>Six tries.</b> In 2019 World Cup finals, only one climber topped a problem after the sixth try. They had four minutes per problem and you don't, so take it as a nudge to rest or move on, not a rule.
<small>McKellar et al. 2023, J Hum Kinet, doi:10.5114/jhk/159652.</small></p>
<p><b>Read it first.</b> Better climbers looked at problems for longer before starting, and climbers given more time chose better and sent more.
<small>Medernach et al. 2024, Psychol Sport Exerc, doi:10.1016/j.psychsport.2024.102654 · Medernach et al. 2025, J Sports Sci, doi:10.1080/02640414.2025.2459998.</small></p>
<p><b>What suits you.</b> Each wall and hold type is compared with your own usual rate at the same grade. Nothing is said before ${MIN} problems, and small numbers are pulled towards average. A difference has to be clearly bigger than luck: on made-up logs with no real difference, Send named a weakness about 1 time in 20.</p>
<p><b>How long you stay good.</b> The same idea by half hours: tries that were sends, against your usual at that grade.</p>
</details>`;
