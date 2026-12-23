// Beta map: the moves of a project marked on a photo of it, and a line-drawn climber who climbs them.
// A move is { x, y, l } in photo units (the photo is 1000 wide): l = 'LH' | 'RH' | 'LF' | 'RF'. Moves are in the order you climb them.
// The climber is a drawing aid, not physics: arms and legs are kept within a normal reach and nothing else is modelled.

export const LIMBS = [['LH', 'Left hand'], ['RH', 'Right hand'], ['LF', 'Left foot'], ['RF', 'Right foot']];
export const limbName = l => LIMBS.find(x => x[0] === l)?.[1] || '';
const hand = l => l === 'LH' || l === 'RH';
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// where each limb is after move k (0 = the first mark): the last place it was put, or null
export function limbsAt(moves, k) {
  const at = { LH: null, RH: null, LF: null, RF: null };
  for (let i = 0; i <= k && i < moves.length; i++) at[moves[i].l] = moves[i];
  return at;
}
// the first move you can start from: both hands placed (one hand is enough if you only marked one)
export function startAt(moves) {
  const a = moves.findIndex(m => m.l === 'LH'), b = moves.findIndex(m => m.l === 'RH');
  if (a < 0 && b < 0) return -1;
  let k = a < 0 ? b : b < 0 ? a : Math.max(a, b);
  while (moves[k + 1] && !hand(moves[k + 1].l) && moves.slice(0, k + 1).every(m => m.l !== moves[k + 1].l)) k++;   // starting feet marked after the hands
  return k;
}
// the limb a new mark probably is: hands alternate, and the two starting feet come after two starting hands
export function nextLimb(moves) {
  const has = l => moves.some(m => m.l === l), last = [...moves].reverse().find(m => hand(m.l));
  if (!has('LH')) return 'LH'; if (!has('RH')) return 'RH';
  if (!has('LF') && moves.length === 2) return 'LF'; if (!has('RF') && moves.length === 3 && has('LF')) return 'RF';
  return last.l === 'LH' ? 'RH' : 'LH';
}

const ARM = .37, TRUNK = .3, LEG = .49;     // rough body proportions, share of height
// a climber tall enough for the longest stretch in the sequence, in photo units
export function heightFor(moves) {
  let far = 0;
  for (let k = Math.max(0, startAt(moves)); k < moves.length; k++) { const p = Object.entries(limbsAt(moves, k)).filter(x => x[1]); for (const [a, m] of p) for (const [b, q] of p) if (hand(a) && !hand(b)) far = Math.max(far, dist(m, q)); else if (hand(a) && hand(b)) far = Math.max(far, dist(m, q) * 1.35); }
  return Math.max(260, Math.min(1100, (far || 330) / 1.02));
}

// joints for the drawing: s = shoulders, p = hips, plus an elbow or knee for each limb
export function body(at, H) {
  const hands = ['LH', 'RH'].map(l => at[l]).filter(Boolean), feet = ['LF', 'RF'].map(l => at[l]).filter(Boolean); if (!hands.length) return null;
  const mid = a => ({ x: a.reduce((s, q) => s + q.x, 0) / a.length, y: a.reduce((s, q) => s + q.y, 0) / a.length }), mh = mid(hands), mf = feet.length ? mid(feet) : { x: mh.x, y: mh.y + H };
  const s = { x: mh.x * .7 + mf.x * .3, y: mh.y + ARM * H * .55 }, p = { x: mh.x * .35 + mf.x * .65, y: s.y + TRUNK * H };
  // the pose that breaks the fewest rules: reach, body length, hanging below the top hand, hips above the feet, body upright
  const top = Math.min(...hands.map(h => h.y)), sq = v => v * v, range = (d, lo, hi) => d > hi ? 40 * sq((d - hi) / H) : d < lo ? 6 * sq((lo - d) / H) : 0;
  const cost = () => hands.reduce((c, h) => c + range(dist(s, h), ARM * H * .28, ARM * H * .97), 0) + feet.reduce((c, f) => c + range(dist(p, f), LEG * H * .4, LEG * H * .97), 0)
    + 12 * sq((dist(s, p) - TRUNK * H) / H) + 3 * sq(Math.max(0, top + .1 * H - s.y) / H) + (feet.length ? 5 * sq(Math.max(0, p.y - mf.y + .12 * H) / H) : 0)
    + 8 * sq((s.x - p.x) / H) + 20 * sq(Math.max(0, TRUNK * H * .6 - (p.y - s.y)) / H) + .25 * sq((p.x - mf.x) / H) + .25 * sq((s.x - mh.x) / H) + .1 * sq((s.y - mh.y - .25 * H) / H);
  let c = cost();
  for (let step = .08 * H; step > .002 * H; step *= .6) for (let n = 0; n < 12; n++) {
    let better = false;
    for (const q of [s, p]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]) { q.x += dx * step; q.y += dy * step; const c2 = cost(); if (c2 < c - 1e-9) { c = c2; better = true; } else { q.x -= dx * step; q.y -= dy * step; } }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { s.x += dx * step; s.y += dy * step; p.x += dx * step; p.y += dy * step; const c2 = cost(); if (c2 < c - 1e-9) { c = c2; better = true; } else { s.x -= dx * step; s.y -= dy * step; p.x -= dx * step; p.y -= dy * step; } }
    if (!better) break;
  }
  // two equal bones from a to b, bent to the given side
  const bend = (a, b, len, side) => { const d = Math.min(dist(a, b), len * .999) || 1, h = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2)), ux = (b.x - a.x) / (dist(a, b) || 1), uy = (b.y - a.y) / (dist(a, b) || 1); return { x: (a.x + b.x) / 2 - uy * h * side, y: (a.y + b.y) / 2 + ux * h * side }; };
  // elbows drop down and out, knees go out
  const out = (a, b, len, left) => { const u = bend(a, b, len, 1), v = bend(a, b, len, -1); return (left ? u.x < v.x : u.x > v.x) ? u : v; };
  const j = {};
  for (const l of ['LH', 'RH']) if (at[l]) j[l] = out(s, at[l], ARM * H, l === 'LH'); else j[l] = null;
  const loose = { LF: { x: p.x - .07 * H, y: p.y + LEG * H * .93 }, RF: { x: p.x + .07 * H, y: p.y + LEG * H * .93 } }, free = { LH: { x: s.x - .1 * H, y: s.y + ARM * H * .9 }, RH: { x: s.x + .1 * H, y: s.y + ARM * H * .9 } };
  const end = { LH: at.LH || free.LH, RH: at.RH || free.RH, LF: at.LF || loose.LF, RF: at.RF || loose.RF };
  for (const l of ['LH', 'RH']) j[l] ||= out(s, end[l], ARM * H, l === 'LH');
  for (const l of ['LF', 'RF']) j[l] = out(p, end[l], LEG * H, l === 'LF');
  const long = dist(s, p) || 1, up = { x: (s.x - p.x) / long, y: (s.y - p.y) / long }, head = { x: s.x + up.x * .1 * H, y: s.y + up.y * .1 * H, r: .062 * H };
  return { s, p, j, end, head };
}
const n0 = v => Math.round(v * 10) / 10;
export function figure(at, H) {
  const b = body(at, H); if (!b) return '';
  const q = (a, m, z) => { const c = { x: 2 * m.x - (a.x + z.x) / 2, y: 2 * m.y - (a.y + z.y) / 2 }; return `M${n0(a.x)} ${n0(a.y)}Q${n0(c.x)} ${n0(c.y)} ${n0(z.x)} ${n0(z.y)}`; };
  const d = `M${n0(b.s.x)} ${n0(b.s.y)}L${n0(b.p.x)} ${n0(b.p.y)}` + ['LH', 'RH'].map(l => q(b.s, b.j[l], b.end[l])).join('') + ['LF', 'RF'].map(l => q(b.p, b.j[l], b.end[l])).join('');
  return `<path class="fb" d="${d}"/><circle class="fh" cx="${n0(b.head.x)}" cy="${n0(b.head.y)}" r="${n0(b.head.r)}"/><path class="fl" d="${d}"/>`;
}
// limbs part-way from move k-1 to move k (f from 0 to 1): only one limb travels
export function between(moves, k, f) {
  const a = limbsAt(moves, k - 1), b = limbsAt(moves, k), l = moves[k]?.l, e = f < .5 ? 2 * f * f : 1 - 2 * (1 - f) ** 2; if (!l) return b;
  const from = a[l]; return { ...b, [l]: from ? { x: from.x + (b[l].x - from.x) * e, y: from.y + (b[l].y - from.y) * e } : b[l] };
}

// marks on the photo. reached = highest move you have held; sel = the chosen mark; now = the move being shown
export function marksSvg(moves, { h, sel = -1, crux = -1, reached = -1, now = null }) {
  const rope = moves.filter(m => hand(m.l)), path = rope.map((m, i) => (i ? 'L' : 'M') + n0(m.x) + ' ' + n0(m.y)).join('');
  return `<path class="br" d="${path}"/>` + moves.map((m, i) => `<g class="bm ${hand(m.l) ? 'h' : 'f'}${i === sel ? ' sel' : ''}${i <= reached ? ' got' : ''}${now != null && i > now ? ' later' : ''}" data-m="${i}" role="button" tabindex="0" aria-label="Move ${i + 1}, ${limbName(m.l).toLowerCase()}${i === crux ? ', hardest move' : ''}">${i === crux ? `<circle class="cx" cx="${n0(m.x)}" cy="${n0(m.y)}" r="58"/>` : ''}<circle class="tap" cx="${n0(m.x)}" cy="${n0(m.y)}" r="62"/><circle class="dot" cx="${n0(m.x)}" cy="${n0(m.y)}" r="${hand(m.l) ? 40 : 31}"/><text x="${n0(m.x)}" y="${n0(m.y + (hand(m.l) ? 14 : 12))}" text-anchor="middle">${i + 1}</text></g>`).join('')
    + (reached >= 0 && moves[reached] && now == null ? `<path class="flag" d="M${n0(moves[reached].x + 44)} ${n0(moves[reached].y)}v-86l54 20-54 22"/>` : '');
}

// how far you got, day by day: the best move reached on each day you noted it
export function highs(p) { const m = {}; for (const h of p.highs || []) m[h.d] = Math.max(m[h.d] ?? 0, h.m); return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => ({ d, m: v })); }
export function highsSvg(p, total, fmtD) {
  const hs = highs(p).slice(-8); if (!hs.length || !total) return '';
  const W = 350, H = 118, X = i => hs.length === 1 ? W / 2 : 26 + i * (W - 60) / (hs.length - 1), Y = m => 88 - m / total * 58, pts = hs.map((h, i) => [X(i), Y(Math.min(h.m, total))]);
  return `<svg class="chart hi" viewBox="0 0 ${W} ${H}" role="img" aria-label="${hs.map(h => `${fmtD(h.d)}: move ${h.m} of ${total}`).join('. ')}"><path d="M0 ${Y(total)}H${W}" stroke="var(--ac)" stroke-dasharray="2 5" fill="none"/><text x="${W}" y="${Y(total) - 6}" text-anchor="end">top</text><path d="M0 88H${W}" stroke="var(--line)"/><path class="ln" d="M${pts.map(q => q.join(' ')).join('L')}"/>
  ${pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="6"/><text x="${x}" y="${y - 12}" text-anchor="middle" class="v">${hs[i].m}</text><text x="${x}" y="108" text-anchor="middle">${fmtD(hs[i].d)}</text>`).join('')}</svg>`;
}
