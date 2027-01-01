// Body weight over a few weeks, next to the food log. A trend only, on purpose: no calorie target, no advice to eat less.
// The list of weigh-ins stays on this phone (localStorage). The latest figure is also the bodyweight setting, which syncs as it always has.
export const KEY = 'send.weigh';
const DAY = 864e5, num = d => Date.parse(d + 'T00:00:00Z') / DAY;
export const weighIns = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
export function logWeight(day, kg) {
  if (!(kg > 20 && kg < 300)) return;
  localStorage.setItem(KEY, JSON.stringify([...weighIns().filter(x => x[0] !== day), [day, kg]].sort((a, b) => a[0].localeCompare(b[0])).slice(-400)));
}
// Straight-line change over the last 5 weeks. Needs 4 weigh-ins at least 14 days apart end to end (this app's own rule).
export function trend(list, today) {
  const p = list.filter(([d]) => num(today) - num(d) < 35 && d <= today);
  if (p.length < 4) return null;
  const xs = p.map(([d]) => num(d)), span = xs.at(-1) - xs[0];
  if (span < 14) return null;
  const mx = xs.reduce((a, b) => a + b) / p.length, my = p.reduce((a, b) => a + b[1], 0) / p.length;
  const slope = p.reduce((a, [, kg], i) => a + (xs[i] - mx) * (kg - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  return { change: Math.round(slope * span * 10) / 10, days: span, n: p.length, from: p[0][0], to: p.at(-1)[0] };
}
export function words(t, logged) {
  if (!t) return 'Save your weight now and then. After 4 weigh-ins over two weeks or more, Send shows which way it is going.';
  const way = Math.abs(t.change) < .5 ? 'about the same' : `${t.change > 0 ? 'up' : 'down'} about ${Math.abs(t.change)} kg`;
  const also = logged > t.days / 2 ? 'If that does not fit what the log says you ate, the log is probably missing meals or the portions are off.' : 'Log food on more days to compare the two.';
  return `Your weight is ${way} over ${t.days} days (${t.n} weigh-ins). You logged food on ${logged} of those ${t.days + 1} days. ${also}`;
}
