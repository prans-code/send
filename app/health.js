// Reads workouts copied by the user's iPhone Shortcut (Actions app "Find Workout" -> one line per workout).
// Expected line: type ; start (ISO 8601) ; duration ; distance ; active energy ; average heart rate
// The reader is forgiving: separators ; | or tab, durations like "45 min", "0:45:12", "1 hr 5 min" or seconds,
// distances in km, m or mi. Unknown fields are left empty, never guessed.
// iPhone writes thousands with a comma ("3,290.86 secs", "5,079.587 m"): drop a comma that is followed by
// exactly three digits, so it is not read as a decimal comma.
const unk = s => String(s || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
const num0 = s => { const m = /-?\d+(?:[.,]\d+)?/.exec(s || ''); return m ? +m[0].replace(',', '.') : null; };
const num = s => num0(unk(s));
function minutes(s) {
  s = unk(s).trim().toLowerCase(); if (!s) return null;
  let m = /^(\d+):(\d{1,2})(?::(\d{1,2}))?$/.exec(s);
  if (m) return m[3] != null ? +m[1] * 60 + +m[2] + +m[3] / 60 : +m[1] + +m[2] / 60; // h:mm:ss or mm:ss
  const h = /(\d+(?:[.,]\d+)?)\s*(h|hr|hour)/.exec(s), mi = /(\d+(?:[.,]\d+)?)\s*(m(?!i|s)|min)/.exec(s), se = /(\d+(?:[.,]\d+)?)\s*(s|sec)/.exec(s);
  if (h || mi || se) return (h ? num(h[1]) * 60 : 0) + (mi ? num(mi[1]) : 0) + (se ? num(se[1]) / 60 : 0);
  const n = num(s); return n == null ? null : n > 600 ? n / 60 : n; // bare number: seconds if large, else minutes
}
function km(s) {
  s = unk(s).toLowerCase(); const n = num(s); if (n == null || n <= 0) return 0;
  if (/mi\b|mile/.test(s)) return n * 1.609344;
  if (/\bkm|kilomet/.test(s)) return n;
  if (/\bm\b|met(re|er)/.test(s) || n > 200) return n / 1000;
  return n;
}
function when(s) {
  s = String(s || '').trim().replace(/\s+at\s+/i, ' ');
  const d = new Date(s); return isNaN(d) ? null : d;
}
const pad = n => String(n).padStart(2, '0');
export function parseWorkouts(text) {
  const out = [], bad = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const f = line.split(/\s*[;|\t]\s*/);
    const d = when(f[1]), min = minutes(f[2]);
    if (!f[0] || !d || !min) { bad.push(line); continue; }
    const day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    out.push({ sport: f[0].replace(/^HKWorkoutActivityType/, '').slice(0, 40), start: day + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()), day,
      min: Math.round(min), km: Math.round(km(f[3]) * 10) / 10, kcal: Math.round(num(f[4]) || 0) || null, hr: Math.round(num(f[5]) || 0) || null });
  }
  return { items: out, bad };
}
