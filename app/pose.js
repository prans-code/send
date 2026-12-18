// Body tracking with Google MediaPipe Pose Landmarker, running on the phone.
const VER = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const $ = id => document.getElementById(id);
let lm = null, stream = null, raf = 0, rows = [], running = false, thumbs = [];

async function landmarker() {
  if (lm) return lm;
  $('m-st').textContent = 'Loading the body tracker (about 15 MB the first time)…';
  const { PoseLandmarker, FilesetResolver } = await import(`${LIB}/vision_bundle.mjs`);
  const fs = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
  lm = await PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1 });
  return lm;
}

const ang = (a, b, c) => { const x1 = a.x - b.x, y1 = a.y - b.y, x2 = c.x - b.x, y2 = c.y - b.y; return Math.acos(Math.max(-1, Math.min(1, (x1 * x2 + y1 * y2) / (Math.hypot(x1, y1) * Math.hypot(x2, y2) || 1)))) * 180 / Math.PI; };
const EDGES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
const J = { le: [11, 13, 15], re: [12, 14, 16], lh: [11, 23, 25], rh: [12, 24, 26], lk: [23, 25, 27], rk: [24, 26, 28] };

function frame(v, cv, t) {
  const cx = cv.getContext('2d');
  if (cv.width !== v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; }
  cx.drawImage(v, 0, 0, cv.width, cv.height);
  const r = lm.detectForVideo(v, t);
  const L = r.landmarks?.[0]; if (!L) { $('m-live-v').innerHTML = '<span>No body found: step back</span>'; return; }
  const P = i => ({ x: L[i].x * cv.width, y: L[i].y * cv.height }), vis = i => (L[i].visibility ?? 1) > .5;
  cx.lineWidth = Math.max(3, cv.width / 180); cx.strokeStyle = '#ffd84a'; cx.lineCap = 'round';
  for (const [a, b] of EDGES) if (vis(a) && vis(b)) { cx.beginPath(); cx.moveTo(P(a).x, P(a).y); cx.lineTo(P(b).x, P(b).y); cx.stroke(); }
  const row = { t };
  for (const [k, [a, b, c]] of Object.entries(J)) row[k] = vis(a) && vis(b) && vis(c) ? ang(P(a), P(b), P(c)) : null;
  // positions in pixels, for the movement analysis (coach.js)
  const mid = (a, b) => ({ x: (P(a).x + P(b).x) / 2, y: (P(a).y + P(b).y) / 2 });
  if (vis(23) && vis(24) && vis(11) && vis(12)) { row.hip = mid(23, 24); const sh = mid(11, 12); row.torso = Math.hypot(sh.x - row.hip.x, sh.y - row.hip.y); }
  const ak = [27, 28].filter(vis).map(i => P(i).y); row.ank = ak.length ? ak.reduce((a, b) => a + b, 0) / ak.length : null;
  // a small snapshot about once a second, for the timeline of key moments
  if (!thumbs.length || t - thumbs.at(-1).t >= 1000) { const c = document.createElement('canvas'), k = 320 / cv.width; c.width = 320; c.height = Math.round(cv.height * k); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); thumbs.push({ t, url: c.toDataURL('image/jpeg', .7) }); }
  rows.push(row);
  for (const k of ['le', 're']) if (row[k] != null) { const [, b] = J[k]; cx.fillStyle = row[k] > 155 ? '#3ddc84' : '#c8452e'; cx.beginPath(); cx.arc(P(b).x, P(b).y, cx.lineWidth * 2.2, 0, 7); cx.fill(); }
  const f = x => x == null ? '–' : Math.round(x) + '°';
  $('m-live-v').innerHTML = `<span>Elbows ${f(row.le)} / ${f(row.re)}</span><span>Hips ${f(row.lh)} / ${f(row.rh)}</span><span>Knees ${f(row.lk)} / ${f(row.rk)}</span>`;
}

function prep() { rows = []; thumbs = []; $('m-res').hidden = true; $('m-stage').hidden = false; $('m-ctl').hidden = false; }

export async function startLive() {
  stopAll(); prep();
  await landmarker();
  const v = $('m-vid'), cv = $('m-cv');
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  v.srcObject = stream; await v.play();
  $('m-st').textContent = 'Tracking live. Green elbow dot = straight arm. Tap Stop when done.';
  running = true; let last = -1;
  const loop = () => { if (!running) return; const t = performance.now(); if (v.currentTime !== last) { last = v.currentTime; frame(v, cv, t); } raf = requestAnimationFrame(loop); };
  loop();
}

export async function runVideo(file) {
  stopAll(); prep();
  await landmarker();
  const v = $('m-vid'), cv = $('m-cv');
  v.srcObject = null; v.src = URL.createObjectURL(file);
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('this video format cannot be read')); });
  const step = Math.max(1 / 15, v.duration / 300);
  running = true;
  for (let t = 0; t < v.duration && running; t += step) {
    await new Promise(r => { v.onseeked = r; v.currentTime = t; });
    frame(v, cv, Math.round(t * 1000) + 1);
    $('m-st').textContent = `Tracking video… ${Math.round(t / v.duration * 100)}%`;
  }
  if (running) finish();
}

export function finish() {
  running = false; cancelAnimationFrame(raf);
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  $('m-ctl').hidden = true; $('m-live-v').innerHTML = '';
  const good = rows.filter(r => Object.values(r).some((v, i) => i && v != null));
  if (!good.length) { $('m-st').textContent = 'No body was tracked. Film from further back with your whole body in view.'; return; }
  const pick = ks => good.flatMap(r => ks.map(k => r[k])).filter(x => x != null);
  const share = (a, th) => a.length ? Math.round(a.filter(x => x > th).length / a.length * 100) : 0;
  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null;
  const el = pick(['le', 're']), hp = pick(['lh', 'rh']), kn = pick(['lk', 'rk']);
  const s = { frames: good.length, straightArms: share(el, 155), openHips: share(hp, 150), elbowAvg: avg(el), hipAvg: avg(hp), kneeAvg: avg(kn) };
  const cv = $('m-cv'), res = analyse(rows);
  if (res) { Object.assign(s, res.save); drawPath(cv, res); }
  window.__poseSummary = s;
  window.dispatchEvent(new CustomEvent('send:coach', { detail: res }));
  const bar = (n, v, u) => `<div class="b"><span>${n}</span><div class="t"><i style="width:${u === '%' ? v : (v || 0) / 1.8}%"></i></div><span>${v ?? '–'}${u}</span></div>`;
  $('m-bars').innerHTML = bar('Straight arms', s.straightArms, '%') + bar('Open hips', s.openHips, '%') + bar('Elbow avg', s.elbowAvg, '°') + bar('Hip avg', s.hipAvg, '°') + bar('Knee avg', s.kneeAvg, '°');
  $('m-res').hidden = false; $('m-st').textContent = `Tracked ${good.length} frames.`;
}

export function stopAll() { running = false; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); stream = null; }

/* ---------- movement analysis ---------- */
// Measures that research on climbing movement uses (see coach.js for the sources), computed from 2-D landmarks.
const med = a => { const b = a.filter(x => x != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
const mean = a => { const b = a.filter(x => x != null); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
function hullPerimeter(pts) {
  const P = [...pts].sort((a, b) => a.x - b.x || a.y - b.y); if (P.length < 3) return 0;
  const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x), lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...P].reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)); let per = 0;
  for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; per += Math.hypot(b.x - a.x, b.y - a.y); }
  return per;
}
export const STILL = 0.2;      // hip speed below this many torso-lengths per second counts as "not moving"
export const MIN_STOP = 1.0;   // seconds; shorter pauses are part of a move
function analyse(all) {
  const R = all.filter(r => r.hip && r.torso > 0);
  if (R.length < 10) return null;
  const torso = med(R.map(r => r.torso));
  // climbing window: from feet leaving the start level to the last frame with feet up
  const base = med(R.slice(0, Math.min(8, R.length)).map(r => r.ank));
  const up = R.map(r => r.ank != null && base != null && base - r.ank > .25 * torso);
  const a = up.indexOf(true), b = up.lastIndexOf(true);
  const W = a >= 0 && b - a >= 6 ? R.slice(Math.max(0, a - 1), b + 2) : R;
  let H = W.map((r, i) => { const s = W.slice(Math.max(0, i - 1), i + 2); return { t: r.t / 1000, x: mean(s.map(q => q.hip.x)), y: mean(s.map(q => q.hip.y)), r }; });
  // drop the descent at the end (jumping or climbing down), when the hips fall more than a torso length
  let e = H.length - 1; while (e > 1 && H[e].y >= H[e - 1].y - .05 * torso) e--;
  if (H.at(-1).y - H[e].y > torso && e > 5) H = H.slice(0, e + 1);
  // a jump of more than 4 torso lengths per second is a tracking glitch or a fall: not part of the path
  H.forEach((h, i) => { h.gap = i > 0 && Math.hypot(h.x - H[i - 1].x, h.y - H[i - 1].y) / torso / Math.max(.02, h.t - H[i - 1].t) > 4; });
  const dur = H.at(-1).t - H[0].t; if (dur < 2) return null;
  // 1. fluency: geometric index of entropy of the hip path, log2(2L / c)
  let L = 0; for (let i = 1; i < H.length; i++) if (!H[i].gap) L += Math.hypot(H[i].x - H[i - 1].x, H[i].y - H[i - 1].y);
  const c = hullPerimeter(H), gie = c > torso * .5 ? Math.log2(2 * L / c) : null;
  // 2. stops: hip still for at least MIN_STOP seconds
  const still = H.map((h, i) => i > 0 && Math.hypot(h.x - H[i - 1].x, h.y - H[i - 1].y) / torso / Math.max(.02, h.t - H[i - 1].t) < STILL);
  const stops = []; let i0 = null;
  for (let i = 0; i <= H.length; i++) {
    if (i < H.length && still[i]) { if (i0 == null) i0 = i - 1; continue; }
    if (i0 != null) { const d = H[i - 1].t - H[i0].t; if (d >= MIN_STOP) stops.push({ a: i0, b: i - 1, d }); i0 = null; }
  }
  const stopTime = stops.reduce((s, x) => s + x.d, 0);
  // 3. arms while stopped: straight (hanging on the skeleton) or bent
  const elb = r => mean([r.le, r.re]), knee = r => mean([r.lk, r.rk]);
  const stopArms = stops.map(st => mean(H.slice(st.a, st.b + 1).map(h => elb(h.r))));
  const known = stopArms.filter(x => x != null), straightStops = known.filter(x => x >= 150).length;
  // 4. what drives the upward moves: knees extending (legs) or elbows bending (arms)
  const edges = [0, ...stops.flatMap(st => [st.a, st.b]), H.length - 1], ups = [];
  for (let k = 0; k < edges.length - 1; k++) {
    const s0 = edges[k], s1 = edges[k + 1]; if (s1 - s0 < 2) continue;
    const rise = (H[s0].y - H[s1].y) / torso; if (rise < .25) continue;
    const at = (i, f) => mean(H.slice(Math.max(0, i - 1), i + 2).map(h => f(h.r)));
    const dK = (at(s1, knee) ?? 0) - (at(s0, knee) ?? 0), dE = (at(s0, elb) ?? 0) - (at(s1, elb) ?? 0);
    ups.push({ legs: dK >= dE, dK, dE, rise });
  }
  const legUps = ups.filter(u => u.legs).length;
  // key moments, in video time
  const T0 = W[0].t / 1000, ts = h => h.r.t / 1000;
  const tort = (i, j) => { let l = 0; for (let k = i + 1; k <= j; k++) if (!H[k].gap) l += Math.hypot(H[k].x - H[k - 1].x, H[k].y - H[k - 1].y); const d = Math.hypot(H[j].x - H[i].x, H[j].y - H[i].y); return { l: l / torso, ratio: l / Math.max(d, torso * .3) }; };
  const segs = []; for (let k = 0; k < edges.length - 1; k++) { const a = edges[k], b = edges[k + 1]; if (b - a >= 3 && ts(H[b]) - ts(H[a]) >= 1) segs.push({ a, b, ...tort(a, b) }); }
  const moments = [{ t: ts(H[0]), kind: 'info', key: 'start' }];
  stops.forEach((st, k) => moments.push({ t: ts(H[st.a]), kind: stopArms[k] == null ? 'info' : stopArms[k] >= 150 ? 'ok' : 'fix', key: 'stop', d: st.d, arms: stopArms[k] }));
  let u = 0; for (let k = 0; k < edges.length - 1; k++) { const s0 = edges[k], s1 = edges[k + 1]; if (s1 - s0 < 2 || (H[s0].y - H[s1].y) / torso < .25) continue; const up = ups[u++]; if (up && !up.legs) moments.push({ t: ts(H[s0]), kind: 'fix', key: 'armpull' }); }
  const moving = segs.filter(x => x.l > .5);
  if (moving.length >= 2) {
    const worst = moving.reduce((a, b) => b.ratio > a.ratio ? b : a), best = moving.reduce((a, b) => b.ratio < a.ratio ? b : a);
    if (worst.ratio > 1.6) moments.push({ t: ts(H[worst.a]), end: ts(H[worst.b]), kind: 'fix', key: 'crux' });
    if (best !== worst && best.ratio < 1.4) moments.push({ t: ts(H[best.a]), end: ts(H[best.b]), kind: 'ok', key: 'clean' });
  }
  moments.push({ t: ts(H.at(-1)), kind: 'info', key: 'end' });
  moments.sort((a, b) => a.t - b.t);
  // one-line verdict: each third of the climb
  const third = k => { const t0 = H[0].t + dur * k / 3, t1 = t0 + dur / 3, idx = H.map((h, i) => i).filter(i => H[i].t >= t0 && H[i].t <= t1); if (idx.length < 3) return null;
    const st = stops.reduce((s, x) => s + Math.max(0, Math.min(t1, H[x.b].t) - Math.max(t0, H[x.a].t)), 0) / (t1 - t0), r = tort(idx[0], idx.at(-1)).ratio;
    return st > .45 ? 'hesitant' : r > 1.8 ? 'searching' : st < .15 && r < 1.4 ? 'flowing' : 'steady'; };
  const verdict = [third(0), third(1), third(2)];
  thumbs.forEach(x => x.s = x.t / 1000);
  const save = { climbSec: Math.round(dur), gie: gie == null ? null : Math.round(gie * 100) / 100, stops: stops.length, stopPct: Math.round(stopTime / dur * 100),
    longStop: stops.length ? Math.round(Math.max(...stops.map(x => x.d)) * 10) / 10 : 0, stopsKnown: known.length, straightStops, ups: ups.length, legUps,
    // compact hip path for comparing with a reference climber: [seconds from start, x, height] in torso lengths
    t0: Math.round(ts(H[0]) * 10) / 10, path: H.filter((h, i) => !h.gap && i % Math.max(1, Math.ceil(H.length / 90)) === 0 || i === H.length - 1)
      .map(h => [Math.round((h.t - H[0].t) * 10) / 10, Math.round((h.x - H[0].x) / torso * 100) / 100, Math.round((H[0].y - h.y) / torso * 100) / 100]),
    stopsAt: stops.map(x => [Math.round((H[x.a].t - H[0].t) * 10) / 10, Math.round(x.d * 10) / 10]) };
  return { save, H, stops, torso, moments, verdict, thumbs };
}
function drawPath(cv, res) {
  const cx = cv.getContext('2d'), { H, stops, torso } = res;
  cx.fillStyle = 'rgba(20,18,15,.45)'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.lineWidth = Math.max(3, cv.width / 220); cx.lineJoin = cx.lineCap = 'round'; cx.strokeStyle = '#f2b08f';
  cx.beginPath(); H.forEach((h, i) => i && !h.gap ? cx.lineTo(h.x, h.y) : cx.moveTo(h.x, h.y)); cx.stroke();
  for (const st of stops) { const h = H[Math.round((st.a + st.b) / 2)]; cx.beginPath(); cx.arc(h.x, h.y, torso * .08 * Math.sqrt(st.d), 0, 7); cx.strokeStyle = '#ffffff'; cx.lineWidth = Math.max(2, cv.width / 400); cx.stroke(); }
}
