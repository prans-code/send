// Progress: how your climbing has moved, from your own log only. Pure functions; app.js puts the HTML on the page.
import { bests } from './home.js';

// sends per grade since a day ('' = all time): [count by grade index]
export function pyramid(climbs, from, len) {
  const n = Array(len).fill(0); for (const c of climbs) if (c.day >= from) for (const g of c.sends || []) if (g >= 0 && g < len) n[g]++;
  return n;
}
export function pyramidHtml(n, { GR, goal }) {
  const top = n.reduce((a, x, i) => x ? i : a, -1); if (top < 0) return '<p class="hint">No sends logged in this time.</p>';
  const lo = n.findIndex(x => x), hi = goal != null && goal > top && goal <= top + 3 ? goal : top, mx = Math.max(...n); let h = '';
  for (let g = hi; g >= lo; g--) h += `<div class="pyr${g === goal ? ' goal' : ''}"><b>${GR[g]}</b><div><i style="width:${n[g] ? Math.max(3, n[g] / mx * 100) : 0}%"></i></div><span>${n[g] || (g > top ? 'your goal' : '0')}</span></div>`;
  return h;
}

// climbing days in each of the last k weeks, ending today: [{ from, n }], oldest first
export function weekCounts(climbDays, today, dayAdd, k = 12) {
  return Array.from({ length: k }, (_, i) => { const to = dayAdd(today, -7 * (k - 1 - i)), from = dayAdd(to, -6); return { from, to, n: [...climbDays].filter(d => d >= from && d <= to).length }; });
}
export function weeksSvg(w, target, fmtD, W = 350) {
  const H = 116, base = 90, mx = Math.max(target, 4, ...w.map(x => x.n)), cw = W / w.length, Y = v => base - v / mx * 72;
  return `<svg class="chart" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Climbing days a week: ${w.map(x => x.n).join(', ')}"><path d="M0 ${Y(target)}H${W}" stroke="var(--sage)" stroke-dasharray="2 5"/><path d="M0 ${base + .5}H${W}" stroke="var(--line)"/>
  ${w.map((x, i) => { const cx = i * cw + cw / 2; return (x.n ? `<path d="M${cx} ${base - 4}V${Math.min(base - 4.5, Y(x.n) + 4)}" stroke="${i === w.length - 1 ? 'var(--ac)' : 'var(--sage)'}" stroke-width="9" stroke-linecap="round"/><text x="${cx}" y="${Y(x.n) - 5}" text-anchor="middle">${x.n}</text>` : `<circle cx="${cx}" cy="${base}" r="1.6" fill="var(--mut)"/>`); }).join('')}
  <text x="0" y="${H - 6}">${fmtD(w[0].from)}</text><text x="${W}" y="${H - 6}" text-anchor="end">this week</text></svg>`;
}

// the sentence at the top, and up to three short facts under it
export function story(climbs, { GR, goal, today, dayAdd, fmtD }) {
  const b = bests(climbs), top = b.at(-1); if (!top) return ['Log a few sends and your progress shows here.', []];
  const since = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { month: 'long', ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) });
  const prev = b.at(-2), sum = (a, z) => climbs.filter(c => c.day > dayAdd(today, -z) && c.day <= dayAdd(today, -a)).reduce((s, c) => { for (const g of c.sends || []) { s.n++; if (g >= top.g - 1) s.hard++; } return s; }, { n: 0, hard: 0 });
  const now = sum(0, 28), was = sum(28, 56), facts = [];
  if (now.n || was.n) facts.push(`${now.n} sends in the last 4 weeks${was.n ? `, ${now.n === was.n ? 'the same as' : now.n > was.n ? 'up from' : 'down from'}${now.n === was.n ? '' : ' ' + was.n + ' in'} the 4 before` : ''}.`);
  if (now.hard || was.hard) facts.push(`${now.hard} of them at ${GR[Math.max(0, top.g - 1)]} or harder${was.n ? `, against ${was.hard} before` : ''}.`);
  if (goal != null && goal > top.g) facts.push(`${goal - top.g === 1 ? 'One grade' : goal - top.g + ' grades'} to your goal, ${GR[goal]}.`); else if (goal != null) facts.push(`You have reached your goal, ${GR[goal]}. Set a new one in Settings.`);
  return [prev && since(prev.day) === since(top.day) ? `${GR[prev.g]}, then ${GR[top.g]}, both in ${since(top.day)}.` : prev ? `${GR[prev.g]} in ${since(prev.day)}, ${GR[top.g]} in ${since(top.day)}.` : `Your best so far is ${GR[top.g]}, on ${fmtD(top.day)}.`, facts];
}
