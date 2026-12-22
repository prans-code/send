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
<p><b>Path ×.</b> How far your hips travelled, divided by the straight-line distance from start to finish. It is a plainer cousin of the flow score, which stays in the saved numbers. The cut-offs for "direct" and "winding" are this app's own.</p>
<p><b>Stops.</b> Across 42 studies, more skilled climbers spent less time still and explored less; some pauses (reading, shaking out) are useful. Anxious climbers climbed more slowly and held holds longer. Here a stop is the hips nearly still for ${MIN_STOP} s or more.
<small>Orth, Davids & Seifert 2016, Sports Med, doi:10.1007/s40279-015-0417-5 · Pijpers et al. 2005, doi:10.1080/02724980343000945.</small></p>
<p><b>Arms.</b> On a hangboard, bent-arm lock-offs raised elbow and shoulder load while finger-muscle effort stayed about the same. Short rests that let blood back into the forearm were linked to better finger endurance. Whether straight arms save the forearms themselves has not been tested.
<small>Exel et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1251089 · MacLeod et al. 2007, J Sports Sci, doi:10.1080/02640410600944550.</small></p>
<p><b>Legs.</b> When a foot comes off, its load moves to the other holds, including the hands; steep walls load the arms more. "Push with your legs" is standard coaching; this exact measure has not been tested in studies.
<small>Quaine & Martin 1999, Gait Posture, doi:10.1016/s0966-6362(99)00024-7 · Noé et al. 2001, doi:10.1016/s0966-6362(00)00098-9.</small></p>
<p><b>Weight over feet.</b> The big dot is your centre of mass, worked out from standard body-segment proportions (de Leva 1996, after Zatsiorsky; arm values approximate, everyone's body differs). It is green while it sits over the feet on holds (a hand or foot that barely moves for half a second is counted as on a hold), with a little room each side. The cut-offs are this app's own: no study gives them, and they suit vertical and slab walls more than steep ones, where hanging out from the feet is normal. The flow score above still follows the hip path, so old tries stay comparable.\n<small>de Leva 1996, J Biomech 29(9):1223-1230.</small></p>
<p><b>Wall angle.</b> On Auto, Send works it out from how far your upper body leans back or in (from the tracker's 3-D points). A roof is clear; telling a slab from a vertical wall, or a vertical wall from an overhang, is a best guess until checked on more videos. You can always tap the right wall. On overhangs and roofs, "weight over feet" is switched off, because hanging out from the feet is normal there. On roofs, the climb check and path use travel in any direction, and legs-versus-arms is not judged.</p>
<p><b>Moving camera.</b> Positions are measured in the picture, so a camera that pans or zooms looks like you moving. Send compares the background with the picture half a second earlier. If the camera moved for more than a fifth of the video, Send skips the hip path, flow and balance, and judges only joint angles, plus stops and moves made while the camera was still. To check it is a climb, it then looks for your hands above your shoulders for at least 40% of the video. These cut-offs are this app's own.</p>
<p><b>Not measured.</b> Distance from the wall (a camera behind you can't see it; elite climbers actually kept their centre of mass slightly further out: Zampagni et al. 2011, doi:10.1111/j.1600-0838.2010.01098.x), grip, foot precision and hold choice.</p>
</details>`;

const n1 = x => (Math.round(x * 10) / 10).toFixed(1);
const sideWord = x => x == null || Math.abs(x) < .3 ? '' : x < 0 ? 'to the left (as the camera sees it)' : 'to the right (as the camera sees it)';

// One sentence of plain numbers for the top of the card.
function headline(s) {
  const tl = 'a torso length is shoulder to hip, roughly half a metre';
  const stop = s.stops ? `You stopped ${s.stops} time${s.stops > 1 ? 's' : ''}, ${Math.round(s.climbSec * s.stopPct / 100)} s in all (${s.stopPct}% of the climb).` : 'You never stopped for a full second.';
  const wall = s.wall ? `${s.wall[0].toUpperCase() + s.wall.slice(1)} wall${s.wallAuto ? (s.wallSure ? ' (detected)' : ' (best guess)') : ''}. ` : '';
  if (s.camMoved) return `${wall}About ${s.climbSec} s tracked. The camera moved, so distances were not measured. ${stop}`;
  if (s.wall === 'roof') return `${wall}${s.climbSec} s of climbing. Your hips ended ${n1(s.moveBL ?? 0)} torso lengths from where they started (${tl}) and travelled ${n1(s.travelBL)}, which is ${n1(s.pathRatio)}× the straight line. ${stop}`;
  return `${wall}${s.climbSec} s of climbing. Your hips rose ${n1(s.riseBL)} torso lengths (${tl}) and travelled ${n1(s.travelBL)}, which is ${n1(s.pathRatio)}× the straight line. ${stop}`;
}

// What the camera did and did not see, when the video was not coachable.
export function failCard(res) {
  const why = (res.why || []).map(w => `<li>${esc(w)}</li>`).join('');
  const h = res.kind === 'camera' ? 'The camera moved' : res.kind === 'notclimb' ? "This doesn't look like a climb" : 'Not enough to coach';
  return `<div class="nocoach"><h4>${h}</h4><p>${res.kind === 'notclimb' ? "So I haven't coached it: coaching a video of something else would only give you made-up advice." : res.kind === 'camera' ? "So I haven't coached it: the numbers would describe the camera, not you." : 'So I cannot coach it yet.'} Here is what I measured:</p><ul>${why}</ul><p><b>Try again:</b> ${esc(res.tip || '')}</p></div>`;
}

// Each moment: what happened, the measured numbers, and what it means for your body.
export function momentText(m) {
  switch (m.key) {
    case 'start': return ['Start', 'Your feet leave their starting height here. Everything below is measured from this moment.'];
    case 'end': return ['Top / end', 'End of the tracked climb.'];
    case 'stop': {
      const t = `Stopped ${m.d.toFixed(1)} s, ${n1(m.ht ?? 0)} torso lengths up`;
      if (m.arms == null) return [t, 'Your arms were out of view, so I cannot say how you were holding on.'];
      const sd = m.over > OVER_NOTE ? ` Your weight also sat ${n1(m.over)} torso lengths outside your feet ${sideWord(m.side)}, so your hands were fighting a swing as well.` : '';
      return [t, (m.arms >= 150 ? `Elbows about ${Math.round(m.arms)}°: nearly straight, so your skeleton, not your muscles, was holding you. A cheap place to shake out.` : `Elbows at ${Math.round(m.arms)}° while you stood still: your arms, not your skeleton, were holding you up. Lab hangboard tests found bent arms raise elbow and shoulder load. Sink your hips to straighten them.`) + sd];
    }
    case 'slow': return [`Slow section, to ${mmss(m.last)}`, `${m.n} short pauses (${m.d.toFixed(0)} s still in total)${m.known ? `, arms straight on ${m.straight} of ${m.known}` : ''}. Usually reading or unsure feet: plan this part from the ground.`];
    case 'armpull': return ['Pulled up with the arms', `Between ${mmss(m.t)} and ${mmss(m.end ?? m.t)} your hips rose ${n1(m.rise ?? 0)} torso lengths. Your elbows bent ${Math.round(m.dE ?? 0)}° while your knees ${(m.dK ?? 0) >= 0 ? `straightened only ${Math.round(m.dK ?? 0)}°` : `bent ${Math.round(-(m.dK ?? 0))}° as well`}: that rise came from pulling, not standing. Stand up on the foot before the hand moves.`];
    case 'hipsoff': return [`Weight off your feet, ${m.d.toFixed(1)} s`, `Your centre of mass sat up to ${n1(m.gap ?? 0)} torso lengths outside your feet ${sideWord(m.side)}. Step a foot under it, or shift over the foot you stand on, before you reach.`];
    case 'crux': return [`Slowest, most winding section: ${mmss(m.t)} to ${mmss(m.end)}`, `${(m.end - m.t).toFixed(1)} s to rise ${n1(m.rise ?? 0)} torso lengths. Your hips travelled ${n1(m.l ?? 0)} to do it, ${n1(m.ratio ?? 0)}× the straight line. Often unclear beta or a hesitant foot: rehearse this part on its own.`];
    case 'clean': return [`Smoothest section: ${mmss(m.t)} to ${mmss(m.end)}`, `${(m.end - m.t).toFixed(1)} s, hips ${n1(m.ratio ?? 0)}× the straight line: nearly direct. Make the rest of the climb feel like this.`];
  }
  return ['', ''];
}
const OVER_NOTE = .15;
const thumbAt = (thumbs, t) => thumbs?.length ? thumbs.reduce((a, b) => Math.abs(b.s - t) < Math.abs(a.s - t) ? b : a).url : '';

// res: analysis from pose.js; s: saved summary; history: earlier tries of the SAME problem (newest first)
export function coach(res, s, history = [], problem = '') {
  if (res?.fail) return { head: res.kind === 'camera' ? 'The camera moved, so this try was not coached.' : res.kind === 'notclimb' ? "This doesn't look like a climb." : 'Not enough to coach.', lines: [], html: failCard(res) };
  if (!res || !s.climbSec) return { head: '', lines: [], html: '<p class="hint">Not enough to judge. Film the whole climb from behind, full body in view, for a few moves.</p>' };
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

  const lines = [];
  const add = (kind, title, text, drill) => lines.push({ kind, title, text, drill });
  if (s.pathRatio != null) {
    const pr = history.map(h => h.pathRatio).filter(x => x != null).slice(0, 5), avg = pr.length ? pr.reduce((a, b) => a + b, 0) / pr.length : null;
    const base = `Your hips travelled ${n1(s.travelBL)} torso lengths to climb ${n1(s.riseBL)}: ${n1(s.pathRatio)}× the straight line (1.0 would be perfectly direct).`;
    if (avg != null) { const d = s.pathRatio - avg; add(d < -.2 ? 'ok' : d > .2 ? 'fix' : 'info', `Path ${n1(s.pathRatio)}× the straight line`, `${base} Your last tries on this problem averaged ${n1(avg)}×: ${d < -.2 ? 'more direct now' : d > .2 ? 'more winding now' : 'about the same'}.`, d > .2 ? 'Point out every hold from the ground, then climb thinking only "hips to the next hold".' : ''); }
    else add('info', `Path ${n1(s.pathRatio)}× the straight line`, `${base} ${problem ? `This is the first saved try of "${problem}", so there is nothing to compare with yet.` : 'Name the problem below, and later tries will be compared with this one.'}`, '');
  }
  const many = s.stopPct >= 40 || s.longStop >= 6;
  if (!s.stops) add(s.camMoved ? 'info' : 'ok', 'No long stops', s.camMoved ? 'None while the camera was still. Stops while it moved could not be seen.' : `You kept moving for all ${s.climbSec} s.`, '');
  else add(many ? 'fix' : 'ok', `${s.stops} stop${s.stops > 1 ? 's' : ''}, ${Math.round(s.climbSec * s.stopPct / 100)} s still (${s.stopPct}%)`, `Longest ${s.longStop} s. ${many ? 'Long pauses mean you were reading, unsure or nervous; skilled climbers spend less time still.' : 'Short pauses: fine, and useful for reading the next move.'}`, many ? 'Plan rests from the ground, then do one "no stops" lap: 2 s max per hold.' : '');
  if (s.stopsKnown) { const g = s.straightStops / s.stopsKnown >= .6; add(g ? 'ok' : 'fix', `Straight arms on ${s.straightStops} of ${s.stopsKnown} stops`, g ? 'You rested hanging on your skeleton.' : 'You held bent arms while still, so your muscles were working during the pause.', g ? 'Use those pauses to shake out.' : 'Each pause: hips down, arms long, shake out one hand.'); }
  if (s.camMoved && s.straightArms != null) add('info', `Arms straight ${s.straightArms}% of the time`, 'Measured from joint angles, which a moving camera does not change. Compare it with your other tries: more time on straight arms usually means less arm effort.', '');
  const notes = [];
  if (s.wallAuto) notes.push(`Wall worked out from your body: your upper body leaned ${s.wallPitch >= 0 ? 'back' : 'in'} about ${Math.abs(s.wallPitch ?? 0)}° on average${s.wallSure ? '' : ' (a best guess: slab and overhang detection has not been checked on enough videos yet)'}. If it is wrong, tap the right wall and this try is checked again.`);
  if (s.wall === 'overhang' || s.wall === 'roof') notes.push(`Weight over feet is not judged on ${s.wall === 'roof' ? 'a roof' : 'an overhang'}: your body hangs out from your feet there by design.`);
  else if (s.overKnown >= 10 && s.overPct != null) { const g = s.overPct >= 60; add(g ? 'ok' : 'fix', `Weight over your feet ${s.overPct}% of the time`, g ? 'Your body weight stayed over your feet, so your legs could do the work.' : `Your body weight hung outside your feet${s.overRuns ? ` in ${s.overRuns} long stretch${s.overRuns > 1 ? 'es' : ''}` : ''}, so your arms had to hold the swing.`, g ? '' : 'Silent-feet drill: place each foot, then move your weight over it before you reach.'); }
  if (s.holdsKnown >= 20 && s.handMoves + s.footMoves >= 4) add('info', `${s.handMoves} hand moves, ${s.footMoves} foot moves`, `Counted when a hand or foot settled in a new place.${s.feetOffPct >= 20 ? ` Your feet were off the wall while your hands held on for ${s.feetOffPct}% of the climb.` : ''}`, '');
  if (s.wall === 'roof') notes.push('Legs vs arms is not judged on a roof: you travel sideways, so standing up on your legs cannot be measured from height.');
  else if (s.ups) { const g = s.legUps / s.ups >= .6; add(g ? 'ok' : 'fix', `Legs led ${s.legUps} of ${s.ups} upward moves`, g ? 'Your legs did the lifting.' : 'You pulled with your arms more than you pushed with your legs.', g ? '' : 'Quiet feet, push first: stand up on the foot before the hand goes.'); }

  if (s.camMoved) notes.unshift(`The camera moved in about ${s.camPct}% of the video, so the hip path, flow and balance were skipped. Only joint angles, and stops and moves made while the camera was still, were judged.`);

  // the short version: one verdict, a coloured dot per point, the one thing to try next
  const fixes = lines.filter(l => l.kind === 'fix'), goods = lines.filter(l => l.kind === 'ok');
  const word = !lines.some(l => l.kind !== 'info') ? (s.camMoved ? 'Camera moved: arm and leg angles only' : 'Not much to judge') : !fixes.length ? 'Clean climb' : fixes.length === 1 ? 'Good climb, one thing to work on' : goods.length >= fixes.length ? `Good base, ${fixes.length} things to work on` : `${fixes.length} things to work on`;
  const wallW = s.wall ? `${s.wall[0].toUpperCase() + s.wall.slice(1)} wall${s.wallAuto ? (s.wallSure ? '' : ' (best guess)') : ''}` : '';
  const meta = [wallW, `${s.climbSec} s`, s.stops ? `${s.stops} stop${s.stops > 1 ? 's' : ''}` : 'no long stops'].filter(Boolean).join(' · ');
  const next = fixes.find(l => l.drill);
  const RATE = { ok: 'Good', fix: 'Work on it', info: 'Note' };
  const dots = lines.filter(l => l.kind !== 'info').map(l => `<i class="${l.kind}"></i>`).join('');
  const html = `<div class="sum"><div class="dots" aria-hidden="true">${dots}</div><p class="word">${esc(word)}</p><p class="meta">${esc(meta)}</p>${next ? `<p class="next"><b>Next try:</b> ${esc(next.drill)}</p>` : ''}</div>
    <ul class="pts">${lines.map(l => `<li class="${l.kind}"><details><summary><span class="pill">${RATE[l.kind]}</span><span>${esc(l.title)}</span></summary><p>${esc(l.text)}</p>${l.drill ? `<p class="drill">${esc(l.drill)}</p>` : ''}</details></li>`).join('')}</ul>
    ${notes.length ? `<p class="hint">${notes.map(esc).join(' ')}</p>` : ''}`;
  const more = `<details class="more"><summary>Moment by moment (${ms.length})</summary><ul class="tl">${tl}</ul></details>${RESEARCH}`;
  return { head: `${word}. ${meta}.${next ? ' Next try: ' + next.drill : ''}`, numbers: headline(s), lines, html, more };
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
