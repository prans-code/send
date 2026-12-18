// Turns the movement analysis from pose.js into plain coaching: what went well, what to work on, a drill, and why.
// Every "why" names its source. Checked on PubMed, 19 December 2026. The cut-offs (e.g. 60%, 40%, 6 s) are this app's
// own rough guides for phone video: no study gives validated thresholds for 2-D video or for bouldering.
import { STILL, MIN_STOP } from './pose.js';

export const SRC = {
  gie: 'Seifert et al. 2015, Front Psychol, doi:10.3389/fpsyg.2015.01819; review: Orth et al. 2017, Front Psychol, doi:10.3389/fpsyg.2017.01744 (citing Cordier et al. 1993–94).',
  stops: 'Review of 42 studies: Orth, Davids & Seifert 2016, Sports Med, doi:10.1007/s40279-015-0417-5. Anxiety and slower climbing: Pijpers et al. 2005, doi:10.1080/02724980343000945.',
  arms: 'Hangboard study: Exel et al. 2023, Front Sports Act Living, doi:10.3389/fspor.2023.1251089. Rest and recovery: MacLeod et al. 2007, J Sports Sci, doi:10.1080/02640410600944550.',
  load: 'Quaine & Martin 1999, Gait Posture, doi:10.1016/s0966-6362(99)00024-7; steep walls: Noé et al. 2001, doi:10.1016/s0966-6362(00)00098-9.',
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const item = (kind, title, text, drill, why) => `<li class="${kind}"><i></i><div><b>${esc(title)}</b><p>${esc(text)}</p>${drill ? `<p class="drill">${esc(drill)}</p>` : ''}<small>${esc(why)}</small></div></li>`;

// history: earlier saved videos of the SAME problem (newest first). The flow score only compares within one problem.
export function coach(s, history = [], problem = '') {
  const out = [];
  // 1. Flow of the hip path (geometric index of entropy)
  if (s.gie != null) {
    const prev = history.map(h => h.gie).filter(x => x != null).slice(0, 5);
    const avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : null;
    const why = 'Why: a simpler, more direct hip path means a more fluent climb. In studies, skilled climbers scored lower, and scores fell with practice. It only compares tries on the same problem. ' + SRC.gie;
    if (avg == null) out.push(item('info', `Flow score ${s.gie.toFixed(2)}`, problem ? `First saved try of "${problem}": this is your baseline. Lower is smoother.` : 'Name the problem below to compare with your earlier tries on it. Lower is smoother.', 'Climb it a few more times, film again, and watch the score fall.', why));
    else {
      const d = s.gie - avg, better = d < -0.05, worse = d > 0.05;
      out.push(item(better ? 'ok' : worse ? 'fix' : 'info', `Flow score ${s.gie.toFixed(2)}`, better ? `Smoother than your last tries on this problem (average ${avg.toFixed(2)}).` : worse ? `Less direct than your last tries on this problem (average ${avg.toFixed(2)}): more side-to-side or back-and-forth hip movement.` : `About the same as your last tries (average ${avg.toFixed(2)}).`,
        worse ? 'Rehearse the sequence from the ground: point at each hand and foot hold in order. Then climb it thinking only "hips straight to the next hold".' : '', why));
    }
  }
  // 2. Stops on the wall
  if (s.climbSec) {
    const many = s.stopPct >= 40 || s.longStop >= 6;
    const why = `Why: across studies, more skilled climbers spend less time still, though some pauses (reading, shaking out) are useful. Anxious climbers move more slowly and hold on longer. ${SRC.stops} Here a stop means the hips stay nearly still for ${MIN_STOP} s or more.`;
    if (!s.stops) out.push(item('ok', 'No long stops', `You kept moving for the whole ${s.climbSec} s.`, '', why));
    else out.push(item(many ? 'fix' : 'ok', `${s.stops} stop${s.stops > 1 ? 's' : ''}, ${s.stopPct}% of the climb`, many ? `You were still for a lot of the climb (longest ${s.longStop} s). That often means you were unsure of the next move, or nervous.` : `Short pauses (longest ${s.longStop} s), so you kept the climb moving.`,
      many ? 'Plan your rest spots before you start. Then climb it once with no stops: at most 2 seconds on any hold, except the rests you planned.' : '', why));
  }
  // 3. Arms while stopped
  if (s.stopsKnown) {
    const share = s.straightStops / s.stopsKnown, good = share >= .6;
    out.push(item(good ? 'ok' : 'fix', `Straight arms on ${s.straightStops} of ${s.stopsKnown} stops`, good ? 'When you paused, you mostly hung on straight arms.' : 'When you paused, your arms were mostly bent.',
      good ? 'Use those pauses to shake out one hand at a time.' : 'At each pause, sink your hips and let your arms go straight, then shake out one hand at a time. Practise on an easy traverse.',
      'Why: in a hangboard study, bent-arm lock-offs raised elbow and shoulder load, while finger-muscle effort stayed about the same. Short rests that let blood back into the forearm were linked to better finger endurance. Whether straight arms save the forearms themselves has not been tested. ' + SRC.arms));
  }
  // 4. Legs or arms drive the upward moves
  if (s.ups) {
    const share = s.legUps / s.ups, good = share >= .6;
    out.push(item(good ? 'ok' : 'fix', `Legs led ${s.legUps} of ${s.ups} upward moves`, good ? 'Your knees straightened as your hips rose, so your legs did the lifting.' : 'Your hips mostly rose while your elbows bent: you pulled up with your arms more than you pushed with your legs.',
      good ? '' : 'Quiet feet, push first: on easy problems, place each foot silently, then stand up on it before your hand leaves for the next hold.',
      'Why: when a foot comes off, the load moves to your other holds, including your hands, and steep walls load the arms more. "Push with the legs" is standard coaching practice; this exact measure has not been tested in studies. ' + SRC.load));
  }
  if (!out.length) return '<li class="info"><i></i><div><b>Not enough to judge</b><p>Film the whole climb from behind, with your full body in view, for at least a few moves.</p></div></li>';
  return out.join('');
}
