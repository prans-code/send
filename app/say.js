// Say it: turns a sentence into log entries. This file only reads the words; app.js saves them and shows what was heard, with Undo.
const NUM = { a: 1, an: 1, one: 1, once: 1, two: 2, twice: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2 };
const num = w => w == null ? null : /^\d/.test(w) ? parseFloat(w) : NUM[w] ?? null;
const W = '(\\d+|' + Object.keys(NUM).join('|') + ')';
const FAIL = /\b(fell|fall|falls|fail|failed|tried|tries|try|goes|attempts?|nearly|almost|didn.?t|not sent|no send)\b/;
const EAT = /\b(ate|eaten|eating|had|drank|breakfast|lunch|dinner|snack)\b/;
const TRAIN = [[/\bcore\b/, 'Core'], [/\bpull(ing|.?ups?)\b/, 'Pulling'], [/\bpush(ing|.?ups?)?\b/, 'Push / antagonist'], [/\bshoulders?\b/, 'Shoulders'], [/\b(legs?|stretch(ing|ed)?|yoga|mobility)\b/, 'Legs & mobility'], [/\b(run|ran|running|cycling|cardio)\b/, 'Cardio']];
const GO = [[/^progress$/, 'progress'], [/^settings?$/, 'set'], [/^(my )?(week|plan)$/, 'plan'], [/^(hang ?board|timer|hangs?|fingers)$/, 'hang'], [/^(film|video|move|camera)( me| a climb)?$/, 'move'], [/^(start|start climbing|climb|climbing)$/, 'start'], [/^food$/, 'food']];

export function hear(text, { max = 17, projects = [], food }) {
  let t = ' ' + text.toLowerCase().replace(/[’]/g, "'").replace(/(\d+\.\d+)\s*(?:h|hrs?|hours?)\b/g, (_, h) => Math.round(h * 60) + ' min').replace(/(\d+)\s*(?:h|hrs?|hours?)\s*(\d+)?\s*(?:min(?:ute)?s?)?\b/g, (_, h, m) => (+h * 60 + +(m || 0)) + ' min').replace(/\b(an|one) hour\b/g, '60 min').replace(/\btwo hours\b/g, '120 min') + ' ';
  const bare = t.trim().replace(/^(show|open|go to|see)( me)? (my )?/, '').replace(/[.!?]$/, ''), go = GO.find(([r]) => r.test(bare)); if (go) return { go: go[1] };
  const out = [], lost = [], feel = {}; let eating = false, failing = false;
  if (/\b(same as (usual|always)|as usual|all good|feel(ing)? (ok|okay|fine|normal))\b/.test(t)) { feel.usual = true; t = t.replace(/\b(i'?m |i )?(feel(ing)? )?(same as (usual|always)|as usual|all good|ok|okay|fine|normal)\b/, ' '); }
  for (let c of t.split(/[,.;\n!?]+(?!\d)|\b(?:and then|then|and|but|plus|with)\b/)) {
    c = c.trim(); if (!c) continue; const had = c; let hit = false;
    // how you feel
    const F = (k, v) => { feel[k] = Math.min(feel[k] ?? 9, v); hit = true; };
    if (/\b(slept|sleep)\b/.test(c)) F('sleep', /\b(bad|badly|poor|poorly|awful|terrible|little|not|didn't|barely|no)\b/.test(c) ? 2 : /\b(well|great|good|amazing)\b/.test(c) ? 5 : 3);
    if (/\bfingers?\b/.test(c) && /\b(hurts?|pain|painful|sore|ache|aching|achy|tight|stiff|tweaky|fine|good|fresh)\b/.test(c)) F('fingers', /\b(hurts?|pain|painful)\b/.test(c) ? 1 : /\b(fine|good|fresh)\b/.test(c) ? 5 : /\b(tight|stiff)\b/.test(c) ? 3 : 2);
    else if (/\b(sore|stiff|aching)\b/.test(c)) F('sore', 2);
    if (/\b(tired|exhausted|knackered|shattered|drained)\b/.test(c)) F('energy', 2); if (/\b(fresh|energetic|strong)\b/.test(c) && !/finger/.test(c)) { feel.energy = 5; hit = true; }
    if (/\b(stressed|anxious|down|low)\b/.test(c)) F('mood', 2);
    if (hit) continue;
    const mins = /(\d+)\s*min/.exec(c), tr = TRAIN.find(([r]) => r.test(c)), pj = projects.find(p => c.includes(p.name.toLowerCase())), gs = [...c.matchAll(new RegExp(`(?:\\b${W}\\s*(?:x|×|times)?\\s*)?\\bv\\s?(\\d+)s?\\b(?:\\s*(?:x|×)\\s*(\\d+))?`, 'g'))];
    const bad = FAIL.test(c);
    const counted = () => { const m = new RegExp(`\\b${W}\\s*(?:more\\s*)?(?:falls?|tries|try|goes|attempts?|times)\\b|\\b(once|twice)\\b`).exec(c); return m ? num(m[1] || m[2]) : null; };
    if (pj) { const sent = /\b(sent|topped|did|finished|flashed)\b/.test(c) && !bad; out.push({ k: 'proj', id: pj.id, name: pj.name, g: pj.grade, n: counted() || 1, sent }); eating = false; continue; }
    if (gs.length) { for (const m of gs) { const g = +m[2]; if (g > max) { lost.push('V' + m[2]); continue; } const n = Math.min(30, num(m[1]) || +m[3] || 1); out.push(bad ? { k: 'fell', g, n: counted() || n } : { k: 'sent', g, n, flash: /flash|first go/.test(c) }); } eating = false; failing = bad; if (mins) out.push({ k: 'min', min: +mins[1] }); continue; }
    if (tr) { out.push({ k: 'train', focus: tr[1], min: mins ? +mins[1] : 30, guess: !mins }); eating = false; continue; }
    if (mins && !EAT.test(c)) { out.push({ k: 'min', min: +mins[1] }); eating = false; continue; }
    if (/\b(climbed|climbing|bouldering|bouldered|session)\b/.test(c) && !EAT.test(c)) { out.push({ k: 'climb' }); continue; }
    if (EAT.test(c)) eating = true;
    const gr = /(\d+)\s*(?:g|grams?)\b/.exec(c); let q = c.replace(/(\d+)\s*(?:g|grams?)\b/, ' ').replace(EAT, ' ').replace(/\b(i|for|some|my|the|of|just|also|today|this morning|bowls?|plates?|cups?|pieces?|slices?)\b/g, ' ').trim(), n = 1;
    const m = new RegExp(`^${W}\\b\\s*`).exec(q); if (m) { n = num(m[1]); q = q.slice(m[0].length); }
    q = q.replace(/\s+/g, ' ').trim(); if (!q) { if (!EAT.test(had)) lost.push(had); continue; }
    const f = q.length > 2 && food?.(q); if (f) out.push({ k: 'food', q, f: f.f, g: gr ? +gr[1] : f.g * Math.min(10, n), guess: !gr }); else lost.push(had);
  }
  return { out, feel, lost };
}

/* Which food a word means. The word has to be what the food is called, not one of the things in it, so "eggs" is not
   "liver with eggs". Foods you have eaten before come first. used: foods you ate, most often first; search: the food search. */
const SAME = { dal: 'lentil', daal: 'lentil', doi: 'curd', yoghurt: 'yogurt' }, ODD = /dried|sandwich|rolls|powder|flour/i;
const stem = w => w.replace(/ies$/, 'y').replace(/(es|s)$/, ''), rx = w => w.replace(/[^a-z0-9]/g, '.');
export function pickFood(q, used, search) {
  const alt = q.split(' ').map(stem).filter(w => w.length > 1).map(w => [w, SAME[w]].filter(Boolean)); if (!alt.length) return null;
  const fits = f => { const n = f.en.toLowerCase(); return alt.every(a => a.some(w => new RegExp('\\b' + rx(w)).test(n))) && alt[0].some(w => new RegExp('^' + rx(w)).test(n)); };
  return used.find(f => f && fits(f)) || search(q).filter(f => f.per100 === false || fits(f)).sort((a, b) => ODD.test(a.en) - ODD.test(b.en))[0] || null;
}
