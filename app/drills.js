// Technique drills for easy days, one picked for you. These come from coaches, not from trials: no study has tested them one by one.
// Collected from Alex Beale's list on 99Boulders (26 October 2020) and rewritten; the matching to your own numbers is Send's.
// id, name, how to do it, what it trains, tags used to pick it
export const DRILLS = [
  ['silent', 'Silent feet', 'Place every foot without a sound. If you hear it, take it off and place it again.', 'Precise feet', ['feet', 'slab', 'vert']],
  ['stare', 'Look until it lands', 'Keep your eyes on each foothold until your toe is on it and weighted. Only then look up.', 'Precise feet', ['feet', 'slab', 'crimp']],
  ['glue', 'Glued feet', 'Once a foot is on, it may turn but not move. One placement per hold, so choose well.', 'Planning feet', ['feet', 'flow', 'vert']],
  ['straight', 'Straight arms', 'Bend an elbow only while you are moving. Between moves, hang from a straight arm and shift your hips.', 'Saving your forearms', ['arms', 'over', 'jug', 'roof']],
  ['hips', 'Hip to the wall', 'Before every reach, turn the hip on that side into the wall and reach from there.', 'Reach on steep walls', ['arms', 'over', 'roof', 'pinch']],
  ['down', 'Climb it back down', 'Top an easy problem, then reverse it move by move.', 'Control and memory', ['flow', 'jug', 'vert']],
  ['nostop', 'No stops', 'Pick one you know well. Read it, then climb without pausing between holds. Repeat it three times, a bit smoother each time.', 'Flow', ['flow', 'over', 'roof']],
  ['pause', 'Hover', 'Hold each hand still just over the next hold for two seconds before you take it.', 'Balance and body tension', ['tension', 'slab', 'roof', 'sloper']],
  ['nohands', 'No-hands slab', 'On an easy slab with big feet, climb with your palms flat on the wall and don’t pull on anything.', 'Trusting your feet', ['slab', 'feet', 'sloper']],
  ['fist', 'Closed fists', 'On a slab with big holds, climb with your hands in fists. You can press and hook but not grip.', 'Weight on your feet', ['slab', 'sloper', 'feet']],
  ['three', 'Three ways', 'Climb one easy problem three times with a different sequence each time. Then say which cost least, and why.', 'Reading problems', ['read', 'pocket', 'pinch', 'crimp']]
].map(([id, name, how, trains, tags]) => ({ id, name, how, trains, tags }));

// pick one: what your last filmed climb showed counts most, then the wall or hold you do worst on, then whatever you did longest ago
export function pickDrill({ weak = null, move = null, done = [], day = '', skip = 0, dull = [] }) {   // dull: drills you keep skipping, offered last
  const want = [];
  if (move) {
    if (move.stopsKnown >= 3 && move.straightStops / move.stopsKnown < .5) want.push(['arms', `In your last filmed climb your arms were straight in ${move.straightStops} of ${move.stopsKnown} pauses.`]);
    if (move.waitPct > 35) want.push(['flow', `In your last filmed climb you paused on bent arms for ${move.waitPct}% of the time.`]);
    if (move.overKnown && move.overPct != null && move.overPct < 50) want.push(['feet', `In your last filmed climb you were balanced over your feet ${Math.round(move.overPct)}% of the time.`]);
  }
  if (weak) want.push([weak, null]);
  const last = id => done.filter(x => x.id === id).map(x => x.d).sort().at(-1) || '', jitter = d => [...(day + d.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 997;
  const list = DRILLS.map(d => { let s = jitter(d) * .8, why = null; want.forEach(([t, w], i) => { if (d.tags.includes(t)) { s += 3 - i * .7; why ??= [t, w]; } }); if (dull.includes(d.id)) s -= 6; if (last(d.id)) s -= last(d.id) === day ? 0 : 2.2; return { d, s, why }; }).sort((a, b) => b.s - a.s);
  const x = list[skip % list.length]; return { ...x.d, why: x.why };
}
