// What the times of your tries say: one session drawn try by try, and how long into a session you usually stay good.
// Each problem in a session (climb record, probs) may carry t: the clock time of every try, in seconds since 1970.
// All thresholds are Send's own; this only ever compares you with yourself.

// every timed try of a session: { m: minutes since the first try, g: grade, s: sent, p: problem }, in order
export function timeline(probs = []) {
  const all = probs.flatMap(p => (p.t || []).map((t, i) => ({ t, g: p.g, s: !!p.s && i === p.t.length - 1, p })) ).sort((a, b) => a.t - b.t), t0 = all[0]?.t;
  return all.map(x => ({ ...x, m: (x.t - t0) / 60 }));
}

const BIN = 30, MIN_TRIES = 12, MIN_SESSIONS = 4, DROP = .7, SURE = 2.5;
// half hours of a session: how often a try is a send, against your usual rate per try at the same grade
export function stamina(climbs) {
  const ss = climbs.map(c => timeline(c.probs)).filter(x => x.length > 2), rate = {}, bins = [];
  for (const x of ss.flat()) { const r = rate[x.g] ||= [0, 0]; r[0] += +x.s; r[1]++; }
  for (const s of ss) { const seen = new Set(); for (const x of s) { const k = Math.min(7, Math.floor(x.m / BIN)), b = bins[k] ||= { n: 0, sent: 0, exp: 0, v: 0, days: 0 }, e = rate[x.g][0] / rate[x.g][1]; b.n++; b.sent += +x.s; b.exp += e; b.v += e * (1 - e); if (!seen.has(k)) { seen.add(k); b.days++; } } }
  const list = Array.from(bins, (b, i) => b ? { from: i * BIN, ...b, score: (b.sent + 3) / (b.exp + 3), ok: b.n >= MIN_TRIES && b.days >= MIN_SESSIONS } : { from: i * BIN, n: 0, ok: false });
  const good = list.filter(b => b.ok);
  // tries on one problem are not independent, hence the wide margin (checked on made-up logs: under 1 false call in 100)
  const sure = bs => bs.reduce((a, b) => a + b.exp - b.sent, 0) >= SURE * Math.sqrt(bs.reduce((a, b) => a + b.v, 0));
  // fading = from here on every half hour with enough tries is well below your usual; the first half hour never counts
  const fade = good.find((b, i) => i && good.slice(i).every(x => x.score < DROP) && sure(good.slice(i)))?.from ?? null;
  return { sessions: ss.length, bins: good, fade, enough: ss.length >= MIN_SESSIONS && good.length > 1 };
}
export function staminaLine(s) {
  if (!s.sessions) return 'Use Start a session on Climb. After a few sessions Send shows how long you stay good.';
  if (!s.enough) return `${s.sessions} timed session${s.sessions > 1 ? 's' : ''} so far. Send needs about ${MIN_SESSIONS + 2} before it says how long you stay good.`;
  if (s.fade) return `You send less from about ${dur(s.fade)} in. Put your hardest tries before that.`;
  return `No clear drop so far, up to ${dur(s.bins.at(-1).from + BIN)} in.`;
}
const dur = m => m < 60 ? `${m} minutes` : m === 60 ? 'an hour' : `${Math.floor(m / 60)} h${m % 60 ? ' ' + m % 60 : ''}`;
export function staminaHtml(s) {
  if (!s.enough) return ''; const top = Math.max(1.3, ...s.bins.map(b => b.score));
  return `<div class="stam">${s.bins.map(b => `<div class="${s.fade != null && b.from >= s.fade ? 'low' : ''}"><i style="height:${Math.round(b.score / top * 72)}px"></i><b>${Math.round(b.sent / b.n * 100)}%</b><span>${b.from}–${b.from + BIN}</span></div>`).join('')}</div><p class="hint">Tries that were sends, by minutes into the session. The bar height allows for how hard the problems were.</p>`;
}

// one session as a picture: time runs right, grade goes up, open rings are falls and filled holds are sends
export function sessionSvg(probs, GR, W = 350) {
  const x = timeline(probs); if (x.length < 2) return '';
  const gs = [...new Set(x.map(q => q.g))].sort((a, b) => a - b), lo = gs[0], hi = gs.at(-1), row = 34, H = (hi - lo) * row + 64, end = Math.max(10, x.at(-1).m), X = m => 38 + m / end * (W - 56), Y = g => 24 + (hi - g) * row;
  const by = new Map(); for (const q of x) { if (!by.has(q.p)) by.set(q.p, []); by.get(q.p).push(q); }
  let last = {}; const pos = q => { const k = q.g, px = X(q.m), near = last[k] != null && px - last[k] < 9; last[k] = near ? last[k] + 9 : px; return near ? last[k] : px; }, at = new Map(x.map(q => [q, pos(q)]));
  const step = end > 100 ? 60 : end > 40 ? 30 : 10, ticks = Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step);
  return `<svg class="chart sess-s" viewBox="0 0 ${W} ${H}" role="img" aria-label="${x.length} tries over ${Math.round(end)} minutes, ${x.filter(q => q.s).length} sent">
  ${Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(g => `<path class="gl" d="M34 ${Y(g)}H${W}"/><text class="g" x="0" y="${Y(g) + 5}">${GR[g]}</text>`).join('')}
  ${[...by.values()].filter(q => q.length > 1).map(q => `<path class="ln" d="M${at.get(q[0])} ${Y(q[0].g)}H${at.get(q.at(-1))}"/>`).join('')}
  ${x.map(q => q.s ? `<ellipse class="sent" cx="${at.get(q)}" cy="${Y(q.g)}" rx="7.5" ry="5.4" transform="rotate(-10 ${at.get(q)} ${Y(q.g)})"/>` : `<circle class="fell" cx="${at.get(q)}" cy="${Y(q.g)}" r="4"/>`).join('')}
  ${ticks.map(m => `<text x="${X(m)}" y="${H - 6}" text-anchor="${m ? 'middle' : 'start'}">${m ? m + ' min' : 'start'}</text>`).join('')}</svg>`;
}
