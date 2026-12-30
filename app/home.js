// Home: the words and readings under the wall (the wall itself is drawn by wall.js). All of it comes from your log and today's check-in.
//  - The recovery line is the finger score forecast from readiness.js: an estimate, not a measurement.
// Pure functions: app.js passes the data in and puts the HTML on the page.

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// every time a session beat all sessions before it: [{ g, day }], oldest first
export function bests(climbs) {
  const out = []; let top = -1;
  for (const c of climbs.filter(c => c.hard != null && c.hard >= 0).sort((a, b) => a.day.localeCompare(b.day) || a.hard - b.hard)) {
    if (c.hard <= top) continue;
    top = c.hard; if (out.at(-1)?.day === c.day) out.pop(); out.push({ g: c.hard, day: c.day });
  }
  return out;
}

// what kind of day it is (R = readiness result, null before the check-in)
export function stateOf(R, fingers) {
  if (!R) return 'wait';
  if (R.climb.band === 'fix') return 'rest';
  if (R.finger.score < 50 || fingers <= 2) return 'tired';
  if (R.climb.score < 55) return 'easy';
  return R.climb.band === 'ok' ? 'fresh' : 'steady';
}

// the sentence under the wall
export function headline(state, { name, begin, hour = 12, climbs, R, fingers, GR, today, sends = [], project, easy, dayOff, next: nextDay }) {
  const b = bests(climbs), top = b.at(-1), next = top && top.g < GR.length - 1 ? GR[top.g + 1] : null;
  if (R && fingers <= 1) return 'Your fingers hurt. Give them a real rest.';
  if (b.length > 1 && top.day === today) return `You sent ${GR[top.g]}. That’s your new high point.`;
  if (sends.length) return `${sends.length} send${sends.length > 1 ? 's' : ''} today, best ${GR[Math.max(...sends)]}.`;
  if (state === 'off') return nextDay ? `A day off today. Next climb: ${nextDay}.` : 'A day off today.';
  if (state === 'wait') return (hour < 4 ? 'Hello' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '') + (top ? '. How are you?' : begin ? '. First, a few quick questions.' : '. Log your first climb and your route starts here.');
  if (state === 'rest') return top ? `Rest day. ${GR[top.g]} is still yours.` : 'Rest day. The wall will wait.';
  if (state === 'tired' && dayOff) return 'Your fingers are still mending. Give them today off.';
  if (state === 'tired') return fingers === 2 ? 'Your fingers are achy. Keep off the small holds.' : 'Your fingers are still mending. Big holds only today.';
  if (state === 'easy') return 'An easy day today. Keep the hard climbing for later.';
  if (state === 'steady') return 'Climb today, but leave some in the tank.';
  if (R.finger.score < 75) return 'Your body’s ready, your fingers nearly. Try hard with an open hand.';
  if (easy) return 'You’re fresh. Climb lots, not hard, today.';
  if (project) return `You’re fresh. Have a proper go at ${project.name}, ${GR[project.grade]}.`;
  return next ? `You’re fresh. Have a proper go at ${next}.` : 'You’re fresh. Go and try hard.';
}

// finger recovery over the next days, drawn from the forecast
export function healing(fr, today, dayAdd) {
  const f = fr.forecast; if (!f || fr.readyIn === 0) return '';
  const wd = d => new Date(dayAdd(today, d) + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' });
  const full = d => new Date(dayAdd(today, d) + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' });
  const low = Math.min(60, ...f), X = d => 10 + d * 82, Y = s => 62 - (s - low) / (100 - low) * 50, r = fr.readyIn, pts = f.map((s, d) => [X(d), Y(s)]);
  let path = `M${pts[0]}`; for (let i = 1; i < pts.length; i++) { const mx = (pts[i - 1][0] + pts[i][0]) / 2; path += `C${mx} ${pts[i - 1][1]} ${mx} ${pts[i][1]} ${pts[i]}`; }
  const title = r == null ? 'Fingers need a few more days' : r === 1 ? 'Fingers probably ready tomorrow' : `Fingers probably ready on ${full(r)}`;
  return `<div class="heal"><h2>${title}</h2><svg viewBox="0 0 350 90" role="img" aria-label="${title}">
   <path class="rdy" d="M0 ${Y(75)}H350"/><text x="350" y="${Y(75) + 15}" text-anchor="end">ready</text><path class="ln" d="${path}"/>
   <circle class="hold" cx="${X(0)}" cy="${pts[0][1]}" r="6"/>${r ? `<circle class="day" cx="${X(r)}" cy="${pts[r][1]}" r="6"/>` : ''}
   ${f.map((_, d) => `<text x="${d ? X(d) : 0}" y="86"${d ? ' text-anchor="middle"' : ''}>${d ? wd(d) : 'today'}</text>`).join('')}</svg>
   <p class="hint">An estimate from your log, if you don’t load them again before then.</p></div>`;
}

// the three readings under the sentence: [part, label, word, 0 to 100 for the line under it, tone]. They open the same notes as tapping the climber.
export function readouts({ R, protein, target, today, dayAdd }) {
  const r = R.finger.readyIn, hurt = R.finger.forecast == null;
  const day = r > 1 && new Date(dayAdd(today, r) + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' }), c = R.climb;
  return [['body', 'Body', c.band === 'ok' ? 'Ready' : c.score >= 55 ? 'Steady' : c.band === 'info' ? 'Easy day' : 'Rest', c.score, c.band],
    r === 0 ? ['hands', 'Fingers', 'Ready', R.finger.score, 'ok'] : hurt ? ['hands', 'Fingers', 'Rest them', R.finger.score, R.finger.band] : ['hands', 'Fingers ready', r == null ? 'In a few days' : r === 1 ? 'Tomorrow' : day, R.finger.score, R.finger.band],
    ['belly', 'Protein', protein + ' g', target ? protein / target * 100 : null, target && protein >= target ? 'ok' : '']];
}

// what each tapped body part says: [text, button, screen]
export function partText(part, { R, protein, target, move }) {
  if (part === 'body') return [R ? `${R.climb.title}. ${R.climb.why.join(' ')}` : 'Check in below to see how ready you are.', 'Open Climb', 'climb'];
  if (part === 'hands') return [R ? R.finger.why.join(' ') : 'Check in below to see how recovered your fingers are.', 'Open Fingers', 'hang'];
  if (part === 'belly') return [target ? (protein >= target ? `${protein} g protein today. That’s your target met.` : `${protein} of ${target} g protein so far today.`) : `${protein} g protein so far today. Add your bodyweight in Settings for a target.`, 'Open Food', 'food'];
  if (!move) return ['No climbs filmed yet. Film one to see how you move.', 'Open Move', 'move'];
  return [move.ups ? `Last filmed climb: your legs led ${move.legUps} of ${move.ups} upward moves, with ${move.stops} ${move.stops === 1 ? 'stop' : 'stops'}.` : `Last filmed climb: ${move.stops ?? 0} ${move.stops === 1 ? 'stop' : 'stops'}.`, 'Open Move', 'move'];
}
