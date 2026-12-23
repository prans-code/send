// What a max-hang test means: how it compares with climbers at your grade and goal, whether it really changed,
// and the weight to use for max hangs. Sources are listed in HANG_RESEARCH; the bands marked "Send's own" are not from a study.

// Average two-hand max hang on a 20 mm edge, bodyweight + added weight, as % of bodyweight, by hardest boulder grade.
// Published by Lattice Training, https://latticetraining.com/my-fingers, read 23 December 2026. They give V3, V6 and V11;
// Send draws a straight line between those points and never goes beyond them.
const AVG = [[3, 112, 115], [6, 131, 136], [11, 163, 172]];   // [V grade, women, men]
export const AVG_FROM = AVG[0][0], AVG_TO = AVG.at(-1)[0];
const BAND = 8;                 // within 8 points of the averages counts as "about average" (Send's own)
const NOISE_KG = 7;             // changes up to about this size can be test error (Ehiogu et al. 2026: 4.8 to 6.7 kg)
const LOW = .85, HIGH = .95;    // max-hang load, share of the total weight held in the test (Gilmore et al. 2024)
const KEEP_DAYS = 182, RETEST_DAYS = 56;   // a test older than 6 months is not used; suggest a retest after 8 weeks

const total = x => x.bw + x.add;
export const hangPct = x => x.bw ? total(x) / x.bw * 100 : 0;
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const newest = a => [...a].sort((x, y) => y.day.localeCompare(x.day) || (y.upd || 0) - (x.upd || 0));
// a two-hand test held 5 to 12 s: close enough to the 7 to 10 s hangs behind the averages and the loads
const usable = x => x.hand === 'Two hands' && x.bw > 0 && x.time >= 5 && x.time <= 12;

// [women's, men's] average at a grade, or null where nothing is published
export function averageAt(grade) {
  if (grade == null || grade < AVG_FROM || grade > AVG_TO) return null;
  const i = Math.max(1, AVG.findIndex(a => a[0] >= grade)), [g0, w0, m0] = AVG[i - 1], [g1, w1, m1] = AVG[i], f = (grade - g0) / (g1 - g0);
  return [Math.round(w0 + (w1 - w0) * f), Math.round(m0 + (m1 - m0) * f)];
}

// The weight for today's max hangs, from your latest two-hand test and today's bodyweight. null without a usable test.
export function maxHangLoad(tests, bw, today) {
  const t = newest(tests.filter(x => usable(x) && x.day <= today && days(x.day, today) <= KEEP_DAYS))[0];
  if (!t) return null;
  const add = share => Math.floor((total(t) * share - (bw || t.bw)) * 2) / 2;   // rounded down to 0.5 kg
  return { from: add(LOW), to: add(HIGH), edge: t.edge, grip: t.grip, old: days(t.day, today) > RETEST_DAYS };
}
export const loadTxt = kg => kg > 0 ? `+${kg} kg` : kg < 0 ? `${-kg} kg taken off` : 'bodyweight';
export function loadLine(l) {
  return `${l.from < 0 ? 'Start with' : 'Start at'} ${loadTxt(l.from)}, ${l.to < 0 ? 'never less than' : 'no more than'} ${loadTxt(l.to)} (${LOW * 100}–${HIGH * 100}% of your test), ${l.edge} mm, ${l.grip.toLowerCase()}.`
    + (l.from < 0 ? ' Take weight off with a pulley, or a foot on a chair.' : '') + (l.old ? ' That test is over 8 weeks old: test again on a fresh day.' : '');
}

// Your latest test in plain words. best and goal are V-grade numbers or null.
export function readTest(tests, { best, goal, today }) {
  const out = [], t = newest(tests.filter(x => x.day <= today))[0];
  if (!t) return out;
  // did it change? only against the previous test done the same way, for the same time
  const prev = newest(tests.filter(x => x !== t && x.day < t.day && ['edge', 'grip', 'hand', 'time'].every(k => x[k] === t[k])))[0];
  if (prev) {
    const d = Math.round((total(t) - total(prev)) * 10) / 10, n = Math.abs(d);
    out.push(!n ? 'Same total weight as your last test done this way.'
      : n <= NOISE_KG ? `${n} kg ${d > 0 ? 'more' : 'less'} than your last test. That can be normal day-to-day variation, so wait for the next one before reading much into it.`
        : `${n} kg ${d > 0 ? 'more' : 'less'} than your last test: bigger than normal test error, so probably a real change.`);
  }
  if (!usable(t) || t.edge !== 20) { out.push('To compare with other climbers, test with two hands on a 20 mm edge, for 7 s.'); return out; }
  const p = Math.round(hangPct(t)), range = a => a[0] === a[1] ? `${a[0]}%` : `${a[0]}–${a[1]}%`, now = averageAt(best), next = goal != null && goal > (best ?? -1) ? averageAt(goal) : null;
  if (now) out.push(`Climbers whose best is V${best} average ${range(now)}. You hold ${p}%: `
    + (p < now[0] - BAND ? 'below average, so finger strength may be holding you back.' : p > now[1] + BAND ? 'above average, so movement, power or tactics may gain you more than stronger fingers.' : 'about average for your grade.'));
  if (next) {
    const kg = a => Math.ceil(t.bw * a / 100 - total(t)), [a, b] = [kg(next[0]), kg(next[1])];
    out.push(`At your goal, V${goal}, the average is ${range(next)}` + (b <= 0 ? ': you are already there.' : a <= 0 ? ': you are in that range.' : `, about ${a === b ? a : a + '–' + b} kg more on the hang than you hold now.`));
  }
  if (!now && !next) out.push(best == null && goal == null ? 'Log your sends or set a goal grade to compare with other climbers.' : `Averages are only published for V${AVG_FROM} to V${AVG_TO}.`);
  return out;
}

// points of bodyweight your newest comparable test is under the average for your best grade; null if there is nothing to compare or you are near it
export function hangGap(tests, best, today) {
  const t = newest(tests.filter(x => usable(x) && x.edge === 20 && x.day <= today && days(x.day, today) <= KEEP_DAYS))[0], now = averageAt(best); if (!t || !now) return null;
  const d = hangPct(t) - now[0]; return d < -BAND ? d : null;
}

export const HANG_RESEARCH = `<details class="more research"><summary>Where these numbers come from</summary>
<p><b>Averages.</b> Lattice Training's published averages for a two-hand max hang on a 20 mm edge at V3, V6 and V11, women to men. Send draws a straight line for the grades between. About half of climbers at any grade hang less, and in Lattice's own study finger strength explained only part of climbing ability, so read it as a hint, not a verdict. "About average" (within ${BAND} points) is Send's own band.
<small>latticetraining.com/my-fingers, read 23 December 2026 · Torr et al. 2022, J Strength Cond Res, doi:10.1519/JSC.0000000000003548.</small></p>
<p><b>Do not chase the % by losing weight.</b> It rises if you weigh less, but climbers with more signs of eating too little were more likely to report an injury (a survey, so it cannot show cause).
<small>Grønhaug et al. 2026, Front Sports Act Living, doi:10.3389/fspor.2026.1886526.</small></p>
<p><b>Real change or not.</b> In 30 recreational boulderers, finger-strength changes under about 5 to 7 kg could not be told apart from test error. Their test may differ from yours, so this is a rough guide.
<small>Ehiogu et al. 2026, Phys Ther Sport, doi:10.1016/j.ptsp.2026.102008.</small></p>
<p><b>Max and easy hangs.</b> In about 500 climbers using the Crimpd app, those who did max hangs (85–95% of a 7 s test) gained 3% strength for their weight, those who did 10 minutes of easy hangs at least 3 times a week gained 2.5%, and those who did both gained 6%. The easy-hang gain alone was not clearly more than from climbing only. Climbers chose their own plan and nobody measured how hard the easy hangs were (they were told about 40% effort), so this is not proof. The study's plan was 6 hangs with 2 min rest; Send uses 5 with 3 min.
<small>Gilmore et al. 2024, Sports Med Open, doi:10.1186/s40798-024-00793-7.</small></p>
<p><b>Newer climbers, take care.</b> Among men with under 6 years of climbing who already climbed 7a or harder, regular fingerboarding went with more finger pain and injury.
<small>Sjöman et al. 2023, Wilderness Environ Med, doi:10.1016/j.wem.2023.06.004.</small></p>
</details>`;
