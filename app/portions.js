// Portion fixes for meal photos, and learning from the grams you correct.
// Pure functions: no screen code. All nutrient numbers still come only from the food tables; this file only changes grams.
//
// What is the app's own rule (not a measured figure) is marked "app rule".

// Rice and lentils are never eaten raw, but the table lists raw grain next to the boiled form. A raw code with a
// photo-sized (cooked) weight would count about 3x the calories, so raw codes are swapped for the boiled form.
export const RAW_TO_COOKED = {
  '01_0012': '01_0037', '01_0013': '01_0037', '01_0014': '01_0037', '01_0015': '01_0037', '01_0016': '01_0037',
  '01_0017': '01_0037', '01_0018': '01_0037',                      // parboiled milled rice varieties -> BR-28 boiled
  '01_0020': '01_0038', '01_0021': '01_0039',                      // brown rice
  '01_0024': '01_0040', '01_0025': '01_0041',                      // white sunned rice
  '02_0008': '02_0015',                                            // dried lentil -> boiled lentil
};
export const isOil = code => /^13_/.test(code);                     // FCTB group 13: oils and fats
export const OIL_CAP = 20;                                          // app rule: grams of oil per photographed meal

// Apply the fixes to a photo result. items: [{name, parts:[{code, g}]}]. factors: from learnPortions().
// Each part keeps ai = the AI's own estimate (after the raw swap), used later for learning.
export function fixScan(items, factors = {}) {
  const notes = [];
  let swapped = 0;
  for (const d of items) for (const p of d.parts) {
    if (RAW_TO_COOKED[p.code]) { p.code = RAW_TO_COOKED[p.code]; swapped++; }
    p.ai = p.g;
    const f = factors[p.code]?.f;
    if (f && Math.abs(f - 1) >= 0.03) { p.g = Math.round(p.g * f); p.adj = f; }
  }
  // merge duplicates of the same code inside one dish (can happen after a swap)
  for (const d of items) {
    const by = new Map();
    for (const p of d.parts) { const o = by.get(p.code); if (o) { o.g += p.g; o.ai += p.ai; } else by.set(p.code, { ...p }); }
    d.parts = [...by.values()];
    d.eat = 1;
  }
  if (swapped) notes.push('Raw rice or lentils swapped for the cooked form.');
  const oil = items.flatMap(d => d.parts).filter(p => isOil(p.code)), oilG = oil.reduce((s, p) => s + p.g, 0);
  if (oilG > OIL_CAP) { const k = OIL_CAP / oilG; oil.forEach(p => { p.g = Math.round(p.g * k * 10) / 10; }); notes.push(`Oil cut from ${Math.round(oilG)} g to ${OIL_CAP} g for the meal; change it if you know it was more.`); }
  const adj = items.flatMap(d => d.parts).filter(p => p.adj);
  if (adj.length) notes.push('Some grams adjusted from your past corrections.');
  return notes;
}

// Learn how far you usually move the AI's grams for each food.
// recs: food records saved from photos, with parts [{code, g, ai}] and edited=true when you changed any number.
// Only meals you edited count, so accepting a guess without looking teaches nothing.
// Per food: geometric mean of g/ai, shrunk towards its food group, which is shrunk towards 1 (no change).
// Shrinkage weights n/(n+3) for a food and n/(n+5) for a group: app rule, so a few photos cannot swing it far.
export function learnPortions(recs, { today, dayAdd }) {
  const since = dayAdd(today, -120), pairs = [];
  for (const r of recs) {
    if (!r.edited || !r.parts || r.day < since) continue;
    for (const p of r.parts) if (p.ai > 0 && p.g > 0) pairs.push([p.code, Math.max(0.25, Math.min(4, p.g / p.ai))]);
  }
  const grp = c => c.slice(0, 2), sum = new Map(), gsum = new Map();
  const add = (m, k, v) => { const o = m.get(k) || { s: 0, n: 0 }; o.s += Math.log(v); o.n++; m.set(k, o); };
  for (const [c, r] of pairs) { add(sum, c, r); add(gsum, grp(c), r); }
  const clamp = v => Math.max(0.5, Math.min(1.5, v)), out = {};
  for (const [c, o] of sum) {
    const g = gsum.get(grp(c)), gl = (g.s / g.n) * (g.n / (g.n + 5));          // group log-factor, shrunk to 0
    const wl = o.n / (o.n + 3), l = wl * (o.s / o.n) + (1 - wl) * gl;
    out[c] = { f: clamp(Math.exp(l)), n: o.n };
  }
  return out;
}

// Plain facts for the screen: foods with 3+ corrections and a change of 5% or more.
export function portionFacts(factors, nameOf) {
  return Object.entries(factors).filter(([, v]) => v.n >= 3 && Math.abs(v.f - 1) >= 0.05)
    .sort((a, b) => b[1].n - a[1].n).slice(0, 6)
    .map(([c, v]) => `${nameOf(c)}: photo guesses now ${v.f < 1 ? 'reduced' : 'raised'} ${Math.round(Math.abs(v.f - 1) * 100)}% (from ${v.n} corrections)`);
}
