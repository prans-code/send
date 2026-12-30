// A picture of your climbing to keep or share: every session is a column on the wall, every grade you sent is a hold,
// and the line is your best so far. Drawn on the phone; nothing is uploaded and your name is not on it.
import { body } from './beta.js';
export const PW = 1080, PH = 1350;
const INK = { light: ['#ffd034', '#15161c', '#2742e6', '#0a7547', '#4a4636', '#d9ac1c'], dark: ['#101116', '#f2f3f8', '#9aa9ff', '#4fd69a', '#a8acbf', '#2f3241'] };

export function wrapData(climbs, projs, from, to, len) {
  const cs = climbs.filter(c => c.day >= from && c.day <= to).sort((a, b) => a.day.localeCompare(b.day)), sends = cs.flatMap(c => c.sends || []), grades = Array(len).fill(0); for (const g of sends) grades[g]++;
  return { from, to, cs, days: new Set(cs.map(c => c.day)).size, sends: sends.length, top: sends.length ? Math.max(...sends) : null, grades, projs: projs.filter(p => p.sent && p.sent >= from && p.sent <= to).length };
}

export function drawWrap(g, d, { GR, title, dark = false, fmtD }) {
  const [bg, ink, ac, sage, mut, line] = INK[dark ? 'dark' : 'light'], serif = '"Bagel Fat One", system-ui, sans-serif', sans = 'Gabarito, system-ui, sans-serif';
  const T = (t, x, y, f, c = ink, a = 'left') => { g.font = f; g.fillStyle = c; g.textAlign = a; g.fillText(t, x, y); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = bg; g.fillRect(0, 0, PW, PH); g.lineCap = g.lineJoin = 'round';
  T(title, 84, 158, `400 78px ${serif}`); T(d.cs.length ? `${fmtD(d.cs[0].day)} to ${fmtD(d.cs.at(-1).day)}` : '', 86, 212, `400 32px ${sans}`, mut);
  if (d.top == null) { T('No sends logged in this time.', 84, 600, `400 46px ${serif}`, mut); return; }
  // the wall
  const L = 175, R = 960, B = 1010, lo = Math.max(0, d.grades.findIndex(x => x)), hi = d.top, top = 420, span = Math.max(1, hi - lo), Y = v => hi === lo ? 700 : B - 90 - (v - lo) / span * (B - 90 - top);
  const t0 = +new Date(d.cs[0].day + 'T12:00'), t1 = Math.max(t0 + 864e5, +new Date(d.cs.at(-1).day + 'T12:00')), X = day => L + (+new Date(day + 'T12:00') - t0) / (t1 - t0) * (R - L);
  g.strokeStyle = line; g.lineWidth = 2.5;
  for (let v = lo; v <= hi; v++) { g.beginPath(); g.moveTo(L - 20, Y(v)); g.lineTo(R, Y(v)); g.setLineDash([2, 14]); g.stroke(); g.setLineDash([]); T(GR[v], 84, Y(v) + 11, `400 32px ${serif}`, v === hi ? ac : mut); }
  // holds: one per session and grade, bigger when you sent more of them
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, blob = (x, y, r, rot) => { g.save(); g.translate(x, y); g.rotate(rot); g.beginPath(); g.ellipse(0, 0, r, r * .66, 0, 0, Math.PI * 2); g.restore(); };
  let best = -1; const rope = [];
  for (const c of d.cs) {
    const n = {}; for (const v of c.sends || []) n[v] = (n[v] || 0) + 1;
    for (const [v, k] of Object.entries(n)) { const x = X(c.day), y = Y(+v) + (rnd() - .5) * 26, r = 8 + Math.sqrt(k) * 6, first = +v > best && +v === Math.max(...c.sends); blob(x, y, r, (rnd() - .5) * .9); g.globalAlpha = first ? 1 : .22 + .5 * ((+v - lo + 1) / (span + 1)); g.fillStyle = first ? ac : sage; g.fill(); g.globalAlpha = 1; if (first) rope.push([x, y]); }
    if (c.sends?.length) best = Math.max(best, ...c.sends);
  }
  // the line of your best so far, from the ground
  g.strokeStyle = ac; g.lineWidth = 4; g.setLineDash([3, 13]); g.beginPath(); g.moveTo(rope[0][0], B); for (const [i, [x, y]] of rope.entries()) { if (i) { const [px, py] = rope[i - 1], m = (px + x) / 2; g.bezierCurveTo(m, py, m, y, x, y); } else g.lineTo(x, y); } g.stroke(); g.setLineDash([]);
  // the line climber, a hand on your latest high point
  { const [x, y] = rope.at(-1), left = x > 600 ? 1 : -1, H = 330, h = { x, y }, b = body(left > 0 ? { RH: h, LH: { x: x - 78, y: y + 92 }, LF: { x: x - 92, y: y + 312 }, RF: { x: x + 40, y: y + 282 } } : { LH: h, RH: { x: x + 78, y: y + 92 }, RF: { x: x + 92, y: y + 312 }, LF: { x: x - 40, y: y + 282 } }, H);
    const path = () => { g.beginPath(); g.moveTo(b.s.x, b.s.y); g.lineTo(b.p.x, b.p.y); for (const l of ['LH', 'RH', 'LF', 'RF']) { const a = l[1] === 'H' ? b.s : b.p, m = b.j[l], z = b.end[l]; g.moveTo(a.x, a.y); g.quadraticCurveTo(2 * m.x - (a.x + z.x) / 2, 2 * m.y - (a.y + z.y) / 2, z.x, z.y); } };
    g.strokeStyle = bg; g.lineWidth = 20; path(); g.stroke(); g.beginPath(); g.arc(b.head.x, b.head.y, b.head.r + 6, 0, 7); g.fillStyle = bg; g.fill(); g.strokeStyle = ink; g.lineWidth = 7; path(); g.stroke(); g.beginPath(); g.arc(b.head.x, b.head.y, b.head.r, 0, 7); g.stroke(); }
  // ground and numbers
  g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(84, B); g.bezierCurveTo(360, B - 7, 700, B + 7, 996, B - 2); g.stroke();
  const nums = [[d.days, d.days === 1 ? 'climbing day' : 'climbing days'], [d.sends, d.sends === 1 ? 'send' : 'sends'], [GR[d.top], 'best'], ...(d.projs ? [[d.projs, d.projs === 1 ? 'project done' : 'projects done']] : [])], w = 912 / nums.length;
  nums.forEach(([n, l], i) => { T(String(n), 84 + i * w, 1150, `400 84px ${serif}`, i === 2 ? ac : ink); T(l, 86 + i * w, 1196, `400 29px ${sans}`, mut); });
  T('Send', 84, 1290, `400 34px ${serif}`, mut);
}
