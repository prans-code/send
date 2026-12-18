// Turns the movement analysis from pose.js into coaching about THIS climb:
// a one-line verdict, a timeline of key moments with snapshots, four short points with drills,
// and one collapsed "research" section. Sources checked on PubMed, 19 December 2026.
// The cut-offs (60%, 40%, 6 s, path ratios) are this app's own rough guides: no study gives thresholds for phone video.
import { MIN_STOP } from './pose.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const RESEARCH = `<details class="more research"><summary>The research behind this</summary>
<p><b>Flow score.</b> The "geometric index of entropy" of the hip path, log2(2 × path length ÷ perimeter of the path's outline). Lower means a simpler, more direct path. Skilled climbers scored lower than average climbers, and scores fell with practice. It only compares tries on the same problem.
<small>Seifert et al. 2015, Front Psychol, doi:10.3389/fpsyg.2015.01819 · Orth et al. 2017, Front Psychol, doi:10.3389/fpsyg.2017.01744 (citing Cordier et al. 1993–94).</small></p>
<p><b>Stops.</b> Across 42 studies, more skilled climbers spent less time still and explored less; some pauses (reading, shaking out) are useful. Anxious climbers climbed more slowly and held holds longer. Here a stop is the hips nearly still for ${MIN_STOP} s or more.
<small>Orth, Davids & Seifert 2016, Sports Med, doi:10.1007/s40279-015-0417-5 · Pijpers et al. 2005, doi:10.1080/02724980343000945.</small></p>
<p><b>Arms.</b> On a hangboard, bent-arm lock-offs raised elbow and shoulder load while finger-muscle effort stayed about the same. Short rests that let blood back into the forearm were linked to better finger endurance. Whether straight arms save the forearms themselves has not been tested.
<small>Exel et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1251089 · MacLeod et al. 2007, J Sports Sci, doi:10.1080/02640410600944550.</small></p>
<p><b>Legs.</b> When a foot comes off, its load moves to the other holds, including the hands; steep walls load the arms more. "Push with your legs" is standard coaching; this exact measure has not been tested in studies.
<small>Quaine & Martin 1999, Gait Posture, doi:10.1016/s0966-6362(99)00024-7 · Noé et al. 2001, doi:10.1016/s0966-6362(00)00098-9.</small></p>
<p><b>Not measured.</b> Distance from the wall (a camera behind you can't see it; elite climbers actually kept their centre of mass slightly further out: Zampagni et al. 2011, doi:10.1111/j.1600-0838.2010.01098.x), grip, foot precision and hold choice.</p>
</details>`;

const WORD = { flowing: 'flowing', steady: 'steady', hesitant: 'hesitant', searching: 'searching for the next move' };
function headline(v) {
  if (!v || v.every(x => !x)) return '';
  const p = ['start', 'middle', 'finish'].map((n, i) => v[i] ? `${v[i] === 'searching' ? 'a searching' : v[i] === 'hesitant' ? 'a hesitant' : 'a ' + v[i]} ${n}` : null).filter(Boolean);
  const s = p.length === 3 ? `${p[0]}, ${p[1]}, ${p[2]}` : p.join(', ');
  return s[0].toUpperCase() + s.slice(1) + '.';
}

function momentText(m) {
  switch (m.key) {
    case 'start': return ['Start', 'Feet leave the ground.'];
    case 'end': return ['Top / end', 'End of the tracked climb.'];
    case 'stop': return [`Stopped ${m.d.toFixed(1)} s`, m.arms == null ? 'Arms not visible.' : m.arms >= 150 ? 'Arms straight. Good place to shake out.' : 'Arms bent while still: sink your hips and straighten them.'];
    case 'slow': return [`Slow section, to ${mmss(m.last)}`, `${m.n} short pauses (${m.d.toFixed(0)} s still in total)${m.known ? `, arms straight on ${m.straight} of ${m.known}` : ''}. Usually reading or unsure feet: plan this part from the ground.`];
    case 'armpull': return ['Pulled with the arms', 'Hips rose while your elbows bent. Stand up on your feet first here.'];
    case 'crux': return [`Hardest-looking section, to ${mmss(m.end)}`, 'Your hips wandered most here: likely the crux or unclear beta. Rehearse this part on its own.'];
    case 'clean': return [`Cleanest section, to ${mmss(m.end)}`, 'Direct hip path: this is how the rest should feel.'];
  }
  return ['', ''];
}
const thumbAt = (thumbs, t) => thumbs?.length ? thumbs.reduce((a, b) => Math.abs(b.s - t) < Math.abs(a.s - t) ? b : a).url : '';

// res: analysis from pose.js; s: saved summary; history: earlier tries of the SAME problem (newest first)
export function coach(res, s, history = [], problem = '') {
  if (!res || !s.climbSec) return { head: '', html: '<p class="hint">Not enough to judge. Film the whole climb from behind, full body in view, for a few moves.</p>' };
  // group pauses less than 3 s apart into one "slow section"
  const ms = [];
  for (const m of res.moments) {
    const p = ms.at(-1);
    if (m.key === 'stop' && p && (p.key === 'stop' || p.key === 'slow') && m.t - (p.last ?? p.t + p.d) < 3) {
      if (p.key === 'stop') Object.assign(p, { key: 'slow', n: 1, straight: p.arms >= 150 ? 1 : 0, known: p.arms != null ? 1 : 0 });
      p.n++; p.straight += m.arms >= 150 ? 1 : 0; p.known += m.arms != null ? 1 : 0; p.last = m.t + m.d; p.d += m.d;
      p.kind = p.known && p.straight / p.known >= .6 ? 'ok' : 'fix';
    } else ms.push({ ...m });
  }
  const tl = ms.map(m => { const [t, x] = momentText(m), img = thumbAt(res.thumbs, m.t); return `<li class="${m.kind}">${img ? `<img src="${img}" alt="">` : '<span></span>'}<div><span class="tm">${mmss(m.t)}</span><b>${esc(t)}</b><p>${esc(x)}</p></div></li>`; }).join('');

  const pts = [];
  const add = (kind, title, text, drill) => pts.push(`<li class="${kind}"><i></i><div><b>${esc(title)}</b><p>${esc(text)}</p>${drill ? `<p class="drill">${esc(drill)}</p>` : ''}</div></li>`);
  if (s.gie != null) {
    const prev = history.map(h => h.gie).filter(x => x != null).slice(0, 5), avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
    if (avg == null) add('info', `Flow ${s.gie.toFixed(2)}`, problem ? `First saved try of "${problem}". Lower is smoother.` : 'Name the problem below to compare tries. Lower is smoother.', '');
    else { const d = s.gie - avg; add(d < -.05 ? 'ok' : d > .05 ? 'fix' : 'info', `Flow ${s.gie.toFixed(2)}`, d < -.05 ? `Smoother than your recent tries (${avg.toFixed(2)}).` : d > .05 ? `Less direct than your recent tries (${avg.toFixed(2)}).` : `Same as your recent tries (${avg.toFixed(2)}).`, d > .05 ? 'Point out every hold from the ground, then climb thinking only "hips to the next hold".' : ''); }
  }
  const many = s.stopPct >= 40 || s.longStop >= 6;
  if (!s.stops) add('ok', 'No long stops', `You kept moving for all ${s.climbSec} s.`, '');
  else add(many ? 'fix' : 'ok', `${s.stops} stop${s.stops > 1 ? 's' : ''} · ${s.stopPct}% of the time`, many ? `Long pauses (up to ${s.longStop} s): you were unsure, or nervous.` : `Short pauses, up to ${s.longStop} s.`, many ? 'Plan rests from the ground, then do one "no stops" lap: 2 s max per hold.' : '');
  if (s.stopsKnown) { const g = s.straightStops / s.stopsKnown >= .6; add(g ? 'ok' : 'fix', `Straight arms on ${s.straightStops}/${s.stopsKnown} stops`, g ? 'You rested on straight arms.' : 'You held bent arms while still.', g ? 'Use those pauses to shake out.' : 'Each pause: hips down, arms long, shake out one hand.'); }
  if (s.ups) { const g = s.legUps / s.ups >= .6; add(g ? 'ok' : 'fix', `Legs led ${s.legUps}/${s.ups} moves up`, g ? 'Your legs did the lifting.' : 'You pulled with your arms more than you pushed with your legs.', g ? '' : 'Quiet feet, push first: stand up on the foot before the hand goes.'); }

  return { head: headline(res.verdict), html: `<h4>Moment by moment</h4><ul class="tl">${tl}</ul><h4>Overall</h4><ul class="coach">${pts.join('')}</ul>${RESEARCH}` };
}
