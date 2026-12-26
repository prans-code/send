// The weekly summary people can choose to share, and the group results made from it. Off unless switched on.
// Only the numbers in weekSummary() are ever sent; the database (schema.sql, `shares`) has a column for each and nothing else.
// Pure functions; app.js keeps the state and the screens, sync.js does the sending.
import { daysBetween } from './fingers.js';

export const SHARE_V = 1;   // raise it when the summary holds something new: sharing then stops until the person says yes again

// Monday of the latest week that is over and whose last night has had its next morning (so from Tuesday on)
export function lastWeek(today, dayAdd) {
  const dow = (new Date(today + 'T12:00').getDay() + 6) % 7;   // Monday 0
  return dayAdd(today, -dow - (dow === 0 ? 14 : 7));
}
const inWeek = (day, week) => { const d = daysBetween(week, day); return d >= 0 && d < 7; };

// hist: from history() in advice.js; half: the finger half-life Send worked out for this person, or null
export function weekSummary({ climbs, hist, half, week, dayAdd }) {
  const end = dayAdd(week, 6), sent = climbs.filter(c => c.day > dayAdd(end, -90) && c.day <= end).flatMap(c => c.sends || []).map(Number).filter(Number.isFinite);
  const h = hist.filter(x => !x.own && inWeek(x.day, week)), did = h.filter(x => x.ok), more = h.filter(x => x.more && x.next), next = did.filter(x => x.next), fine = a => a.filter(x => x.next.fine).length;
  return {
    band: sent.length ? Math.min(8, Math.floor(Math.max(...sent) / 2)) : null,
    days: new Set(climbs.filter(c => inWeek(c.day, week)).map(c => c.day)).size,
    advised: h.length, followed: did.length, next_n: next.length, next_ok: fine(next), more_n: more.length, more_ok: fine(more),
    half: half ? Math.max(12, Math.min(48, Math.round(half / 6) * 6)) : null
  };
}

export const bandName = b => b == null ? 'none yet' : `V${b * 2} to V${b * 2 + 1}`;
const days = n => n === 1 ? '1 day' : n + ' days';
// the same numbers in words: what the person sees before saying yes is exactly what is sent
export const summaryLines = s => [
  ['Hardest send, last 90 days', bandName(s.band)],
  ['Climbing', days(s.days)],
  ['Followed Send’s suggestion', `${s.followed} of ${days(s.advised)}`],
  ['Fingers fine the morning after', s.next_n ? `${s.next_ok} of ${s.next_n}` : 'not known'],
  ['Did more than suggested, fingers fine after', s.more_n ? `${s.more_ok} of ${s.more_n}` : 'no such day'],
  ['Time for tired fingers to half recover', s.half ? `about ${s.half} hours` : 'not worked out yet']
];
const list = s => `<dl class="sum">${summaryLines(s).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

export const askShareHtml = s => `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sh-h"><h2 id="sh-h">Help make Send better?</h2>
  <p>Once a week, Send would share these numbers, and nothing else. This is your last full week:</p>${list(s)}
  <ul>
   <li><b>Never shared:</b> your name, email, food, weight, notes, sore-finger details, photos or video.</li>
   <li><b>Who sees it:</b> only the person who runs Send. Other climbers never do.</li>
   <li><b>Not fully anonymous:</b> it is stored under a random number, but in a small group someone might guess it is you. The person who runs Send can look up which account a number belongs to.</li>
   <li><b>Your way out:</b> switch it off at any time, and everything you shared is deleted.</li>
  </ul>
  <button type="button" class="save" id="sh-yes">Yes, share this each week</button>
  <button type="button" class="link ctrl" id="sh-no">No thanks</button></div>`;
export const sharingHtml = s => `<p>Sharing is on. Your last full week:</p>${list(s)}<button type="button" class="ghost" data-sh="off">Stop, and delete what I shared</button>`;

// r = group_results() from the database; it holds no numbers at all until enough people share
export function groupHtml(r) {
  if (!r) return '<p class="hint">Only the person who runs Send can open this.</p>';
  if (r.n < r.need) return `<div class="say"><p>${r.n} of ${r.need} people are sharing.</p></div><p class="hint">Results appear from ${r.need} people, so nobody can be picked out easily.</p>`;
  const pc = v => v == null ? 'Too few people yet' : Math.round(v * 100) + '%', row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<div class="say"><p>${r.n} people shared in the last 12 weeks.</p></div>
  <dl class="sum">${row('Climbing days a week', r.days == null ? 'Too few people yet' : (+r.days).toFixed(1))}${row('Days Send’s suggestion was followed', pc(r.followed))}${row('Fingers fine after following it', pc(r.ok_followed))}${row('Fingers fine after doing more', pc(r.ok_more))}${row('Time for tired fingers to half recover', r.half == null ? 'Too few people yet' : `about ${Math.round(r.half)} hours`)}</dl>
  ${r.bands?.length ? `<h2>By grade</h2><dl class="sum">${r.bands.map(b => row(bandName(b.band), `${b.n} people, ${(+b.days).toFixed(1)} days a week`)).join('')}</dl>` : ''}
  <p class="hint">Everyone counts the same, however many weeks they shared. These are people who chose to share, so they may not be like everyone else. A difference here does not show that the advice caused it: people may do more on days they already feel good.</p>`;
}
