// "Work on next": the one thing most worth your time now, picked from everything Send has worked out about you.
// The order is Send's own judgement: an injury first, then what you can change on the wall, then strength.
// Every candidate has already passed its own test for being more than luck, so an empty list is a normal answer.
import { styleName } from './session.js';

// each: { t: title, why, how, go: screen, link }
export function focusList({ sore = null, suits = null, fade = null, gap = null, move = null, GR, best }) {
  const out = [], easy = best == null ? 'easy problems' : `${GR[Math.max(0, best - 2)]} and ${GR[Math.max(0, best - 1)]}`;
  if (sore) out.push({ t: `Let your ${sore.name} heal`, why: sore.why, how: 'Everything else can wait for it.', go: 'hand', link: 'Open the hand' });
  if (suits?.weak) { const x = suits.wall[suits.weak] || suits.hold[suits.weak]; out.push({ t: `Climb more on ${styleName(suits.weak)}`, why: `You sent ${x.sent} of ${x.n} there, fewer than you usually do at those grades.`, how: `Give half of your easy days to them, at ${easy}, until they feel ordinary.`, go: 'wall!', link: 'Start a session' }); }
  if (move?.stopsKnown >= 3 && move.straightStops / move.stopsKnown < .5) out.push({ t: 'Rest on straight arms', why: `In your last filmed climb your arms were straight in ${move.straightStops} of ${move.stopsKnown} pauses.`, how: 'Before each reach, drop onto a straight arm and move your hips first.', go: 'move', link: 'See the drills' });
  if (fade) out.push({ t: 'Try hard things earlier', why: `You send less from about ${fade} minutes into a session.`, how: 'Warm up, then go straight to your hardest problem. Leave the easy ones for the end.', go: 'wall!', link: 'Start a session' });
  if (gap != null && gap < 0) out.push({ t: 'Build finger strength', why: `Your hang is ${Math.round(-gap)} points of bodyweight below the lower published average for ${GR[best]}.`, how: 'Max hangs on hard days, twice a week at most, only when your fingers feel fine.', go: 'hang', link: 'Open Fingers' });
  return out;
}
export function focusHtml(list) {
  if (!list.length) return '<h2>Work on next</h2><p class="prs">Nothing stands out yet. Log with <b>Start a session</b> and mark the wall each time. After about eight sessions Send can say what suits you, how long you stay good, and the one thing to work on.</p>';
  const [a, ...more] = list;
  return `<h2>Work on next</h2><div class="focus"><b>${a.t}</b><p>${a.why} ${a.how}</p><button type="button" class="link" data-focus="${a.go}">${a.link}</button></div>${more.length ? `<p class="hint">After that: ${more.map(m => m.t[0].toLowerCase() + m.t.slice(1)).join(', then ')}.</p>` : ''}`;
}
