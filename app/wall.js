// The wall on Home. Each hold is a grade near your level: tap one and that send is logged, and the climber goes there.
// The colour of the wall says what kind of day it is. Pure drawing: app.js passes the data in and does the saving.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// five grades: three you know well, your best, and the one after it
export const onWall = (best, n) => { const from = Math.max(0, Math.min(n - 5, (best ?? 1) - 3)); return [0, 1, 2, 3, 4].map(i => from + i); };
const AT = [[58, 226], [332, 206], [84, 118], [302, 92], [180, 42]], SHAPE = ['a', 'b', 'c', 'd', 'e'];

// a rounded, uneven blob, like a hold: the same seed gives the same shape
export function blob(seed, r) {
  const n = 9, p = Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, k = r * (1 + .13 * Math.sin(2 * a + seed * 1.7) + .08 * Math.sin(3 * a + seed * 2.9)); return [k * Math.cos(a) * 1.08, k * Math.sin(a) * .95]; }), f = v => v.toFixed(1);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < n; i++) { const [a, b, c, e] = [-1, 0, 1, 2].map(j => p[(i + j + n) % n]); d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`; }
  return d + 'Z';
}

/* the climber: shoulders, hips, two hands and two feet; elbows and knees are worked out from those */
const joint = ([ax, ay], [bx, by], l, side) => { const dx = bx - ax, dy = by - ay, d = Math.min(Math.hypot(dx, dy) || 1, 2 * l - .1), h = Math.sqrt(l * l - d * d / 4), u = Math.hypot(dx, dy) || 1; return [(ax + bx) / 2 - dy / u * h * side, (ay + by) / 2 + dx / u * h * side]; };
const reach = ([ax, ay], [bx, by], max) => { const d = Math.hypot(bx - ax, by - ay); return d <= max ? [bx, by] : [ax + (bx - ax) * max / d, ay + (by - ay) * max / d]; };
export function pose(state, i) {
  if (i == null) return state === 'wait'
    ? { s: [196, 184], p: [198, 232], a: [236, 140], b: [170, 226], c: [182, 287], d: [214, 287] }          // standing, looking up at the wall
    : { s: [190, 236], p: [180, 284], a: [228, 262], b: [152, 288], c: [238, 294], d: [250, 294] };          // sitting at the foot of it
  const [x, y] = AT[i], k = x < 195 ? 1 : -1, s = [x + (195 - x) * .42, Math.min(y + 48, 186)], p = [s[0] + k * 9, s[1] + 46];
  const next = AT[i + 1], b = state === 'fresh' && next ? reach(s, next, 60) : state === 'tired' ? [s[0] + k * 26, s[1] + 54] : [s[0] + k * 46, s[1] - 14];
  return { s, p, a: [x + (s[0] - x) * .42, y + (s[1] - y) * .42], b, c: [p[0] - 32, Math.min(296, p[1] + 58)], d: [p[0] + 30, Math.min(296, p[1] + 50)] };
}
export function body({ s, p, a, b, c, d }) {
  const L = (...pts) => 'M' + pts.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L'), arm = 33, leg = 37, up = q => q[0] < s[0] ? 1 : -1, sit = p[1] > 270;
  const ea = joint(s, a, arm, -up(a)), eb = joint(s, b, arm, up(b) * (b[1] > s[1] ? 1 : -1)), kc = joint(p, c, leg, sit ? -1 : 1), kd = joint(p, d, leg, -1), hx = s[0] + (a[0] - s[0]) * .1, foot = q => `<ellipse class="shoe" cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" rx="10" ry="6.5"/>`;
  return `<path class="limb" d="${L(s, ea, a)}${L(s, eb, b)}${L(p, kc, c)}${L(p, kd, d)}"/><path class="trunk" d="${L(s, p)}"/><circle class="head" cx="${hx.toFixed(1)}" cy="${(s[1] - 25).toFixed(1)}" r="15"/>${foot(c)}${foot(d)}<path class="bag" transform="translate(${p[0].toFixed(1)} ${(p[1] - 6).toFixed(1)})" d="M-8-6h16l-2 13q-6 4-12 0z"/>`;
}
const LIMBS = ['s', 'p', 'a', 'b', 'c', 'd'];
// swing from one pose to the next; with reduced motion it is simply there
export function swing(el, from, to, still) {
  cancelAnimationFrame(swing.f); if (still || !from) { el.innerHTML = body(to); return; }
  const t0 = performance.now(), step = now => { const t = Math.min(1, (now - t0) / 520), e = 1 - (1 - t) ** 3, dip = Math.sin(Math.PI * t) * 14; el.innerHTML = body(Object.fromEntries(LIMBS.map(k => [k, [0, 1].map(j => from[k][j] + (to[k][j] - from[k][j]) * e + (j && (k === 'p' || k === 'c' || k === 'd') ? dip : 0))]))); if (t < 1) swing.f = requestAnimationFrame(step); };
  swing.f = requestAnimationFrame(step);
}

// which hold the climber is on: your last send today, else one that fits the day; null = on the ground
export function perch(state, grades, best, sends) {
  const last = sends.at(-1); if (last != null) { const i = grades.indexOf(last); return i >= 0 ? i : last < grades[0] ? 0 : 4; }
  const top = best == null ? 0 : Math.max(0, grades.indexOf(best)); return { fresh: top, steady: Math.max(0, top - 1), tired: Math.max(0, top - 2) }[state] ?? null;
}
export function wallSvg({ state, grades, GR, best, bestDay, goal, sends }) {
  const holds = grades.map((g, i) => {
    const [x, y] = AT[i], n = sends.filter(v => v === g).length, isNew = (best == null || g > best) && !n, note = g === goal && g !== best ? 'your goal' : g === best ? 'best' + (bestDay ? ', ' + bestDay : '') : isNew && g === (best ?? -1) + 1 ? 'next' : '';
    return `<g class="gh h${SHAPE[i]}${isNew ? ' new' : ''}" role="button" tabindex="0" data-send="${g}" aria-label="Log a ${GR[g]} send${n ? `, ${n} so far today` : ''}${note ? ` (${esc(note)})` : ''}" transform="translate(${x} ${y})"><circle class="hit" r="38"/><path class="sh" transform="translate(3 5)" d="${blob(i + 1, 31)}"/><path class="bl" d="${blob(i + 1, 31)}"/><text y="8.5">${GR[g]}</text>${n ? `<g class="cnt" transform="translate(27 -25)"><circle r="13"/><text y="5">${n}</text></g>` : ''}${note ? i === 4 ? `<text class="w" x="-46" y="-4" style="text-anchor:end">${esc(note)}</text>` : `<text class="w" y="-41">${esc(note)}</text>` : ''}</g>`;
  }).join('');
  return `<svg viewBox="0 0 390 300" role="group" aria-label="Your wall. Tap a grade to log a send."><defs><pattern id="nuts" width="30" height="30" patternUnits="userSpaceOnUse"><circle cx="15" cy="15" r="1.7"/></pattern></defs>
 <path class="vol" d="M-300 306V236L66 156 128 306z"/><path class="vol two" d="M66 156 128 306H40z"/><path class="vol" d="M700 236 268 128 226 40 700-60z"/><path class="vol two" d="M268 128 700 236V-20z"/>
 <rect class="nuts" x="-300" y="0" width="990" height="300" fill="url(#nuts)"/><g class="me" aria-hidden="true"></g>${holds}</svg>`;
}
