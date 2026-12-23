// The hand map: tap where a finger hurts, say how much each day, and see whether it is getting better.
// It is a diary with cautious advice, not a diagnosis. The time limits are Send's own; sources in HAND_RESEARCH, checked on PubMed 24 December 2026.
// Record: { kind: 'niggle', day (first noticed), hand: 'L' | 'R', f: finger, s: spot, log: [{ d, v }], end: day or null }

export const FINGERS = [['thumb', 'thumb'], ['index', 'index finger'], ['middle', 'middle finger'], ['ring', 'ring finger'], ['little', 'little finger'], ['palm', 'palm']];
export const LEVELS = [[0, 'Gone'], [1, 'Slight'], [2, 'Sore'], [3, 'Sharp']];
const SPOT = { tip: 'end joint', mid: 'middle joint', base: 'base', palm: '' };
export const spotName = (n, hand = true) => { const f = FINGERS.find(x => x[0] === n.f)?.[1] || n.f; return `${hand ? (n.hand === 'L' ? 'Left ' : 'Right ') : ''}${f}${SPOT[n.s] ? ', ' + SPOT[n.s] : ''}`; };

// left palm, as you see it when you look at your own hand; the right hand is the same drawing mirrored
const F = { index: [[57, 112], [47, 32]], middle: [[80, 106], [78, 14]], ring: [[103, 109], [109, 27]], little: [[124, 119], [139, 58]], thumb: [[60, 160], [15, 106]] };
const at = (f, t) => { const [a, b] = F[f]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
const SPOTS = [...['index', 'middle', 'ring', 'little'].flatMap(f => [[f, 'tip', .84], [f, 'mid', .49], [f, 'base', .1]]), ['thumb', 'tip', .78], ['thumb', 'base', .28]].map(([f, s, t]) => [f, s, ...at(f, t)]).concat([['palm', 'palm', 92, 158]]);
const flip = (hand, x) => hand === 'R' ? 160 - x : x;

export function handSvg(hand, open, sel) {
  const P = 'M57 112L80 106L103 109L124 119L112 190L64 190L60 158Z', shape = (cls) => `<g class="${cls}"><path d="${P}"/>${Object.values(F).map(([a, b]) => `<path d="M${a}L${b}"/>`).join('')}</g>`;
  const crease = ['index', 'middle', 'ring', 'little'].map(f => [.3, .64].map(t => { const [x, y] = at(f, t); return `<path d="M${x - 6} ${y}q6 3 12 0"/>`; }).join('')).join('');
  return `<svg class="hand" viewBox="0 0 160 206" role="group" aria-label="${hand === 'L' ? 'Left' : 'Right'} palm">
  <g${hand === 'R' ? ' transform="matrix(-1 0 0 1 160 0)"' : ''}>${shape('o')}${shape('i')}<g class="cr">${crease}<path d="M58 134c18-10 42-8 62-2M66 184c0-22 10-36 34-42"/></g></g>
  ${SPOTS.map(([f, s, x, y]) => { const n = open.find(o => o.hand === hand && o.f === f && o.s === s), v = n ? n.log.at(-1).v : null, on = sel && sel.hand === hand && sel.f === f && sel.s === s, X = flip(hand, x);
    return `<g class="sp${n ? ' v' + v : ''}${on ? ' on' : ''}" data-f="${f}" data-s="${s}" role="button" tabindex="0" aria-pressed="${!!on}" aria-label="${spotName({ f, s }, false)}${n ? ', ' + LEVELS[v][1].toLowerCase() : ''}"><circle class="t" cx="${X}" cy="${y}" r="11.5"/><circle class="d" cx="${X}" cy="${y}" r="${n ? 5 + v * 1.4 : 2.2}"/></g>`; }).join('')}</svg>`;
}

const days = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
export const openSpots = ns => ns.filter(n => !n.end && n.log?.length);
// the worst spot you noted in the last 3 days, for the week plan: 0 if none
export function worstNow(ns, today) { return Math.max(0, ...openSpots(ns).filter(n => days(n.log.at(-1).d, today) <= 3).map(n => n.log.at(-1).v)); }

// [headline, what to do, urgent?] for one spot
export function handAdvice(n, today) {
  const v = n.log.at(-1).v, age = days(n.day, today), first = n.log[0].v, week = n.log.filter(x => days(x.d, today) <= 7), rising = n.log.length > 1 && v > Math.min(...week.map(x => x.v)), easing = v < first;
  if (v === 3) return ['Stop, and have it looked at', 'Sharp pain is not one to climb through. Leave this hand off small holds and the hangboard, and see a hand doctor or physio this week.', true];
  if (age >= 14 && !easing) return ['Two weeks and no better', 'Time for a hand doctor or physio. Many climbers wait too long with this. Until then, no crimping and no hangboard.', true];
  if (rising) return ['It is getting worse', 'Take a step back: no crimping and no hangboard until it settles. If it keeps rising, have it looked at.', false];
  if (v === 2) return ['Rest it from hard pulling', 'No crimping, pockets or hangboard for now. Big open-handed holds are fine only if they don’t hurt while you climb or the day after.', false];
  if (easing) return ['It is easing', 'Keep to an open hand and easy grades, and add a little at a time. The day after climbing tells you if it was too much.', false];
  return ['Keep an eye on it', 'Open hand, no hard crimping. Note it again tomorrow: how it feels the day after matters more than during.', false];
}

export function trailSvg(n, today) {
  const span = Math.max(13, days(n.day, today)), W = 330, X = d => 8 + (1 - days(d, today) / span) * (W - 16), Y = v => 46 - v * 13, p = n.log.map(x => [X(x.d), Y(x.v), x.v]);
  return `<svg class="chart trail" height="62" viewBox="0 0 ${W} 62" role="img" aria-label="${n.log.map(x => `${x.d}: ${LEVELS[x.v][1].toLowerCase()}`).join(', ')}"><path class="gl" d="M0 46H${W}"/><path class="ln" d="M${p.map(q => q[0] + ' ' + q[1]).join('L')}"/>${p.map(q => `<circle class="v${q[2]}" cx="${q[0]}" cy="${q[1]}" r="4.5"/>`).join('')}<text x="0" y="60">${span} days ago</text><text x="${W}" y="60" text-anchor="end">today</text></svg>`;
}

export const HAND_RESEARCH = `<details class="more research"><summary>Where this comes from</summary>
<p><b>Don’t wait too long.</b> In a survey of 145 injured climbers, about two in three put off getting care, and pulley injuries (the bands that hold the finger tendons to the bone) were linked to delay and self-treatment.
<small>Santana et al. 2026, Wilderness Environ Med, doi:10.1177/10806032261447193.</small></p>
<p><b>Judge it the day after.</b> One published case of an inflamed finger joint rated pain 24 hours after climbing, rested about two weeks and then built up slowly. It is one climber, so a hint, not proof.
<small>Case report, 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1185653.</small></p>
<p><b>Crimping.</b> A review found crimping, climbing intensity and earlier injury linked to finger injuries.
<small>Quarmby et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1269870.</small></p>
<p>The day limits and the wording are Send’s own. This is a diary, not a diagnosis.</p></details>`;
