// Your setup: where you train, what you have, how long you have, and whether you are new or back from a break.
// Also the level helper and the gentle start. Pure functions and words; app.js keeps the answers in db.me and draws the screen.
import { daysBetween } from './fingers.js';

export const STAGE = [['new', 'New to climbing'], ['back', 'Back after a break'], ['on', 'Climbing regularly']];
export const WHERE = [['gym', 'Climbing gym'], ['home', 'At home'], ['rock', 'Outdoors on rock']];
export const GEAR = [['bar', 'Pull-up bar'], ['board', 'Hangboard'], ['bands', 'Bands'], ['weights', 'Weights'], ['rings', 'Rings or dip bars'], ['wheel', 'Ab wheel']];
export const TIMES = [[10, '10 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 h']];
export const gearText = g => !g?.length ? 'just a floor' : g.map(k => GEAR.find(x => x[0] === k)?.[1].toLowerCase()).filter(Boolean).join(', ');

/* ---------- gentle start ---------- */
// Days without max hangs, and the first days without hard climbing days, counted from the day you gave the answer.
// The direction comes from the sources in GENTLE_RESEARCH; the exact lengths are Send's own.
export const GENTLE = { new: { all: 182, first: 28 }, back: { all: 56, first: 14 } };
// null, or { stage, first: still in the first weeks, until, firstUntil }
export function gentleOf(me, today, dayAdd) {
  const g = GENTLE[me.stage]; if (!g || !me.stageAt) return null;
  const n = daysBetween(me.stageAt, today); if (n < 0 || n >= g.all) return null;
  return { stage: me.stage, first: n < g.first, until: dayAdd(me.stageAt, g.all), firstUntil: dayAdd(me.stageAt, g.first) };
}
// why there are no max hangs for you now, or null. A hangboard only matters once you have told Send where you train.
export function noMaxWhy(gentle, me, fmtD) {
  if (gentle) return gentle.stage === 'new' ? `Climbing is enough for your fingers at first: muscles get stronger sooner than tendons. Max hangs open on ${fmtD(gentle.until)}.`
    : `After a break your muscles are ready before your tendons are. Max hangs open on ${fmtD(gentle.until)}.`;
  if (me.where?.length && !me.where.includes('gym') && !me.gear?.includes('board')) return 'You have no hangboard in Your setup, so let climbing do the work.';
  return null;
}
export const GENTLE_RESEARCH = `<details class="more research"><summary>Why a gentle start</summary>
<p><b>Tendons are slower than muscles.</b> Eight people trained one leg hold for three months, then stopped for three. Strength was up after two months, tendon stiffness only at the end of the third. After stopping, strength stayed for all three months while tendon stiffness was back where it began after two. This was the knee, not the fingers.
<small>Kubo et al. 2010, J Strength Cond Res, doi:10.1519/JSC.0b013e3181c865e2.</small></p>
<p><b>Hangboards and newer climbers.</b> Among men with under 6 years of climbing who already climbed 7a or harder, regular fingerboarding went with more finger pain and injury. In a survey of 745 climbers, fingerboard users also reported more injuries. Both are links, not proof of cause.
<small>Sjöman et al. 2023, Wilderness Environ Med, doi:10.1016/j.wem.2023.06.004 · den Hengst et al. 2026, BMJ Open Sport Exerc Med, doi:10.1136/bmjsem-2026-003239.</small></p>
<p><b>Send’s own choices.</b> No max hangs for 6 months if you are new, 8 weeks if you are back. No hard days for the first 4 or 2 weeks, then one a week. No study has tested these lengths. You can change your answer at any time.</p></details>`;

/* ---------- level helper ---------- */
// Three plain questions, easiest first. It stops at the first one that is not easy. The grades are Send's own guess:
// gyms grade differently, and your log takes over with your first sends.
export const LEVEL_Q = ['The easiest problems in the gym: big holds, a bit like a ladder.', 'An upright wall with smaller holds, where you have to balance or turn sideways.', 'A wall that leans over you, with holds that only fit your fingertips.'];
export const LEVEL_A = [[0, 'Not tried'], [1, 'Sometimes'], [2, 'Yes, most of them']];
// answers so far -> { ask: index of the next question } or { g: grade index }
export function levelOf(a) {
  for (let i = 0; i < 3; i++) { if (a[i] == null) return { ask: i }; if (a[i] < 2) return { g: [[0, 0], [1, 1], [2, 3]][i][a[i]] }; }
  return { g: 4 };
}
export function levelHtml(a, GR) {
  const r = levelOf(a);
  return r.g == null ? `<div class="lvl"><p class="lab">Can you get up these, as you climb now?</p><p>${LEVEL_Q[r.ask]}</p><div class="chips fit">${LEVEL_A.map(([v, l]) => `<button type="button" data-lv="${v}">${l}</button>`).join('')}</div></div>`
    : `<div class="lvl"><p><b>Start at ${GR[r.g]}.</b> It is a guess. Gyms grade differently, and Send follows your own sends as soon as you log some.</p><div class="row2"><button type="button" class="save" data-lvuse="${r.g}">Use ${GR[r.g]}</button><button type="button" class="ghost" data-lvagain>Ask me again</button></div></div>`;
}

/* ---------- the short start ---------- */
// one question at a time; gear is only asked if you train at home
export const steps = me => ['stage', 'g0', 'goal', 'n', 'where', ...(me.where?.includes('home') ? ['gear'] : []), 'time'];
export const STEP = {
  stage: ['Are you new to climbing?', 'If you are new, or back after a month or more off, Send starts gently.'],
  g0: ['Hardest grade you’ve sent lately', 'So your first days are neither too easy nor too hard.'],
  goal: ['Grade you’d love to send', ''],
  n: ['Climbing days a week', ''],
  where: ['Where do you train?', 'Pick all that fit.'],
  gear: ['What do you have at home?', 'Tick what you have. Nothing is fine too: a floor is enough.'],
  time: ['How long can a training session at home or off the wall be?', '']
};
export function beginHtml(k, i, n) {
  const [t, h] = STEP[k], many = k === 'where' || k === 'gear';
  return `<div class="hrow"><h2 id="sg-h" tabindex="-1">${t}</h2><small class="mut">${i + 1} of ${n}</small></div>${h ? `<p class="hint">${h}</p>` : ''}
  <div class="chips wrap ${k === 'g0' || k === 'goal' ? 'grades' : ''}" id="sg-opts"></div>${k === 'g0' ? '<button type="button" class="link" id="sg-help">I don’t know my grade</button><div id="sg-lvl"></div>' : ''}
  ${many ? '<button type="button" class="save" id="sg-next">Next</button>' : ''}
  <div class="sgnav">${i ? '<button type="button" class="link" id="sg-back">Back</button>' : ''}<button type="button" class="link" id="sg-skip">Skip this one</button><button type="button" class="link quiet" id="sg-all">Skip all</button></div>${i ? '' : '<button type="button" class="link quiet" id="sg-in">I already use Send: sign in</button>'}`;
}
