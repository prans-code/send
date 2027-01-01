// Turns the movement analysis from pose.js into coaching about THIS climb.
// v3 (22 December 2026): short. One "fix this first", a few skills rated Good / OK / Work on it in plain words (compared with
// your own earlier tries of the same problem when there are any), and everything else folded away.
// Sources checked on PubMed, 19 December 2026 (see RESEARCH). The cut-offs and the order of importance per wall angle are
// this app's own rough guides: no study gives thresholds for phone video.
import { MIN_STOP, REST, STRAIGHT } from './pose.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

const RESEARCH = `<details class="more research"><summary>The research behind this</summary>
<p><b>Path and flow.</b> The flow score is the "geometric index of entropy" of the hip path, log2(2 × path length ÷ perimeter of the path's outline). Lower means a simpler, more direct path. Skilled climbers scored lower than average climbers, and scores fell with practice. It only compares tries on the same problem, so Send rates your path only against your own earlier tries.
<small>Seifert et al. 2015, Front Psychol, doi:10.3389/fpsyg.2015.01819 · Orth et al. 2017, Front Psychol, doi:10.3389/fpsyg.2017.01744 (citing Cordier et al. 1993–94).</small></p>
<p><b>Pauses.</b> Across 42 studies, more skilled climbers spent less time still and explored less; some pauses (reading, shaking out) are useful. Anxious climbers climbed more slowly and held holds longer. Here a pause is the hips staying in one small patch of wall (within ${REST} torso lengths) for ${MIN_STOP} s or more.
<small>Orth, Davids & Seifert 2016, Sports Med, doi:10.1007/s40279-015-0417-5 · Pijpers et al. 2005, doi:10.1080/02724980343000945.</small></p>
<p><b>Arms.</b> On a hangboard, bent-arm lock-offs raised elbow and shoulder load while finger-muscle effort stayed about the same. Short rests that let blood back into the forearm were linked to better finger endurance. Whether straight arms save the forearms themselves has not been tested.
<small>Exel et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1251089 · MacLeod et al. 2007, J Sports Sci, doi:10.1080/02640410600944550.</small></p>
<p><b>Legs.</b> When a foot comes off, its load moves to the other holds, including the hands; steep walls load the arms more. "Push with your legs" is standard coaching; this exact measure has not been tested in studies.
<small>Quaine & Martin 1999, Gait Posture, doi:10.1016/s0966-6362(99)00024-7 · Noé et al. 2001, doi:10.1016/s0966-6362(00)00098-9.</small></p>
<p><b>Balance over feet.</b> A balance estimate, not a force reading: Send cannot measure force. The big dot is your centre of mass, worked out from standard body-segment proportions (de Leva 1996, after Zatsiorsky; arm values approximate, everyone's body differs). It is green while it sits over the feet on holds, with a little room each side. The cut-offs are this app's own and suit vertical and slab walls; on steep walls hanging out from the feet is normal, so it is not judged there.
<small>de Leva 1996, J Biomech 29(9):1223-1230.</small></p>
<p><b>Not measured.</b> Force, grip, and distance from the wall when filmed from behind (that camera can't see it; from the side it is measured but not rated, because elite climbers actually kept their centre of mass slightly further out: Zampagni et al. 2011, doi:10.1111/j.1600-0838.2010.01098.x), foot precision and hold choice.</p>
</details>`;

const n1 = x => (Math.round(x * 10) / 10).toFixed(1);
const sideWord = x => x == null || Math.abs(x) < .3 ? '' : x < 0 ? 'to the left (as the camera sees it)' : 'to the right (as the camera sees it)';
const avg = a => { a = a.filter(x => x != null && isFinite(x)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };

// What the camera did and did not see, when the video was not coachable.
export function failCard(res) {
  const why = (res.why || []).map(w => `<li>${esc(w)}</li>`).join('');
  const h = res.kind === 'camera' ? 'The camera could not be followed' : res.kind === 'notclimb' ? "This doesn't look like a climb" : 'Not enough to coach';
  return `<div class="nocoach"><h4>${h}</h4><p>${res.kind === 'notclimb' ? "So I haven't coached it: coaching a video of something else would only give you made-up advice." : res.kind === 'camera' ? "So I haven't coached your path, pauses or balance: those numbers would describe the camera, not you." : 'So I cannot coach it yet.'} Here is what I measured:</p><ul>${why}</ul><p><b>Try again:</b> ${esc(res.tip || '')}</p></div>`;
}

// Each moment: what happened, the measured numbers, and what it means for your body.
export function momentText(m) {
  switch (m.key) {
    case 'start': return ['Start', 'Your feet leave their starting height here. Everything below is measured from this moment.'];
    case 'end': return ['Top / end', 'End of the tracked climb.'];
    case 'stop': {
      const t = `Stopped ${m.d.toFixed(1)} s, ${n1(m.ht ?? 0)} torso lengths up`;
      const out = m.over > OVER_NOTE ? ` Your balance point also sat ${n1(m.over)} torso lengths outside your feet ${sideWord(m.side)}, so you were also out of balance there.` : '';
      if (m.slab) return [t, 'On a slab, standing still is often you reading and placing your feet. Your arms should be doing little here.' + out];
      if (m.arms == null) return [t, 'Your arms were out of view, so I cannot say how you were holding on.'];
      const sd = m.over > OVER_NOTE ? ` Your balance point also sat ${n1(m.over)} torso lengths outside your feet ${sideWord(m.side)}, so you were also out of balance there.` : '';
      return [t, (m.arms >= STRAIGHT ? `Elbows about ${Math.round(m.arms)}°: nearly straight, so your skeleton, not your muscles, was holding you. A cheap place to shake out.` : `Elbows at ${Math.round(m.arms)}° while you stood still: your arms, not your skeleton, were holding you up. Lab hangboard tests found bent arms raise elbow and shoulder load. Sink your hips to straighten them.`) + sd];
    }
    case 'slow': return [`Slow section, to ${mmss(m.last)}`, `${m.n} short pauses (${m.d.toFixed(0)} s still in total)${m.known ? `, arms straight on ${m.straight} of ${m.known}` : ''}. Usually reading or unsure feet: plan this part from the ground.`];
    case 'armpull': return ['Pulled up with the arms', `Between ${mmss(m.t)} and ${mmss(m.end ?? m.t)} your hips rose ${n1(m.rise ?? 0)} torso lengths. Your elbows bent ${Math.round(m.dE ?? 0)}° while your knees ${(m.dK ?? 0) >= 0 ? `straightened only ${Math.round(m.dK ?? 0)}°` : `bent ${Math.round(-(m.dK ?? 0))}° as well`}: that rise came from pulling, not standing. Stand up on the foot before the hand moves.`];
    case 'hipsoff': return [`Out of balance, ${m.d.toFixed(1)} s`, `Your centre of mass sat up to ${n1(m.gap ?? 0)} torso lengths outside your feet ${sideWord(m.side)}. Step a foot under it, or shift over the foot you stand on, before you reach.`];
    case 'crux': return [`Slowest, most winding section: ${mmss(m.t)} to ${mmss(m.end)}`, `${(m.end - m.t).toFixed(1)} s to rise ${n1(m.rise ?? 0)} torso lengths. Your hips travelled ${n1(m.l ?? 0)} to do it, ${n1(m.ratio ?? 0)}× the straight line. Often unclear beta or a hesitant foot: rehearse this part on its own.`];
    case 'clean': return [`Smoothest section: ${mmss(m.t)} to ${mmss(m.end)}`, `${(m.end - m.t).toFixed(1)} s, hips ${n1(m.ratio ?? 0)}× the straight line: nearly direct. Make the rest of the climb feel like this.`];
  }
  return ['', ''];
}
const OVER_NOTE = .15;
const thumbAt = (thumbs, t) => thumbs?.length ? thumbs.reduce((a, b) => Math.abs(b.s - t) < Math.abs(a.s - t) ? b : a).url : '';

// What matters most on each wall angle: Send's own order, from common coaching advice (not from a study).
const WALL_NOTE = {
  slab: 'On a slab, balance over your feet matters most; your arms should do little.',
  vertical: 'On a vertical wall, push with your legs, keep your hips over your feet and rest on straight arms.',
  overhang: 'On an overhang, keep your arms straight and keep moving between rests.',
  roof: 'On a roof, keep your arms straight and keep moving between rests.'
};
const WEIGHT = { // importance of each skill per wall, for picking the one thing to fix first (Send's own)
  slab: { balance: 3, legs: 2, pauses: 1.5, arms: 1, path: 1 },
  vertical: { legs: 3, balance: 2.5, arms: 2, pauses: 1.5, path: 1 },
  overhang: { arms: 3, legs: 2, pauses: 1.5, path: 1 },
  roof: { arms: 3, pauses: 2, path: 1 }
};
// Share of the climb paused on bent arms (%), and the longest such pause (s). Top climbers in Send's test videos: see PLAN.md, 25 December 2026.
const PAUSE = { good: 35, fix: 75, long: 12 };
const LEVEL = { good: 'Good', ok: 'OK', fix: 'Work on it' };
// rate x where higher is better: good at or above g, "work on it" below f (Send's own cut-offs). sev: how far into "work on it", 0-1
const up = (x, g, f) => x >= g ? { lv: 'good', sev: 0 } : x < f ? { lv: 'fix', sev: Math.min(1, (f - x) / Math.max(1e-6, f) + .3) } : { lv: 'ok', sev: .15 * (g - x) / (g - f) };
const down = (x, g, f) => x <= g ? { lv: 'good', sev: 0 } : x > f ? { lv: 'fix', sev: Math.min(1, (x - f) / Math.max(1e-6, f) + .3) } : { lv: 'ok', sev: .15 * (x - g) / (f - g) };

// Each skill Send can judge from this video: a rating, one short reason with the number behind it, how it compares with
// your earlier tries of the same problem, and the moment that shows it best.
function skills(res, s, hist) {
  const out = [], wall = s.wall || 'vertical', steep = wall === 'overhang' || wall === 'roof', ms = res.moments || [];
  const trend = (now, past, better, unit = '', fmt = x => Math.round(x)) => { const a = avg(past); if (a == null) return ''; const d = better(now, a); return d > 0 ? `better than your usual ${fmt(a)}${unit} here` : d < 0 ? `worse than your usual ${fmt(a)}${unit} here` : `about your usual here`; };
  const at = (key, f = () => true) => { const m = ms.filter(x => x.key === key && f(x)); return m.length ? m.reduce((a, b) => (b.d ?? 0) > (a.d ?? 0) ? b : a) : null; };
  // pauses
  // stuck: nearly all the time on bent arms and the hips ended up where they started. That is one hard move, not a resting habit
  const stuck = s.waitPct > PAUSE.fix && s.riseBL < 1 && s.moveBL < 1;
  {
    // resting on a straight arm is good climbing (Janja Garnbret spent most of one 40 s stretch of a World Cup final doing it), so only the other
    // pauses count against you. The cut-offs sit above what top climbers did at their limit in Send's test videos (see PAUSE).
    // on a slab the hands carry little, so every pause counts the same, bent arms or not
    const slab = wall === 'slab', wait = slab ? s.stopPct : s.waitPct, long = slab ? s.longStop : s.longWait;
    const sec = p => Math.round(s.climbSec * p / 100), r = long >= PAUSE.long || wait > PAUSE.fix ? { lv: 'fix', sev: Math.min(1, Math.max(wait / PAUSE.fix, long / PAUSE.long) - .7) } : !slab && s.hidPct > 40 && wait <= PAUSE.good ? { lv: 'ok', sev: 0 } : down(wait, PAUSE.good, PAUSE.fix);
    const rest = s.restPct >= 5 ? ` You also rested ${sec(s.restPct)} s on a straight arm: well spent.` : '', hid = s.hidPct >= 5 ? ` In ${sec(s.hidPct)} s of pauses your arms were hidden, so those are not judged.` : '';
    out.push({ k: 'pauses', name: 'Keeping moving', ...r, why: !s.stops ? `You never stopped for a full second in ${s.climbSec} s.` : slab ? `You stood still for ${sec(wait)} s of ${s.climbSec} s; the longest was ${long} s. On a slab, bent arms are not counted against you.` : wait < 1 ? (s.restPct ? `You rested ${sec(s.restPct)} s on a straight arm: well spent.${hid}` : `You paused ${s.stops} time${s.stops > 1 ? 's' : ''}.${hid}`) : `Paused on bent arms for ${sec(wait)} s of ${s.climbSec} s; the longest was ${s.longWait} s.${rest}${hid}`,
      vs: trend(-wait, hist.map(h => (slab ? h.stopPct : h.waitPct) == null ? null : -(slab ? h.stopPct : h.waitPct)), (a, b) => a - b > 5 ? 1 : b - a > 5 ? -1 : 0, '% paused', x => -Math.round(x)),
      title: stuck ? 'Try this move another way' : 'Fewer, shorter pauses', tip: stuck ? 'You stayed at the same place for nearly the whole try. Step off, rest a few minutes, and work out new feet or a new body position before you pull on again.' : 'Read the problem from the ground and plan where you will rest. Then do one lap with at most 2 s on each hold.', m: at('stop') });
  }
  // straight arms while still (pauses with the arms in view)
  // top climbers at their limit paused on a straight arm in only about a third to a half of their pauses, so "work on it" is kept for almost never
  const armStops = s.stopsKnown >= 3 && !stuck && wall !== 'slab';
  if (armStops) {
    const f = s.straightStops / s.stopsKnown, r = up(f, .5, .2);
    out.push({ k: 'arms', name: 'Resting on straight arms', ...r, why: `Arms nearly straight in ${s.straightStops} of ${s.stopsKnown} pauses.`,
      vs: trend(f, hist.map(h => h.stopsKnown >= 3 ? h.straightStops / h.stopsKnown : null), (a, b) => a - b > .15 ? 1 : b - a > .15 ? -1 : 0, '', x => Math.round(x * 100) + '%'),
      title: 'Hang on straight arms when you stop', tip: 'At every pause: hips down, arms long, shake out one hand, then the other.', m: at('stop', x => x.arms != null && x.arms < STRAIGHT) });
  }
  // steep walls without enough pauses: straight arms over the whole climb; "straight" = elbow over 155 degrees
  if (steep && !armStops && !stuck && s.straightArms != null && s.frames >= 30) {
    const r = up(s.straightArms, 35, 10);
    out.push({ k: 'arms', name: 'Straight arms on steep ground', ...r, why: `Elbows nearly straight ${s.straightArms}% of the time.`,
      vs: trend(s.straightArms, hist.map(h => h.straightArms), (a, b) => a - b > 8 ? 1 : b - a > 8 ? -1 : 0, '%'),
      title: 'Hang on straight arms between moves', tip: 'Before each move, let your arms go long and turn your hips, so your skeleton holds you instead of bent arms.', m: null });
  }
  // balance over feet (not judged on steep walls)
  if (!steep && s.overKnown >= 10 && s.overPct != null && (s.overShare ?? 100) >= 40) {
    const r = up(s.overPct, 60, 40);
    out.push({ k: 'balance', name: 'Balance over your feet', ...r, why: `Your centre of mass was over your feet ${s.overPct}% of the time (a balance estimate, not force).`,
      vs: trend(s.overPct, hist.map(h => h.overKnown >= 10 ? h.overPct : null), (a, b) => a - b > 8 ? 1 : b - a > 8 ? -1 : 0, '%'),
      title: 'Get your hips over your feet before you reach', tip: 'Silent feet: place each foot without a sound, move your hips over it, then reach.', m: at('hipsoff') });
  }
  // legs or arms on upward moves (not judged on roofs)
  if (wall !== 'roof' && s.ups >= 2) {
    const f = s.legUps / s.ups, r = s.ups < 4 && f < .6 ? { lv: 'ok', sev: .1 } : up(f, .6, .25);
    out.push({ k: 'legs', name: 'Legs push you up', ...r, why: `Your legs led ${s.legUps} of ${s.ups} upward moves; the rest were pulled with the arms.`,
      vs: trend(f, hist.map(h => h.ups >= 2 ? h.legUps / h.ups : null), (a, b) => a - b > .15 ? 1 : b - a > .15 ? -1 : 0, '', x => Math.round(x * 100) + '%'),
      title: 'Stand up on your foot before your hand moves', tip: 'Quiet feet, push first: on each move, straighten the standing leg, then reach.', m: at('armpull') });
  }
  // path: only against your own tries of this problem (a traverse and a straight line-up cannot be compared)
  {
    const pr = hist.map(h => h.pathRatio).filter(x => x != null).slice(0, 5), a = avg(pr);
    if (a != null && s.pathRatio != null) { const d = s.pathRatio - a;
      out.push({ k: 'path', name: 'Direct path', ...(d > .2 ? { lv: 'fix', sev: Math.min(1, d / a + .3) } : d < -.2 ? { lv: 'good', sev: 0 } : { lv: 'ok', sev: .1 }), why: `Hips travelled ${n1(s.pathRatio)}× the straight line; your earlier tries here averaged ${n1(a)}×.`, vs: '',
        title: 'Take a straighter line', tip: 'Point out every hold from the ground, then climb thinking only "hips to the next hold".', m: at('crux') }); }
  }
  const W = WEIGHT[wall] || WEIGHT.vertical;
  out.forEach(x => x.score = (x.lv === 'fix' ? 1 : x.lv === 'ok' ? .2 : 0) * (W[x.k] ?? 1) * (.5 + x.sev));
  return out;
}

// res: analysis from pose.js; s: saved summary; history: earlier tries of the SAME problem (newest first)
export function coach(res, s, history = [], problem = '') {
  if (res?.fail) return { head: res.kind === 'camera' ? 'The camera could not be followed, so only your arm and leg angles were measured.' : res.kind === 'notclimb' ? "This doesn't look like a climb." : 'Not enough to coach.', lines: [], html: failCard(res) };
  if (!res || !s.climbSec) return { head: '', lines: [], html: '<p class="hint">Not enough to judge. Film the whole climb, full body in view, for a few moves.</p>' };
  const hist = (history || []).filter(h => !h.ref && h.mv === s.mv).slice(0, 5), sk = skills(res, s, hist), wall = s.wall || 'vertical';
  const order = [...sk].sort((a, b) => b.score - a.score), first = order[0]?.score > 0 ? order[0] : null;

  // the headline: how the climb went, third by third, and the one thing to fix
  const V = { flowing: 'flowing', steady: 'steady', hesitant: 'hesitant', searching: 'searching' }, v = (res.verdict || []).map(x => x && V[x]);
  const parts = v.every(Boolean) ? (v[0] === v[1] && v[1] === v[2] ? `${v[0][0].toUpperCase() + v[0].slice(1)} all the way` : `${v[0][0].toUpperCase() + v[0].slice(1)} start, ${v[1]} middle, ${v[2]} finish`) : '';
  const head = [parts && parts + '.', first ? `${first.lv === 'fix' ? 'Fix first' : 'To improve'}: ${first.title.toLowerCase()}.` : 'Nothing Send can judge stood out to fix.'].filter(Boolean).join(' ');

  // "fix this first" card
  const jump = m => m ? `<button type="button" class="ghost small mv-jump" data-t="${m.t.toFixed(2)}">Watch it at ${mmss(m.t)}</button>` : '';
  const fixHtml = first ? `<div class="mv-first"><span class="mv-k">${first.lv === 'fix' ? 'Fix this first' : 'One thing to improve'}</span><b>${esc(first.title)}</b><p>${esc(first.why)}</p><p class="drill">${esc(first.tip)}</p>${jump(first.m)}</div>`
    : `<div class="mv-first good"><span class="mv-k">This try</span><b>Nothing stood out to fix</b><p>Everything Send could judge from this video looked good or OK. Name the problem and film your next try to see if you are getting better.</p></div>`;

  // the skills, rated in words
  const dots = lv => `<span class="mv-m ${lv}" aria-hidden="true"><i></i><i></i><i></i></span>`;
  const skHtml = sk.length ? `<ul class="mv-sk">${sk.map(x => `<li class="${x.lv}">${dots(x.lv)}<div><b>${esc(x.name)}</b> <span class="mv-lv">${LEVEL[x.lv]}</span><p>${esc(x.why)}${x.vs ? ` <em>${esc(x.vs[0].toUpperCase() + x.vs.slice(1))}.</em>` : ''}</p></div></li>`).join('')}</ul>` : '';
  const first1 = hist.length ? `<p class="hint">Compared with your last ${hist.length} tr${hist.length > 1 ? 'ies' : 'y'} of "${esc(problem)}".</p>` : problem ? `<p class="hint">First saved try of "${esc(problem)}": later tries will be compared with this one.</p>` : '<p class="hint">Name the problem below to compare later tries with this one.</p>';

  // moments, folded
  const ms = [];
  for (const m of res.moments) { // pauses less than 3 s apart become one "slow section"
    const p = ms.at(-1);
    if (m.key === 'stop' && p && (p.key === 'stop' || p.key === 'slow') && m.t - (p.last ?? p.t + p.d) < 3) {
      if (p.key === 'stop') Object.assign(p, { key: 'slow', n: 1, straight: p.arms >= STRAIGHT ? 1 : 0, known: p.arms != null ? 1 : 0 });
      p.n++; p.straight += m.arms >= STRAIGHT ? 1 : 0; p.known += m.arms != null ? 1 : 0; p.last = m.t + m.d; p.d += m.d;
      p.kind = p.known && p.straight / p.known >= .6 ? 'ok' : 'fix';
    } else ms.push({ ...m });
  }
  if (wall === 'slab') for (const m of ms) {
    if (m.key === 'stop') Object.assign(m, { slab: true, kind: 'info' });
    if (m.key === 'slow') Object.assign(m, { known: 0, kind: 'info' });
  }
  const shown = ms.filter(m => m.key !== 'start' && m.key !== 'end');
  const tl = shown.map(m => { const [t, x] = momentText(m), img = thumbAt(res.thumbs, m.t); return `<li class="${m.kind}">${img ? `<img src="${img}" alt="">` : '<span></span>'}<div><span class="tm">${mmss(m.t)}</span><b>${esc(t)}</b><p>${esc(x)}</p>${jump(m).replace('Watch it at ' + mmss(m.t), 'Watch')}</div></li>`; }).join('');

  // how it was measured, folded
  const tl2 = 'a torso length is shoulder to hip, roughly half a metre';
  const nums = wall === 'roof' ? `Your hips ended ${n1(s.moveBL ?? 0)} torso lengths from where they started (${tl2}) and travelled ${n1(s.travelBL)}.` : `Your hips rose ${n1(s.riseBL)} torso lengths (${tl2}) and travelled ${n1(s.travelBL)}, ${n1(s.pathRatio)}× the straight line.`;
  const wallTxt = `${wall[0].toUpperCase() + wall.slice(1)} wall${s.wallAuto ? (s.wallSure ? ', worked out from how your body leans' : ', a best guess from how your body leans: tap the right wall above if it is wrong') : ''}. ${WALL_NOTE[wall] || ''}`;
  const hw = avg(hist.map(h => h.hipWall));
  const side = s.hipWall == null ? '' : `<p class="hint">Filmed from the side: your hips were about ${n1(s.hipWall)} torso lengths from the wall${hw == null ? '' : `, against ${n1(hw)} on your earlier tries here`}. This is new and not yet checked on a real side-on video. Send does not rate it.</p>`;
  const camTxt = s.camFollowed ? `The camera moved in about ${s.camPct}% of the video${s.cuts ? ` and changed shot ${s.cuts} time${s.cuts > 1 ? 's' : ''}` : ''}. Send lined up the background from frame to frame (shift and zoom) to follow it, so positions are measured against the wall, not the picture. On Send's test videos this stayed within about 8% of the picture width.${s.cuts ? ' Across a shot change, Send assumes you did not move.' : ''}` : 'The camera stayed still.';
  const how = `<details class="more"><summary>How Send measured this</summary><p>${esc(wallTxt)}</p><p>${esc(s.climbSec + ' s of climbing. ' + nums + (s.holdsKnown >= 20 && s.handMoves + s.footMoves >= 4 ? ` ${s.handMoves} hand moves and ${s.footMoves} foot moves (counted when a hand or foot settles in a new place).` : ''))}</p><p>${esc(camTxt)}</p><p class="hint">Good, OK and Work on it use Send's own cut-offs, and the order of what to fix first is Send's own for each wall angle. They are rough guides, not coaching or medical advice.</p></details>`;

  const lines = order.filter(x => x.lv !== 'good').slice(0, 3).map(x => ({ kind: x.lv === 'fix' ? 'fix' : 'info', title: x.title, text: x.why, drill: x.lv === 'fix' ? x.tip : '' }));
  if (!lines.some(l => l.kind === 'fix')) sk.filter(x => x.lv === 'good').slice(0, 2).forEach(x => lines.push({ kind: 'ok', title: x.name, text: x.why, drill: '' }));
  return { head, lines, first: first && { k: first.k, title: first.title }, skills: sk.map(x => ({ k: x.k, lv: x.lv })),
    html: `${fixHtml}${skHtml}${side}${first1}${shown.length ? `<details class="more"><summary>Moment by moment (${shown.length})</summary><ul class="tl">${tl}</ul></details>` : ''}${how}${RESEARCH}` };
}

// Compare this try with a saved reference climb (a stronger climber on the same problem).
// Heights are scaled to each climber's own top, so camera distance matters less; camera angle still should match.
export function compare(me, ref) {
  if (!ref?.path?.length || !me?.path?.length) return '';
  const top = p => Math.max(...p.map(q => q[2]));
  const reach = (p, f) => { const h = top(p) * f; return (p.find(q => q[2] >= h) || p.at(-1))[0]; };
  const tm = [1 / 3, 2 / 3, 1].map(f => [reach(me.path, f), reach(ref.path, f)]);
  const parts = ['Bottom third', 'Middle third', 'Top third'].map((n, i) => ({ n, me: tm[i][0] - (i ? tm[i - 1][0] : 0), ref: tm[i][1] - (i ? tm[i - 1][1] : 0), r0: i ? tm[i - 1][1] : 0 }));
  const worst = parts.reduce((a, b) => (b.me - b.ref) > (a.me - a.ref) ? b : a);
  // overlay: both paths, each scaled so its top = 1
  const W = 300, Hh = 220, pad = 14, sc = p => { const t = top(p) || 1; return p.map(q => [q[1] / t, q[2] / t]); };
  const A = sc(me.path), B = sc(ref.path), xs = [...A, ...B].map(q => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), span = Math.max(.6, x1 - x0);
  // one scale for both axes, so the shape is true: height 1 fills the box
  const k = Math.min(Hh - 2 * pad, (W - 2 * pad) / span), X = x => W / 2 + (x - (x0 + x1) / 2) * k, ys = y => Hh - pad - y * k;
  const line = P => P.map((q, i) => (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + ys(q[1]).toFixed(1)).join('');
  const dots = (p, P, st, cls) => (st || []).map(([t]) => { const i = p.findIndex(q => q[0] >= t); return i < 0 ? '' : `<circle class="${cls}" cx="${X(P[i][0]).toFixed(1)}" cy="${ys(P[i][1]).toFixed(1)}" r="4"/>`; }).join('');
  const svg = `<svg class="cmp" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Your hip path and the reference climber's"><path class="rf" d="${line(B)}"/><path class="me" d="${line(A)}"/>${dots(ref.path, B, ref.stopsAt, 'rf')}${dots(me.path, A, me.stopsAt, 'me')}</svg>
    <p class="key"><i class="me"></i>You <i class="rf"></i>${esc(ref.who || 'Reference')}</p>`;
  const row = (n, a, b, unit = ' s') => `<tr><td>${n}</td><td>${a}${unit}</td><td>${b}${unit}</td></tr>`;
  const r1 = x => Math.round(x);
  const tbl = `<table class="cmpt"><tr><th></th><th>You</th><th>${esc(ref.who || 'Ref')}</th></tr>${parts.map(p => row(p.n, r1(p.me), r1(p.ref))).join('')}${row('Whole climb', me.climbSec, ref.climbSec)}${row('Stops', me.stops, ref.stops, '')}${me.gie != null && ref.gie != null ? row('Flow', me.gie, ref.gie, '') : ''}${me.ups && ref.ups ? row('Legs led', me.legUps + '/' + me.ups, ref.legUps + '/' + ref.ups, '') : ''}</table>`;
  const gap = worst.me - worst.ref;
  const msg = gap > 2 ? `Most of your extra time is in the <b>${worst.n.toLowerCase()}</b> (${r1(worst.me)} s vs ${r1(worst.ref)} s). Watch their video from ${mmss((ref.t0 || 0) + worst.r0)} to ${mmss((ref.t0 || 0) + worst.r0 + worst.ref)}, then copy their feet and hip position there.`
    : 'Your pace matches theirs in every third of the wall. Compare stops and hip path for the rest.';
  return `<h4>Against ${esc(ref.who || 'your reference')}</h4><p class="cmpmsg">${msg}</p>${svg}${tbl}<p class="hint">Film both from the same spot. Heights are scaled to each climber's top, so body size matters less.</p>`;
}
