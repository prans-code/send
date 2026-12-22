// Food tables and food search. Pure functions: no screen code, so it can be tested with node.
//
// Two tables, both cited (see README.md):
//   FCTB  app/data/fctb.json  Food Composition Table for Bangladesh 2013 (codes like 01_0037), mostly raw ingredients.
//   USDA  app/data/usda.json  USDA FoodData Central, FNDDS 2021-2023 survey foods (codes 'U' + food code), foods as eaten:
//         cooked dishes such as beef curry, fried rice, pasta. Public domain (CC0 1.0).
// Search ranking, synonyms and grouping are the app's own rules; nutrient values come only from the tables.

export const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

// Turn both files into one list of {code, en, bn, kcal, protein, carb, fat, fibre, src, key, pg, pl, dish, tab}.
export function buildFoods(fctb, usda) {
  const out = [];
  for (const f of fctb || []) out.push({ ...f, src: 'FCTB 2013 ' + f.code, tab: 'Bangladesh table', key: norm(f.en + ' ' + f.bn) });
  if (usda?.foods) {
    const c = usda.cols, ix = n => c.indexOf(n);
    const [iC, iE, iK, iP, iCa, iF, iFi, iPg, iPl, iD] = ['code', 'en', 'kcal', 'protein', 'carb', 'fat', 'fibre', 'pg', 'pl', 'dish'].map(ix);
    for (const r of usda.foods) out.push({ code: r[iC], en: r[iE], bn: '', kcal: r[iK], protein: r[iP], carb: r[iCa], fat: r[iF], fibre: r[iFi],
      pg: r[iPg] || 0, pl: r[iPl] || '', dish: !!r[iD], src: 'USDA FNDDS 2021-23 ' + r[iC].slice(1), tab: 'USDA', key: norm(r[iE]) });
  }
  return out;
}

// Everyday names, mostly South Asian, that the tables spell differently. Each word maps to alternatives;
// an alternative matches when all its words are in the food's name.
const SYN = {
  bhat: ['rice cooked', 'rice boiled'], bhaat: ['rice cooked', 'rice boiled'], chawal: ['rice cooked', 'rice boiled'], chal: ['rice raw'],
  rice: ['bhat'], dal: ['lentil', 'dal'], daal: ['lentil', 'dal'], dahl: ['lentil', 'dal'], dhal: ['lentil', 'dal'], lentil: ['dal'], lentils: ['lentil', 'dal'],
  ruti: ['chappatti', 'roti', 'ruti'], roti: ['chappatti', 'ruti'], chapati: ['chappatti', 'ruti'], chapatti: ['chappatti', 'ruti'], chappati: ['chappatti', 'ruti'],
  porota: ['paratha', 'porota'], paratha: ['porota', 'paratha'], parotta: ['paratha', 'porota'],
  dim: ['egg'], anda: ['egg'], deem: ['egg'], murgi: ['chicken'], murgir: ['chicken'], murgh: ['chicken'], murg: ['chicken'],
  gorur: ['beef'], goru: ['beef'], gosht: ['beef', 'mutton', 'goat', 'lamb', 'meat'], mangsho: ['beef', 'chicken', 'mutton', 'goat', 'meat'], mangsaw: ['beef', 'chicken', 'meat'],
  khashi: ['goat', 'mutton'], khasi: ['goat', 'mutton'], mutton: ['goat', 'lamb', 'mutton'], goat: ['mutton'],
  mach: ['fish'], maach: ['fish'], machh: ['fish'], macher: ['fish'], ilish: ['hilsa', 'hilsha', 'ilish'], hilsa: ['hilsha', 'ilish'],
  doi: ['yogurt', 'doi'], dahi: ['yogurt', 'doi'], yoghurt: ['yogurt'], yogurt: ['doi'], dudh: ['milk'],
  aloo: ['potato'], alu: ['potato'], torkari: ['curry'], tarkari: ['curry'], sabzi: ['vegetable'], shobji: ['vegetable'], bhaji: ['fried'], bhaja: ['fried'],
  paneer: ['paneer'], panir: ['paneer'], chola: ['chickpea', 'chick pea', 'garbanzo'], chana: ['chickpea', 'chick pea', 'garbanzo'], chickpea: ['chick pea', 'garbanzo', 'chola'],
  cha: ['tea'], chai: ['tea'], kola: ['banana'], aam: ['mango'], chini: ['sugar'], khichuri: ['khichuri', 'rice lentils'], khichdi: ['khichuri', 'rice lentils'],
  pasta: ['spaghetti', 'macaroni', 'lasagna', 'ravioli', 'penne', 'noodles'], noodle: ['noodles'], biriyani: ['biryani'], biryani: ['biriyani'],
  kabab: ['kebab', 'kabob', 'kabab'], kebab: ['kabob', 'kabab'], kabob: ['kebab', 'kabab'], oats: ['oatmeal', 'oats'], oatmeal: ['oats'],
};
const SYN_T = Object.fromEntries(Object.entries(SYN).map(([k, v]) => [k, v.map(a => a.split(' '))]));

const RAWISH = /^(01_|02_|09_|10_|11_|U2|U3|U4|U5)/;   // grains, pulses, fish, meat, egg: usually eaten cooked
const toks = s => norm(s).split(' ').filter(Boolean);
const isWord = (t, w) => t === w || t === w + 's' || t === w + 'es';
const STOP = new Set(['with', 'and', 'or', 'of', 'in', 'without', 'salt', 'a', 'the']);
// Words of the English name that count as "extra" (more words = a more specific food, ranked a little lower).
const nameLen = en => toks(String(en || '').replace(/\([^)]*\)/g, ' ')).filter(t => !STOP.has(t)).length;

// q: what was typed. foods: buildFoods() list. opts: { mine: [{...dish, per100:false}], used: {code: times logged lately}, rawCodes: {code: cookedCode} }
export function searchFoods(q, foods, opts = {}) {
  q = norm(q); if (q.length < 2) return [];
  const words = q.split(' '), wantRaw = /\b(raw|chal|dried|dry)\b/.test(q), used = opts.used || {}, rawCodes = opts.rawCodes || {};
  const pool = [...(opts.mine || []).map(d => ({ ...d, en: d.name, bn: 'my dish', key: norm(d.name), per100: false })), ...foods];
  const score = f => {
    const kt = f._t || (f._t = f.key.split(' ')), bt = f._b || (f._b = toks(f.bn)); let s = 0;
    for (const w of words) {
      if (kt[0] === w || (kt[0] === w + 's')) s += 4;
      else if (kt.some(t => isWord(t, w))) s += bt.some(t => isWord(t, w)) ? 3.5 : 3;   // a local-name match counts a bit more
      else if (SYN_T[w]?.some(a => a.every(x => kt.some(t => isWord(t, x))))) s += 2.5;
      else if (w.length >= 3 && kt.some(t => t.startsWith(w))) s += 2;                     // still typing: "chick"
      else return -1;
    }
    if (f.bn === 'my dish') s += 3;
    if (f.dish) s += 0.5;
    if (/\b(cooked|boiled|bhat|curry)\b/.test(f.key)) s += 1.2;
    if (!wantRaw && /\braw\b/.test(f.key) && RAWISH.test(f.code || '')) s -= 2.5;
    if (!wantRaw && rawCodes[f.code]) s -= 3;
    if (/\b(baby|infant)\b/.test(f.key)) s -= 2;
    const n = used[f.code] || 0; if (n) s += Math.min(3, 1 + n * 0.5);
    return s - Math.max(0, (f._n ??= nameLen(f.en)) - words.length) * 0.35;
  };
  const ranked = pool.map(f => [score(f), f]).filter(x => x[0] >= 0).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  // Show variety: at most 3 foods per first name part ("Rice, ..." / "Beef, ..."), then fill up with the rest.
  const out = [], cnt = {}, later = [];
  for (const f of ranked) {
    if (out.length >= 12) break;
    const g = f.bn === 'my dish' ? '#' + f.id : (f.en || '').split(',')[0].toLowerCase();
    if ((cnt[g] = (cnt[g] || 0) + 1) > 3) later.push(f); else out.push(f);
  }
  for (const f of later) { if (out.length >= 12) break; out.push(f); }
  return out;
}
