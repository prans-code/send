// Home sessions, built only from what you have and the time you give. Just a floor is enough for every session.
// The exercises are common ones, with plain instructions. Which ones come first, and the sets, reps and rests, are Send's own.

// name, session, what it needs ('' = floor; 'a|b' = either; 'a+b' = both), level 1 easy to 3 hard, sets, reps, sides, group, how.
// "(s)" in the name means the reps are seconds. Two exercises of the same group are not both picked early.
const E = [
  ['Pull-up', 'Pulling', 'bar|board', 2, 4, 5, 1, 'up', 'From a full hang until your chin is over the bar. Stop one or two before you fail.'],
  ['Slow lowering', 'Pulling', 'bar|board', 1, 3, 4, 1, 'up', 'Step or jump to the top of a pull-up, then take 5 seconds to come down.'],
  ['Band-assisted pull-up', 'Pulling', 'bar+bands', 1, 3, 6, 1, 'up', 'Loop the band over the bar and put a knee in it.'],
  ['Weighted pull-up', 'Pulling', 'bar+weights', 3, 4, 4, 1, 'up', 'Only once 8 plain pull-ups feel easy.'],
  ['Lock-off 90° (s)', 'Pulling', 'bar|board|rings', 2, 3, 5, 1, 'hold', 'Pull halfway up and hold still with your elbows bent at a right angle.'],
  ['Ring row', 'Pulling', 'rings', 1, 3, 8, 1, 'row', 'Lean back with straight arms, body stiff, and pull your chest to your hands.'],
  ['One-arm row', 'Pulling', 'weights', 1, 3, 10, 2, 'row', 'One hand on a chair, flat back. Pull the weight to your hip.'],
  ['Band row', 'Pulling', 'bands', 1, 3, 12, 1, 'row', 'Sit with legs out and the band round your feet. Pull your elbows back past your ribs.'],
  ['Front lever tuck (s)', 'Pulling', 'bar|rings', 3, 4, 8, 1, 'lever', 'Hang with straight arms, knees to chest, and lift until your back is level.'],
  ['Face-down pull', 'Pulling', '', 1, 3, 12, 1, 'back', 'Lie face down, arms past your head. Lift your chest a little and draw your elbows to your ribs, then reach out again.'],
  ['Swimmers', 'Pulling', '', 1, 3, 10, 1, 'back2', 'Lie face down. Sweep straight arms from past your head to your hips and back, hands off the floor.'],
  ['Back lift hold (s)', 'Pulling', '', 1, 3, 20, 1, 'back3', 'Lie face down and lift arms, chest and legs a little. Keep breathing.'],

  ['Push-up', 'Push / antagonist', '', 2, 3, 10, 1, 'push', 'Body in one line. Chest nearly to the floor. Stop two before you fail.'],
  ['Knee push-up', 'Push / antagonist', '', 1, 3, 10, 1, 'push', 'Knees on the floor, straight from knees to head.'],
  ['Dips', 'Push / antagonist', 'rings', 2, 3, 6, 1, 'dip', 'Lower until your upper arms are level, no deeper. Shoulders down.'],
  ['Overhead press', 'Push / antagonist', 'weights|bands', 1, 3, 8, 1, 'press', 'Stand tall and press straight up without leaning back. With a band, stand on it.'],
  ['Floor press', 'Push / antagonist', 'weights', 1, 3, 10, 1, 'push2', 'Lie on your back and press the weights up. Let your upper arms touch the floor each time.'],
  ['Pike push-up', 'Push / antagonist', '', 2, 3, 6, 1, 'press', 'Hips high like an upside-down V. Lower the top of your head towards the floor.'],
  ['Slow push-up', 'Push / antagonist', '', 2, 2, 6, 1, 'push2', 'Three seconds down, one second still, then up. On your knees if you need to.'],
  ['Reverse wrist curl', 'Push / antagonist', 'weights|bands', 1, 2, 15, 1, 'wrist', 'Forearm on your thigh, palm down. Lift the back of your hand slowly.'],
  ['Finger opening', 'Push / antagonist', '', 1, 2, 15, 2, 'wrist', 'Open your fingers against the light push of your other hand.'],
  ['Reverse plank (s)', 'Push / antagonist', '', 1, 3, 20, 1, 'rev', 'Sit, hands behind you, and lift your hips until your body is straight.'],

  ['Hollow hold (s)', 'Core', '', 2, 3, 25, 1, 'hollow', 'On your back, lower back pressed down, shoulders and straight legs just off the floor. Bend your knees to make it easier.'],
  ['Dead bug', 'Core', '', 1, 3, 8, 2, 'hollow', 'On your back, knees up. Lower the opposite arm and leg slowly, back flat on the floor.'],
  ['Hanging knee raise', 'Core', 'bar|board', 1, 3, 8, 1, 'raise', 'Hang still and bring your knees to your chest without swinging.'],
  ['Hanging leg raise', 'Core', 'bar', 3, 3, 6, 1, 'raise', 'As above, with straight legs up to level or higher.'],
  ['Ab wheel', 'Core', 'wheel', 2, 3, 8, 1, 'roll', 'From your knees. Roll out only as far as your back stays flat.'],
  ['Side plank (s)', 'Core', '', 1, 3, 25, 2, 'side', 'On your elbow, body in one line, top hip high.'],
  ['Plank with shoulder taps', 'Core', '', 1, 3, 12, 1, 'plank', 'Top of a push-up, feet wide. Touch each shoulder in turn without your hips swinging.'],
  ['Lying leg raise', 'Core', '', 2, 3, 10, 1, 'raise', 'On your back. Lower your legs slowly, and stop before your back lifts.'],

  ['Goblet squat', 'Legs & mobility', 'weights', 1, 3, 8, 1, 'squat', 'Hold the weight at your chest. Sit down between your heels.'],
  ['Squat', 'Legs & mobility', '', 1, 3, 15, 1, 'squat', 'Heels down, knees over your toes, as deep as is comfortable.'],
  ['Split squat', 'Legs & mobility', '', 1, 3, 8, 2, 'split', 'One foot well behind you. Drop the back knee towards the floor.'],
  ['Frog stretch (s)', 'Legs & mobility', '', 1, 2, 60, 1, 'hip', 'On hands and knees, knees wide. Ease your hips back.'],
  ['Pancake stretch (s)', 'Legs & mobility', '', 1, 2, 60, 1, 'hip2', 'Sit with legs wide and lean forward with a long back.'],
  ['One-leg hip bridge', 'Legs & mobility', '', 1, 3, 10, 2, 'bridge', 'On your back, one foot down. Push your hips up. Good for heel hooks.'],
  ['Pistol squat progression', 'Legs & mobility', '', 3, 3, 5, 2, 'split', 'Sit back to a chair on one leg, and stand up again.'],
  ['One-leg balance reach', 'Legs & mobility', '', 1, 2, 8, 2, 'bal', 'Stand on one leg, tip forward with a flat back and reach for the floor.'],

  ['Band external rotation', 'Shoulders', 'bands', 1, 3, 15, 2, 'rot', 'Elbow at your side, bent. Turn your hand outwards slowly.'],
  ['Band pull-apart', 'Shoulders', 'bands', 1, 3, 15, 1, 'rear', 'Arms straight in front. Pull the band apart until it touches your chest.'],
  ['Side-lying rotation', 'Shoulders', 'weights', 1, 3, 12, 2, 'rot', 'Lie on your side, elbow on your ribs. Lift a light weight from floor to level.'],
  ['Scapular pull-up', 'Shoulders', 'bar|board', 1, 3, 8, 1, 'scap', 'Hang with straight arms and pull only your shoulders down.'],
  ['Y-T-W raise', 'Shoulders', '', 1, 3, 10, 1, 'rear2', 'Lie face down. Lift your arms into a Y, then a T, then a W. That is one.'],
  ['Push-up plus', 'Shoulders', '', 1, 3, 10, 1, 'plus', 'At the top of a push-up, push the floor away until your upper back rounds. On your knees is fine.'],
  ['Wall slide', 'Shoulders', '', 1, 3, 10, 1, 'slide', 'Back and forearms on a wall. Slide your arms up and down without losing contact.'],
  ['Pike hold (s)', 'Shoulders', '', 1, 3, 20, 1, 'press', 'Hips high like an upside-down V, arms straight, ears between your arms.']
].map(([name, focus, needs, lv, sets, reps, sides, grp, how]) => ({ name, focus, needs, lv, sets, reps, sides, grp, how }));
export const EXERCISES = E;
export const howTo = name => E.find(x => x.name === name)?.how || '';
export const canDo = (x, gear) => !x.needs || x.needs.split('|').some(a => a.split('+').every(k => gear.includes(k)));

const secs = x => (/\(s\)/.test(x.name) ? x.reps : x.reps * 3.5) * x.sides + (x.focus === 'Pulling' && x.lv > 1 ? 90 : x.focus === 'Legs & mobility' && /stretch/.test(x.name) ? 20 : 45);
const FILL = { 'Pulling': ['Core', 'Shoulders'], 'Push / antagonist': ['Core', 'Legs & mobility'], 'Core': ['Legs & mobility', 'Shoulders'], 'Legs & mobility': ['Core', 'Shoulders'], 'Shoulders': ['Core', 'Legs & mobility'] };
export const warmMin = min => min <= 10 ? 1 : 3;

/* { rows: [[name, sets, reps, kg]], mins, note } for one session. easy: start with the easier version of each exercise.
   last: name -> the row you did last time, so your own reps and weight carry over */
export function buildHome({ focus, gear = [], min = 30, easy = false, last = {} }) {
  if (focus === 'Cardio') return { rows: [['Fast walk, run, bike or stairs (min)', 1, min, '']], mins: min, note: 'You should still be able to talk.' };
  const want = x => (easy ? x.lv * 1.2 : Math.abs(x.lv - 2)) - (x.needs ? .7 : 0), room = min - warmMin(min), pick = [];
  const time = () => pick.reduce((a, p) => a + p.n * secs(p.x), 0) / 60;
  const choose = list => {   // best fit first; a second exercise of a group already picked waits
    while (pick.length < 8) {
      const c = list.filter(x => !pick.some(p => p.x === x) && !(easy && x.lv === 3)).map((x, i) => [x, want(x) + i * .01 + (pick.some(p => p.x.grp === x.grp) ? 3 : 0)]).sort((a, b) => a[1] - b[1]);
      const hit = c.find(([x]) => time() + 2 * secs(x) / 60 <= room) || (!pick.length && c[0]); if (!hit) return;
      pick.push({ x: hit[0], n: 2 }); if (pick.length >= Math.ceil(min / 9) + 1) return;
    }
  };
  const grow = cap => { for (let on = true; on;) { on = false; for (const p of pick) if (p.n < Math.min(cap, p.x.sets + (cap > 3 ? 1 : 0)) && time() + secs(p.x) / 60 <= room) { p.n++; on = true; } } };
  choose(E.filter(x => x.focus === focus && canDo(x, gear))); grow(3);
  // time left over: more sets, then a little core, hips or shoulders
  grow(4); for (const f of FILL[focus] || []) if (room - time() >= 5) { const n = pick.length; const c = E.filter(x => x.focus === f && canDo(x, gear) && !(easy && x.lv === 3)).sort((a, b) => want(a) - want(b)).slice(0, 2); for (const x of c) if (pick.length < 8 && time() + 2 * secs(x) / 60 <= room) pick.push({ x, n: 2 }); if (pick.length > n) grow(3); }
  const rows = pick.map(({ x, n }) => { const l = last[x.name]; return [x.name, n, l?.[2] || x.reps, l?.[3] || '']; });
  const pull = focus === 'Pulling' && !gear.some(g => ['bar', 'board', 'rings', 'bands', 'weights'].includes(g));
  return { rows, mins: Math.round(time() + warmMin(min)), note: pull ? 'Without a bar, bands or weights this works your upper back, not your pulling strength. Climbing covers that.' : '' };
}
