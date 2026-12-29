// Home: the climber is you. Everything drawn here comes from the log and today's check-in; nothing is decoration only.
//  - Holds below you are your past best grades, with the month you first logged each. The dashed one above is next.
//  - The pose is today's state: waiting (no check-in yet), fresh, steady, tired fingers, or resting at the foot of the wall.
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

// which pose fits today (R = readiness result, null before the check-in)
export function stateOf(R, fingers) {
  if (!R) return 'wait';
  if (R.climb.band === 'fix') return 'rest';
  if (R.finger.score < 50 || fingers <= 2) return 'tired';
  if (R.climb.score < 55) return 'easy';
  return R.climb.band === 'ok' ? 'fresh' : 'steady';
}

const line = (d, extra = '') => `<path class="k body" pathLength="1" d="${d}"${extra}/>`;
const head = (x, y) => `<circle class="k body headc" cx="${x}" cy="${y}" r="13" pathLength="1"/>`;
// [body part, [centres you can tap], label]
const tap = (part, pts, label, r = 26) => `<g role="button" tabindex="0" data-part="${part}" aria-label="${label}">${pts.map(([x, y]) => `<circle class="sel" cx="${x}" cy="${y}" r="18"/><circle class="hit" cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;
const POSES = {
  fresh: () => `<path class="k mark" d="M210 24a13 13 0 1 0 26 0a13 13 0 1 0-26 0M258 91l2-8M268 94l5-7M247 92l-2-8"/>`
    + line('M202 190C206 214 196 238 190 262') + line('M202 190Q180 214 169 206T160 171') + line('M202 190Q226 178 232 156T249 119')
    + line('M190 262Q158 258 149 276T152 325') + line('M190 262Q222 248 234 264T229 311') + head(207, 165)
    + tap('hips', [[190, 265]], 'Movement', 24) + tap('belly', [[203, 217]], 'Food', 23) + tap('hands', [[159, 171], [249, 122]], 'Fingers'),
  steady: () => `<path class="k mark" d="M210 24a13 13 0 1 0 26 0a13 13 0 1 0-26 0"/><path class="hold" d="M230 180c3-5 14-5 17 0s-3 8-9 8-10-4-8-8z" opacity=".6"/>`
    + line('M199 218C204 242 200 264 194 286') + line('M199 218Q180 204 160 171') + line('M199 218Q226 222 230 208T238 185')
    + line('M194 286Q160 272 150 290T152 325') + line('M194 286Q224 268 234 284T229 311') + head(203, 193)
    + tap('hips', [[194, 288]], 'Movement', 24) + tap('belly', [[202, 242]], 'Food', 22) + tap('hands', [[159, 171], [239, 184]], 'Fingers', 23),
  tired: () => `<circle class="glow" cx="159" cy="169" r="30"/><circle class="glow" cx="258" cy="280" r="30"/>`
    + line('M194 226C202 250 198 270 186 290') + line('M194 226Q178 204 160 171') + line('M194 226Q226 230 236 252T258 280')
    + line('M186 290Q154 270 146 288T152 325') + line('M186 290Q218 274 230 288T229 311') + head(207, 203)
    + '<path class="k mark" d="M272 268q8 8 4 18M281 264q11 12 4 28M246 288q-2 6 2 11"/>'
    + tap('hips', [[186, 291]], 'Movement', 24) + tap('belly', [[202, 245]], 'Food', 22) + tap('hands', [[159, 171], [258, 280]], 'Fingers'),
  rest: high => `<path class="k moon" d="M232 14a15 15 0 1 0 12 24a19 19 0 0 1-12-24z"/>${high ? '<path class="k mark" d="M182 146l-7-4M186 160l9-1M183 174l7 5"/>' : ''}`
    + line('M266 398C276 420 268 442 254 458') + line('M254 458Q232 420 214 414T190 467') + line('M254 458Q216 440 196 452T152 466')
    + line('M266 398Q252 424 238 420T212 412') + line('M266 398Q292 420 290 436T294 466') + head(263, 373)
    + '<path class="k" d="M315 444c-5 8-5 18 0 23h20c5-5 5-15 0-23zM313 444q12-5 24 0"/><path class="k thin" d="M318 437l1-1M325 434l1-1M331 438l1-1"/>'
    + tap('hips', [[250, 460]], 'Movement', 20) + tap('belly', [[274, 420]], 'Food', 24) + tap('hands', [[210, 410]], 'Fingers', 27),
  // before the check-in: standing at the foot of the wall, looking up at it
  wait: () => `<path class="k mark" d="M210 24a13 13 0 1 0 26 0a13 13 0 1 0-26 0"/>`
    + line('M262 352C268 374 266 392 262 410') + line('M262 352Q236 362 232 346T244 324') + line('M262 352Q288 366 288 382T266 402')
    + line('M262 410Q250 436 246 467') + line('M262 410Q276 436 276 467') + head(258, 327)
    + tap('hips', [[262, 418]], 'Movement', 24) + tap('belly', [[266, 376]], 'Food', 20) + tap('hands', [[238, 336]], 'Fingers', 22),
};
POSES.easy = POSES.off = POSES.rest;

export function wallSvg(state, climbs, { GR, goal, today }) {
  const b = bests(climbs), top = b.at(-1), next = top ? Math.min(top.g + 1, GR.length - 1) : goal ?? 0;
  const when = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', d.slice(0, 4) === today.slice(0, 4) ? { month: 'short' } : { month: 'short', year: '2-digit' });
  // the last three bests, newest at hand height, older ones as the holds you stand on
  const spots = [[136, 164, '<path class="hold" d="M147 166c2-8 14-10 21-5s4 13-4 14-19-1-17-9z"/>'],
    [131, 322, '<ellipse class="past" cx="152" cy="331" rx="10" ry="6.5" transform="rotate(8 152 331)"/>'],
    [98, 412, '<ellipse class="past" cx="118" cy="414" rx="9" ry="6.5" transform="rotate(-14 118 414)"/>']];
  const holds = spots.map(([x, y, h], i) => { const m = b.at(-1 - i); return h + (m && b.length > i ? `<text x="${x}" y="${y}" text-anchor="end">${GR[m.g]}</text><text class="w" x="${x}" y="${y + 18}" text-anchor="end">${esc(when(m.day))}</text>` : ''); }).join('');
  const label = top ? `Your best is ${GR[top.g]}. ${b.length > 1 ? 'Earlier bests: ' + b.slice(-3, -1).map(m => GR[m.g] + ' in ' + when(m.day)).join(', ') + '. ' : ''}Next: ${GR[next]}.` : 'Your wall, ready for a first climb.';
  // the scene is drawn at 390 x 486, then set smaller and to the right, so the title sits beside the wall and the day fits on one screen
  return `<svg viewBox="0 0 390 372" role="group" aria-label="${esc(label)}">
 <defs><radialGradient id="you-g"><stop offset="0" stop-color="var(--ac)" stop-opacity=".75"/><stop offset=".45" stop-color="var(--ac)" stop-opacity=".25"/><stop offset="1" stop-color="var(--ac)" stop-opacity="0"/></radialGradient></defs>
 <path class="k" d="M-6 358c70-4 150 2 236-1s120 2 168-1"/>
 <g transform="translate(84) scale(.76)">
 <path class="k" d="M24 469C4 392 6 250 62 166S190 64 268 60s96 74 104 168c8 90 6 172-6 240"/>
 <path class="k thin" d="M346 150c-6 44 8 84 0 124-6 40-4 66 0 92M36 226c30 26 40 84 32 124M276 340c12-5 24-3 32 4M176 392c12-5 26-4 36 2M46 469l5-13 4 13M60 469l3-9 4 9M348 468l4-11 5 11"/>
 <path class="rope" d="M118 412Q122 360 152 330T158 168Q200 120 250 112"/>
 ${holds}<path class="next" d="M242 110c1-9 13-12 20-7s6 14-3 16-18 0-17-9z"/><path class="hold" d="M222 311c3-4 12-4 14 0s-3 6-8 6-8-3-6-6z" opacity=".6"/>
 ${(top ? top.g === GR.length - 1 : goal == null) ? '' : `<text x="274" y="112">${GR[next]}</text><text class="w" x="274" y="130">${goal === next ? 'your goal' : 'next'}</text>`}
 ${POSES[state](!!top)}</g></svg>`;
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
