// Body tracking with Google MediaPipe Pose Landmarker, running on the phone.
// v2 (20 Dec 2026): bigger model (full live, heavy for uploaded video), One Euro smoothing, steadier hips,
// a "hips over feet" green/red cue, and an annotated replay video you can save.
const VER = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = k => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${k}/float16/1/pose_landmarker_${k}.task`;
const $ = id => document.getElementById(id);
const lms = {};              // landmarkers by model size, made once
let stream = null, raf = 0, rows = [], running = false, thumbs = [], rec = null, recChunks = [], srcBlob = null, srcIsFile = false, t0 = 0, detBase = 0, detLast = 0, filt = {}, cur = null;

// What the first use still has to download, in MB, rounded: the two models (30.7 and 9.4 MB) and the engine that runs them
// (about 3 MB packed). A video needs both models, the live camera only the smaller one. 0 = already on this phone.
const MB = { heavy: 30.7, full: 9.4, engine: 3 };
// The box sw.js keeps the libraries in. It is not emptied when Send updates. Move saves its own files there and waits until they are
// in: sw.js alone can miss them, on the very first opening (it is not running yet) or when the phone stops it before a big file is written.
const BOX = 'send-libs-1', boxed = async u => { try { return await (await caches.open(BOX)).match(u, { ignoreVary: true }); } catch { return null; } };
async function keep(u) {
  const hit = await boxed(u); if (hit) return hit;
  const r = await fetch(u); if (!r.ok) throw new Error('the body tracker could not be downloaded');
  const b = await r.blob(), copy = () => new Response(b, { headers: { 'content-type': r.headers.get('content-type') || b.type } });
  try { if (!await boxed(u)) await (await caches.open(BOX)).put(u, copy()); } catch { }   // no room: Move still works, and downloads it again next time
  return copy();
}
async function missing(kinds) {
  const engine = await boxed(`${LIB}/wasm/vision_wasm_internal.wasm`) || await boxed(`${LIB}/wasm/vision_wasm_nosimd_internal.wasm`);
  let mb = engine ? 0 : MB.engine; for (const k of kinds) if (!await boxed(MODEL(k))) mb += MB[k];
  return Math.round(mb);
}
export const toDownload = async () => ({ live: await missing(['full']), video: await missing(['full', 'heavy']) });
// "full" is about 3 points of accuracy-score better than lite on Google's benchmark and still real-time on a phone; "heavy" is best but too slow live, fine for a saved video.
async function landmarker(kind) {
  if (lms[kind]) return lms[kind];
  const mb = await missing([kind]); $('m-st').textContent = mb ? `Downloading the body tracker, about ${mb} MB. It is then saved on this phone…` : 'Starting the body tracker…';
  await keep(`${LIB}/vision_bundle.mjs`);
  const { PoseLandmarker, FilesetResolver } = await import(`${LIB}/vision_bundle.mjs`);
  const fs = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
  await Promise.all([keep(fs.wasmLoaderPath), keep(fs.wasmBinaryPath)]);
  const model = new Uint8Array(await (await keep(MODEL(kind))).arrayBuffer());
  const mk = delegate => PoseLandmarker.createFromOptions(fs, {
    baseOptions: { modelAssetBuffer: model, delegate }, runningMode: 'VIDEO', numPoses: 1,
    // lower than the 0.5 default, so the tracker keeps hold of you in cramped climbing poses instead of dropping out
    minPoseDetectionConfidence: .4, minPosePresenceConfidence: .4, minTrackingConfidence: .4
  });
  try { lms[kind] = await mk('GPU'); } catch (e) { lms[kind] = await mk('CPU'); }
  return lms[kind];
}

/* ---------- smoothing: One Euro filter (Casiez et al. 2012) ---------- */
// Steady when you hold still, quick when you move. Applied to every landmark; min cutoff 1.5 Hz, beta 4 (this app's own tuning).
class OneEuro {
  constructor(minC = 1.5, beta = 4, dc = 1) { Object.assign(this, { minC, beta, dc, x: null, dx: 0, t: null }); }
  static a(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  f(v, t) {
    if (this.x == null || t <= this.t) { this.x = v; this.t = t; return v; }
    const dt = Math.max(.001, t - this.t), dv = (v - this.x) / dt;
    this.dx += OneEuro.a(this.dc, dt) * (dv - this.dx);
    this.x += OneEuro.a(this.minC + this.beta * Math.abs(this.dx), dt) * (v - this.x); this.t = t;
    return this.x;
  }
}
const smooth = (i, p, t) => { const f = filt[i] ||= [new OneEuro(), new OneEuro()]; return { x: f[0].f(p.x, t), y: f[1].f(p.y, t), v: p.visibility ?? 1 }; };

/* ---------- geometry ---------- */
const ang = (a, b, c) => { const x1 = a.x - b.x, y1 = a.y - b.y, x2 = c.x - b.x, y2 = c.y - b.y; return Math.acos(Math.max(-1, Math.min(1, (x1 * x2 + y1 * y2) / (Math.hypot(x1, y1) * Math.hypot(x2, y2) || 1)))) * 180 / Math.PI; };
const EDGES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
const J = { le: [11, 13, 15], re: [12, 14, 16], lh: [11, 23, 25], rh: [12, 24, 26], lk: [23, 25, 27], rk: [24, 26, 28] };
const IDX = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const LIMBS = [15, 16, 27, 28];   // hands (wrists) and feet (ankles): the points that can be on a hold
const VIS = .5, HVIS = .3;     // hips get a lower bar: they are the point most often half-hidden by the arms or the wall
export const OVER = .15;       // weight counts as "over the feet" when the centre of mass is no more than this many torso lengths outside the standing feet, sideways (this app's own rule)
const UNDER = .35;                   // a foot must be this many torso lengths below the hips to count as one you stand on (this app's own rule)
const STILL_LIMB = .15, WIN = 500;  // a hand or foot that moves less than this many torso lengths in 0.5 s is taken to be on a hold (this app's own rule)
import { makeWho, body } from './who.js';
import { makeStab, grab, CUT, compose, apply as applyT, invert as invT, scaleOf } from './stab.js';
const GREEN = '#3ddc84', RED = '#c8452e', YEL = '#ffd84a';

/* ---------- wall angle ---------- */
// Set by the Move screen before or after a try. Changes which cues apply:
// slab and vertical: "weight over feet" is judged; overhang and roof: it is not (hanging out from the feet is normal there);
// roof: the climb check and the path look for travel in any direction, not height gained.
// 'auto' (the default) guesses the wall from how your body leans; the buttons override it.
export let WALL = 'auto';
export const STEEP = w => w === 'overhang' || w === 'roof';
export function setWall(w) { WALL = ['auto', 'slab', 'vertical', 'overhang', 'roof'].includes(w) ? w : 'auto'; }
// Wall guess from body lean. pitch: how far the torso tips back towards the camera, from MediaPipe's 3-D points
// (0 = upright, + = shoulders closer to the camera than the hips, as when hanging under steep rock; - = leaning in, as on a slab).
// tilt: angle of the torso from upright in the picture (a roof filmed from the side shows the body near horizontal).
// Checked on 3 Commons videos (22 Dec 2026, heavy model over every frame): two near-vertical walls had median pitch -1 and -3 degrees and
// tilt 12-27; a roof had pitch 16 and tilt 41. The roof rule needs both a back lean and a tilted torso. Tuned on ONE roof video; the slab and overhang cut-offs are this app's own guesses, not yet checked on video.
export function guessWall(rs) {
  const p = rs.map(r => r.pitch).filter(x => x != null).sort((a, b) => a - b), t = rs.map(r => r.tilt).filter(x => x != null).sort((a, b) => a - b);
  if (p.length < 15) return null;
  const pm = p[p.length >> 1], tm = t.length ? t[t.length >> 1] : 0;
  // leaning towards the wall comes first: on an easy slab people crouch forward so far that the tilt alone looks like a roof
  const wall = pm <= -9 ? 'slab' : (pm >= 15 && tm >= 35) || pm >= 25 || tm >= 50 ? 'roof' : pm >= 12 ? 'overhang' : 'vertical'; // 12, not 9: one World Cup boulder measured 1 to 11 degrees from four clips
  const sure = wall === 'roof' ? ((pm >= 20 && tm >= 40) || tm >= 55) : wall === 'vertical' ? Math.abs(pm) <= 5 && tm < 35 : false;
  return { wall, sure, pitch: Math.round(pm), tilt: Math.round(tm), n: p.length };
}
let effCache = { n: -1, w: 'vertical' };
export function effWall() {   // the wall in use right now: the button, or the running guess from the last few seconds
  if (WALL !== 'auto') return WALL;
  if (rows.length - effCache.n >= 15 || rows.length < effCache.n) effCache = { n: rows.length, w: guessWall(rows.slice(-90))?.wall || 'vertical' };
  return effCache.w;
}

function lean(row, P, W) {
  const ok = i => (P(i).v ?? 1) > VIS; if (!(ok(11) && ok(12) && ok(23) && ok(24))) return;
  const sx = (P(11).x + P(12).x) / 2, sy = (P(11).y + P(12).y) / 2, hx = (P(23).x + P(24).x) / 2, hy = (P(23).y + P(24).y) / 2;
  const tl = Math.hypot(sx - hx, sy - hy); if (tl > 0) row.sw = Math.abs(P(11).x - P(12).x) / tl;
  row.tilt = Math.round(Math.abs(Math.atan2(sx - hx, hy - sy)) * 180 / Math.PI);
  if (W) { const m = (a, b, k) => (W[a][k] + W[b][k]) / 2, vy = m(11, 12, 'y') - m(23, 24, 'y'), vz = m(11, 12, 'z') - m(23, 24, 'z'), vx = m(11, 12, 'x') - m(23, 24, 'x'); row.pitch = Math.round(Math.asin(Math.max(-1, Math.min(1, -vz / (Math.hypot(vx, vy, vz) || 1)))) * 180 / Math.PI); }
}

/* ---------- camera motion: follow it instead of refusing the video ---------- */
// Positions are measured in the picture, so a panning, zooming or cut video moves "you" even when you are still.
// stab.js lines up each frame's background with the earlier frames, so every position can be expressed in "wall coordinates"
// (the first frame's picture). Angles do not change under that line-up; positions, the hip path, stops, holds and balance use wall coordinates.
// row.cam (moved in the last 0.5 s, for the record) is 1 when the camera view shifted by 2%+ of the width or zoomed 3%+ (this app's own cut-offs).
let stab = null, camRing = [];
const toV = (T, k) => [T[0], T[1], T[2] / k, T[3] / k], toG = (M, k) => [M[0], M[1], M[2] * k, M[3] * k];
function camStep(v, raw, t, W, H) {
  stab ||= makeStab();
  const G = grab(v, W, H); let box = null;
  if (raw) { const xs = raw.map(p => p.x), ys = raw.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = (x1 - x0) * .25 + .03, my = (y1 - y0) * .15 + .03;
    box = [(x0 - mx) * W * G.k, (x1 + mx) * W * G.k, (y0 - my) * H * G.k, (y1 + my) * H * G.k]; }
  const r = stab.step(G.g, G.w, G.h, box), M = toV(r.T, G.k); camStep.box = box && box.map(x => Math.round(x / G.k));
  camRing.push({ t, M }); while (camRing.length > 2 && t - camRing[1].t >= 500) camRing.shift();
  const o = camRing[0]; let moved = null;
  if (r.brk) moved = 1;
  else if (o.M !== M && t - o.t >= 300) { const a = applyT(o.M, W / 2, H / 2), b = applyT(M, W / 2, H / 2); moved = Math.hypot(a.x - b.x, a.y - b.y) / W > .02 || Math.abs(scaleOf(M) / scaleOf(o.M) - 1) > .03 ? 1 : 0; }
  return { M, k: G.k, how: r.how, res: r.res, brk: r.brk, moved };
}

// Centre of mass from the standard adult segment proportions (de Leva 1996, after Zatsiorsky): mass share of body weight and
// where the segment's centre sits, as a fraction of its length from the near end. Hidden segments are left out and the rest re-weighted.
// Head, trunk, thigh and shank values checked against published tables; the arm values and the merged hand and foot values are approximate.
const SEG = [[11, 13, 2.71, .577], [12, 14, 2.71, .577], [13, 15, 2.23, .76], [14, 16, 2.23, .76], [23, 25, 14.16, .41], [24, 26, 14.16, .41], [25, 27, 5.7, .6], [26, 28, 5.7, .6]];
function centreOfMass(P, ok, row) {
  if (!row.sh || !row.hip) return null;
  let m = 43.46, x = row.sh.x + (row.hip.x - row.sh.x) * .45, y = row.sh.y + (row.hip.y - row.sh.y) * .45; x *= m; y *= m;
  if (ok(0)) { const w = 6.94; x += P(0).x * w; y += P(0).y * w; m += w; }
  for (const [a, b, w, f] of SEG) if (ok(a) && ok(b)) { x += (P(a).x + (P(b).x - P(a).x) * f) * w; y += (P(a).y + (P(b).y - P(a).y) * f) * w; m += w; }
  return m > 60 ? { x: x / m, y: y / m } : null;
}

// everything measured from one frame. P(i) -> {x, y, v} in pixels.
function measure(P) {
  const ok = i => (P(i).v ?? 1) > ((i === 23 || i === 24) ? HVIS : VIS);
  const row = {};
  for (const [k, [a, b, c]] of Object.entries(J)) row[k] = ok(a) && ok(b) && ok(c) ? ang(P(a), P(b), P(c)) : null;
  const mid = (a, b) => ({ x: (P(a).x + P(b).x) / 2, y: (P(a).y + P(b).y) / 2 });
  if (ok(11) && ok(12)) {
    const sh = mid(11, 12); let hip = null;
    if (ok(23) && ok(24)) hip = mid(23, 24);
    else if (ok(23) || ok(24)) { // one hip hidden: the pelvis centre sits about 0.75 of the half-shoulder-width in from the visible hip
      const i = ok(23) ? 23 : 24, s = i === 23 ? 11 : 12; hip = { x: P(i).x + (sh.x - P(s).x) * .75, y: P(i).y + (sh.y - P(s).y) * .75, est: true };
    }
    if (hip) { row.hip = hip; row.torso = Math.hypot(sh.x - hip.x, sh.y - hip.y); row.sh = sh; }
  }
  const ak = [27, 28].filter(ok); row.ank = ak.length ? ak.reduce((s, i) => s + P(i).y, 0) / ak.length : null;
  row.com = centreOfMass(P, ok, row);
  row.q = Math.round(IDX.reduce((s, i) => s + Math.min(1, P(i).v ?? 1), 0) / IDX.length * 100);
  return row;
}

// draws the skeleton and the green/red cues. L(i) -> {x, y, v}
function overlay(cx, W, H, L, row, o = {}) {
  const ok = i => (L(i).v ?? 1) > ((i === 23 || i === 24) ? HVIS : VIS);
  const lw = Math.max(3, W / 180); cx.lineWidth = lw; cx.lineCap = 'round'; cx.strokeStyle = YEL;
  if (o.skel !== false) for (const [a, b] of EDGES) if (ok(a) && ok(b)) { cx.beginPath(); cx.moveTo(L(a).x, L(a).y); cx.lineTo(L(b).x, L(b).y); cx.stroke(); }
  const dot = (p, col, r = 2.2) => { cx.fillStyle = col; cx.beginPath(); cx.arc(p.x, p.y, lw * r, 0, 7); cx.fill(); };
  if (o.skel !== false) for (const k of ['le', 're']) if (row[k] != null) dot(L(J[k][1]), row[k] > 155 ? GREEN : RED);
  if (o.cues === false) return;
  for (const i of LIMBS) if (row.con?.[i] && ok(i)) { cx.strokeStyle = '#fff'; cx.lineWidth = lw * .9; cx.beginPath(); cx.arc(L(i).x, L(i).y, lw * 3.2, 0, 7); cx.stroke(); } // on a hold
  if (row.hip) { cx.fillStyle = YEL; cx.beginPath(); cx.arc(row.hip.x, row.hip.y, lw * 1.4, 0, 7); cx.fill(); }
  if (row.com) {
    const good = row.over == null || STEEP(effWall()) ? null : row.over <= OVER, col = good == null ? YEL : good ? GREEN : RED, fy = row.ank ?? row.com.y;
    if (row.sp) { // the standing base: from the outer foot to the other, at foot level
      cx.save(); cx.strokeStyle = col; cx.lineCap = 'round'; cx.lineWidth = lw * 1.8; cx.beginPath(); cx.moveTo(row.sp[0], fy); cx.lineTo(row.sp[1], fy); cx.stroke();
      cx.strokeStyle = col; cx.lineWidth = lw * .8; cx.setLineDash([lw * 2, lw * 2]); cx.beginPath(); cx.moveTo(row.com.x, row.com.y); cx.lineTo(row.com.x, fy); cx.stroke(); cx.restore();
    }
    cx.fillStyle = col; cx.beginPath(); cx.arc(row.com.x, row.com.y, lw * 3.2, 0, 7); cx.fill();
    cx.strokeStyle = '#fff'; cx.lineWidth = lw * .8; cx.beginPath(); cx.moveTo(row.com.x - lw * 2, row.com.y); cx.lineTo(row.com.x + lw * 2, row.com.y); cx.moveTo(row.com.x, row.com.y - lw * 2); cx.lineTo(row.com.x, row.com.y + lw * 2); cx.stroke();
  }
}
function wrapText(cx, text, x, y, maxW, lh) { const w = String(text).split(' '); let line = ''; for (const s of w) { const t = line ? line + ' ' + s : s; if (cx.measureText(t).width > maxW && line) { cx.fillText(line, x, y); line = s; y += lh; } else line = t; } if (line) { cx.fillText(line, x, y); y += lh; } return y; }

/* ---------- 3-D angles with a bone-length check ---------- */
// MediaPipe also gives 3-D points in metres around the hips. Angles from those are less distorted than flat ones when the camera is off to the side.
// Real bones do not stretch: a limb whose length jumps more than 25% from its own recent median is a tracking glitch, so that frame keeps the flat angle instead.
let WF = {}, bl = {}, hist = [], held = {}, lastDraw = null, lastWall = null;
const HOLD = .5; // seconds a joint (or the whole body) is held in place when the tracker briefly loses it
const w3 = (i, p, t) => { const f = WF[i] ||= [new OneEuro(), new OneEuro(), new OneEuro()]; return { x: f[0].f(p.x, t), y: f[1].f(p.y, t), z: f[2].f(p.z, t), v: p.visibility ?? 1 }; };
const ang3 = (a, b, c) => { const u = [a.x - b.x, a.y - b.y, a.z - b.z], w = [c.x - b.x, c.y - b.y, c.z - b.z], d = Math.hypot(...u) * Math.hypot(...w) || 1; return Math.acos(Math.max(-1, Math.min(1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / d))) * 180 / Math.PI; };
function boneBad(n, len) { const a = bl[n] ||= [], m = a.length >= 10 ? med(a) : null, bad = m != null && Math.abs(len / m - 1) > .25; if (!bad) { a.push(len); if (a.length > 90) a.shift(); } return bad; }
function apply3d(row, Q) {
  const ok = i => Q[i].v > ((i === 23 || i === 24) ? HVIS : VIS), len = (a, b) => Math.hypot(Q[a].x - Q[b].x, Q[a].y - Q[b].y, Q[a].z - Q[b].z);
  let used = 0, rej = 0;
  for (const [k, n1, n2, a, b, c] of [['le', 'ual', 'fal', 11, 13, 15], ['re', 'uar', 'far', 12, 14, 16], ['lk', 'thl', 'shl', 23, 25, 27], ['rk', 'thr', 'shr', 24, 26, 28]]) {
    if (!(ok(a) && ok(b) && ok(c))) continue;
    const x = boneBad(n1, len(a, b)), y = boneBad(n2, len(b, c)); if (x || y) { rej++; continue; }
    row[k] = ang3(Q[a], Q[b], Q[c]); used++;
  }
  for (const [k, a, b, c] of [['lh', 11, 23, 25], ['rh', 12, 24, 26]]) if (ok(a) && ok(b) && ok(c)) row[k] = ang3(Q[a], Q[b], Q[c]);
  row.a3 = used; row.rej = rej;
}

/* ---------- which hands and feet are on holds, and the standing base ---------- */
// A hand or foot that barely moves (in wall coordinates, so a moving camera does not count) for half a second is taken to be on a hold.
// P: picture positions (for drawing), Pw: wall positions (for judging).
function limbs(row, P, Pw, t) {
  const T = row.w?.torso || row.torso, Ti = row.torso, cur = {}, img = {};
  for (const i of LIMBS) if (P(i).v > VIS) { const q = Pw(i); cur[i] = { x: q.x, y: q.y }; img[i] = P(i).x; }
  const old = hist.filter(h => t - h.t <= WIN), con = {};
  if (T > 0 && old.length >= 3 && t - old[0].t >= WIN * .6) for (const i of LIMBS) con[i] = !!cur[i] && old.every(h => h.p[i] && Math.hypot(h.p[i].x - cur[i].x, h.p[i].y - cur[i].y) < STILL_LIMB * T);
  if (row.cut) hist.length = 0;
  hist.push({ t, p: cur }); while (hist.length && t - hist[0].t > WIN) hist.shift();
  row.con = con; row.lp = cur;
  // the arm that holds you up: hand above its shoulder. With one hand off to shake or chalk up, the average of both elbows would call a
  // straight-armed rest "bent", so pauses are judged on the straightest arm that is up on a hold (this app's own rule).
  const up = [[15, 11, 'le'], [16, 12, 're']].filter(([h, s, k]) => row[k] != null && P(h).v > VIS && P(h).y < P(s).y - .1 * Ti);
  row.hang = up.length ? Math.max(...up.map(([, , k]) => row[k])) : null;
  const com = row.w?.com || row.com;
  if (com && T > 0) { // standing base: the feet on holds (or, until holds are known, the visible ankles)
    // a foot at hip height or above is a heel or toe hook, or a high step before the weight comes on: it pulls or steadies, nobody stands on it
    const hip = row.w?.hip || row.hip, under = [27, 28].filter(i => cur[i] && hip && cur[i].y - hip.y > UNDER * T);
    let feet = under.filter(i => con[i]); if (!feet.length) feet = under;
    if (feet.length) {
      const xs = feet.map(i => cur[i].x), m = feet.length === 1 ? .2 * T : .1 * T, lo = Math.min(...xs) - m, hi = Math.max(...xs) + m;
      row.over = Math.max(0, lo - com.x, com.x - hi) / T; row.sgn = com.x < lo ? -1 : com.x > hi ? 1 : 0;
      const xi = feet.map(i => img[i]), mi = m / T * Ti; row.sp = [Math.min(...xi) - mi, Math.max(...xi) + mi]; // the same base in the picture, for drawing
    }
  }
}

/* ---------- who is the climber? ---------- */
// The tracker follows one body, and in a busy gym or a crowd it can jump to someone else. So a saved video is first gone through quickly
// (eight frames a second, smaller model) for up to three people; who.js joins them into tracks and picks the one that climbs. The full pass then hides the rest of the
// picture from the tracker, so there is nobody else to jump to. (Tracking everyone in every frame was slower and drew more skeletons upside down.)
let who = null, scanned = [], chosen = -1, guide = null, faces = {}, obs = [], join = null, lastBox = null;
const boxOf = P => { const xs = P.map(p => p.x), ys = P.map(p => p.y); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
const cutout = (v, b, W, H) => { // a small picture of one person, for "coach someone else"
  const s = Math.min(W, H, Math.max(b[1] - b[0], b[3] - b[2], 40) * 1.25), x = Math.max(0, Math.min(W - s, (b[0] + b[1] - s) / 2)), y = Math.max(0, Math.min(H - s, (b[2] + b[3] - s) / 2));
  const c = document.createElement('canvas'); c.width = c.height = 144; c.getContext('2d').drawImage(v, x, y, s, s, 0, 0, 144, 144); return c.toDataURL('image/jpeg', .75);
};
async function scan(v) {
  const L = await landmarker('full'), W = v.videoWidth, H = v.videoHeight, step = 1 / 8; let last = null, n = 0;
  who = makeWho(); scanned = []; faces = {};
  await L.setOptions({ numPoses: 3 });
  for (let t = 0; t < v.duration && running; t += step) {
    await seek(v, t); const ms = Math.round(t * 1000), r = L.detectForVideo(v, detLast = detBase + ms + 1), g = n++ % 2 ? null : grab(v, W, H).g, cut = !!(g && last && unlike(last, g) > CUT); if (g) last = g;
    const B = (r.landmarks || []).map(a => body(a, W, H, (x, y) => ({ x, y }))), ids = who.step(ms, B, cut);
    scanned.push({ t: ms, c: B.map((b, i) => ({ id: ids[i], bb: b.bb })).filter(c => c.id >= 0) });
    ids.forEach((id, i) => { if (id >= 0 && who.tracks[id].n % 16 === 5 && !(faces[id]?.q > B[i].q)) faces[id] = { q: B[i].q, url: cutout(v, B[i].bb, W, H) }; });
    $('m-st').textContent = `Finding the climber… ${Math.round(t / v.duration * 100)}%`;
  }
  await L.setOptions({ numPoses: 1 }); detBase = detLast + 1000;
}
// how different two small grey pictures are, in standard deviations of brightness (a change of shot scores high, a pan much less)
function unlike(a, b) { const z = g => { let m = 0, s = 0; for (const x of g) m += x; m /= g.length; for (const x of g) s += (x - m) ** 2; s = Math.sqrt(s / g.length) || 1; return [m, s]; }, [m, s] = z(a), [n, q] = z(b); let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs((a[i] - m) / s - (b[i] - n) / q); return d / a.length; }
// Follow this track (default: the best one). The rest is only hidden when somebody else was really there.
export function pickPerson(id) {
  chosen = id ?? who.best(); guide = null; if (chosen < 0) return;
  const g = who.group(chosen), rivals = who.tracks.some((k, i) => !g.has(i) && k.n >= 4);
  if (rivals) guide = scanned.map(f => ({ t: f.t, bb: f.c.find(c => g.has(c.id))?.bb })).filter(f => f.bb);
}
// Other people Send could coach instead: in view for 3 s or more, and at a quarter or more of the chosen one's score.
function others() {
  if (!who || chosen < 0) return [];
  const seen = new Set(who.group(chosen)), top = who.score(chosen), out = [];
  who.tracks.map((k, i) => i).sort((a, b) => who.score(b) - who.score(a)).forEach(i => { if (seen.has(i)) return; who.group(i).forEach(x => seen.add(x));
    // one person can leave two overlapping tracks (each seen in turn): two that stay in the same place are shown once
    const at = k => ({ x: med(k.xs), y: med(k.ys) }), k = who.tracks[i], p = at(k), twice = out.some(o => { const q = at(who.tracks[o.id]); return Math.hypot(p.x - q.x, p.y - q.y) < 1.5 * k.T; });
    if (!twice && k.on >= 3000 && who.score(i) >= .25 * top && faces[i]) out.push({ id: i, url: faces[i].url }); });
  return out.slice(0, 2);
}
// Shown only when someone else was in view long enough to be mixed up with you: one tap coaches the other person instead.
function drawPick() {
  const el = $('m-pick'), o = srcIsFile ? others() : []; el.hidden = !o.length; if (!o.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="mv-pick"><span class="lab">Send coached this climber. Not you?</span><div>${faces[chosen] ? `<img class="on" src="${faces[chosen].url}" alt="The climber Send coached">` : ''}${o.map(x => `<button type="button" data-id="${x.id}" aria-label="Coach this person instead"><img src="${x.url}" alt=""></button>`).join('')}</div></div>`;
  el.querySelectorAll('button').forEach(b => b.onclick = () => runVideo(srcBlob, +b.dataset.id).catch(e => { $('m-st').textContent = 'Could not read the video again: ' + e.message; }));
}
// The part of the picture the tracker may see at time t (ms), in pixels: around the climber, with room to move.
let mask = null;
function view(v, t, W, H) {
  let b = null;
  if (guide?.length) {
    let i = guide.findIndex(g => g.t >= t); if (i < 0) i = guide.length - 1; const q = guide[i], p = guide[Math.max(0, i - 1)], k = q.t > p.t ? Math.max(0, Math.min(1, (t - p.t) / (q.t - p.t))) : 1;
    if (Math.min(Math.abs(q.t - t), Math.abs(p.t - t)) <= 1500) b = p.bb.map((x, n) => x + (q.bb[n] - x) * k);
    if (lastBox && t - lastBox.t < 300) b = b ? [Math.min(b[0], lastBox.b[0]), Math.max(b[1], lastBox.b[1]), Math.min(b[2], lastBox.b[2]), Math.max(b[3], lastBox.b[3])] : lastBox.b;
  } else if (!srcIsFile && lastBox && t - lastBox.t < 700) b = lastBox.b; // live: stay with the person being followed
  if (!b) return v;
  const m = .35 * Math.max(b[1] - b[0], b[3] - b[2]) + .02 * H, x = Math.max(0, b[0] - m), y = Math.max(0, b[2] - m), w = Math.min(W, b[1] + m) - x, h = Math.min(H, b[3] + m) - y;
  if (w < 20 || h < 20) return v;
  mask ||= document.createElement('canvas'); if (mask.width !== W || mask.height !== H) { mask.width = W; mask.height = H; }
  const c = mask.getContext('2d'); c.fillStyle = '#777'; c.fillRect(0, 0, W, H); c.drawImage(v, x, y, w, h, x, y, w, h); return mask;
}

/* ---------- one frame, live or from a file ---------- */
function frame(v, cv, t, kind) {
  const cx = cv.getContext('2d');
  if (cv.width !== v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; }
  const W = cv.width, H = cv.height;
  cx.drawImage(v, 0, 0, W, H);
  detLast = detBase + Math.round(t) + 1;
  const r = lms[kind].detectForVideo(view(v, t, W, H), detLast), raw = r.landmarks?.[0], wraw = r.worldLandmarks?.[0], ts = t / 1000;
  if (!thumbs.length || t - thumbs.at(-1).t >= 1000) { const c = document.createElement('canvas'), k = 320 / W; c.width = 320; c.height = Math.round(H * k); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); thumbs.push({ t, url: c.toDataURL('image/jpeg', .7) }); }
  if (!raw) { // lost the whole body for a moment: keep showing the last pose instead of flickering
    if (lastDraw && ts - lastDraw.ts < HOLD) return overlay(cx, W, H, lastDraw.P, lastDraw.row);
    $('m-live-v').innerHTML = '<span>No body found: step back</span>'; return;
  }
  { const b = boxOf(IDX.map(i => raw[i])); lastBox = { t, b: [b[0] * W, b[1] * W, b[2] * H, b[3] * H] }; }
  const cam = camStep(v, raw, t, W, H), keep = a => { const o = {}; for (const i of IDX) o[i] = { x: a[i].x, y: a[i].y, z: a[i].z, visibility: a[i].visibility ?? 1 }; return o; };
  const o = { t, W, H, cam, box: camStep.box, p: keep(raw), w: wraw ? keep(wraw) : null }; obs.push(o);
  const S = {};
  for (const i of IDX) {
    const vis = o.p[i].visibility, h = held[i];
    if (vis < VIS && h && ts - h.t < HOLD) S[i] = { ...h.p }; // one joint briefly hidden: hold its last good place
    else { S[i] = smooth(i, o.p[i], ts); if (vis >= VIS) held[i] = { p: S[i], t: ts }; }
  }
  const row = makeRow(o, S, o.w && (i => w3(i, o.w[i], ts)));
  rows.push(row);
  const snap = {}; for (const i of IDX) snap[i] = { x: S[i].x * W, y: S[i].y * H, v: S[i].v };
  overlay(cx, W, H, i => snap[i], row); lastDraw = { ts, row, P: i => snap[i] };
  const f = x => x == null ? '–' : Math.round(x) + '°';
  const ovr = STEEP(effWall()) ? null : row.over, hc = ovr == null ? '#fff' : ovr <= OVER ? GREEN : '#ff7a62';
  $('m-live-v').innerHTML = `<span>Elbows ${f(row.le)} / ${f(row.re)}</span><span style="color:${hc}">Balance over feet ${ovr == null ? (STEEP(effWall()) ? 'not judged on steep walls' : '–') : ovr <= OVER ? 'yes' : 'no'}</span><span>Knees ${f(row.lk)} / ${f(row.rk)}</span><span>Tracking ${row.q}%</span>`;
}
const resetPerson = () => { filt = {}; WF = {}; bl = {}; hist = []; held = {}; lastDraw = null; lastWall = null; join = null; makeRow.cut = false; };

// everything Send keeps about one frame of one person. S: smoothed landmarks (0-1, with v); w: i -> smoothed 3-D point, or null
function makeRow(o, S, w) {
  const { t, W, H, cam } = o, P = i => ({ x: S[i].x * W, y: S[i].y * H, v: S[i].v });
  let M = join ? compose(join, cam.M) : cam.M;
  const row = measure(P); row.t = t; row.cam = cam.moved;
  const wall = () => i => { const p = P(i), q = applyT(M, p.x, p.y); return { x: q.x, y: q.y, v: p.v }; };
  let Pw = wall(), rw = measure(Pw);
  // after a cut, join the new shot to the old one: assume the hips stayed where they were and the body kept its size
  if (cam.brk || makeRow.cut) {
    makeRow.cut = true;
    if (row.hip && row.torso > 0 && lastWall) {
      const k = lastWall.torso / row.torso, M2 = [k, 0, lastWall.hip.x - k * row.hip.x, lastWall.hip.y - k * row.hip.y];
      join = compose(M2, invT(cam.M)); M = M2; Pw = wall(); rw = measure(Pw); row.cut = true; makeRow.cut = false;
    }
  }
  row.w = { hip: rw.hip, sh: rw.sh, torso: rw.torso, com: rw.com, ank: rw.ank }; row.M = M.map(x => Math.round(x * 1e4) / 1e4); row.how = cam.how; row.sres = cam.res; row.bx = o.box;
  if (rw.hip && rw.torso > 0) lastWall = { hip: rw.hip, torso: rw.torso };
  const Q = w && Object.fromEntries(IDX.map(i => [i, w(i)]));
  lean(row, Pw, Q);
  if (Q) apply3d(row, Q);
  limbs(row, P, Pw, t);
  row.k = IDX.map(i => [Math.round(S[i].x * 1e4) / 1e4, Math.round(S[i].y * 1e4) / 1e4, Math.round(S[i].v * 100) / 100]); // for the replay video
  return row;
}

// Smooths one point over the whole video, forwards and backwards, so the result does not trail behind the body as live smoothing must.
// pts: [{ t, v, ...numbers }]; a hidden point (below VIS) keeps its last good place for HOLD seconds, as in the live view.
function steady(pts, ks) {
  let last = null; const a = pts.map(p => { if (p.v >= VIS) { last = p; return p; } return last && p.t - last.t < HOLD ? { ...last, t: p.t } : p; });
  const out = a.map(p => ({ v: p.v }));
  for (const k of ks) {
    const run = (idx, sign) => { let f = new OneEuro(), was = null; const r = []; for (const i of idx) { const q = sign * a[i].t; if (was != null && q - was > 1) f = new OneEuro(); was = q; r[i] = f.f(a[i][k], q); } return r; };
    const n = a.map((_, i) => i), f = run(n, 1), b = run([...n].reverse(), -1); n.forEach(i => out[i][k] = (f[i] + b[i]) / 2);
  }
  return out;
}
// Once the whole video is tracked, work every row out again from the steadied points.
function settle() {
  if (!obs.length) return;
  resetPerson(); const n = obs.length, S = obs.map(() => ({})), Q = obs.map(() => ({})), w = obs.every(o => o.w);
  for (const i of IDX) {
    steady(obs.map(o => ({ t: o.t / 1000, v: o.p[i].visibility, x: o.p[i].x, y: o.p[i].y })), ['x', 'y']).forEach((p, k) => S[k][i] = p);
    if (w) steady(obs.map(o => ({ t: o.t / 1000, v: o.w[i].visibility, x: o.w[i].x, y: o.w[i].y, z: o.w[i].z })), ['x', 'y', 'z']).forEach((p, k) => Q[k][i] = p);
  }
  rows = []; for (let k = 0; k < n; k++) rows.push(makeRow(obs[k], S[k], w ? i => Q[k][i] : null));
}

function prep() { closePlayer(); rows = []; thumbs = []; obs = []; lastBox = null; resetPerson(); stab = null; camRing = []; srcBlob = null; srcIsFile = false; detBase = detLast + 1000; $('m-res').hidden = true; $('m-stage').hidden = false; $('m-ctl').hidden = false; $('m-vid-out').innerHTML = ''; $('m-vid-st').textContent = ''; }

export async function startLive() {
  stopAll(); prep(); who = null; guide = null; chosen = -1;
  await landmarker('full'); cur = 'full';
  const v = $('m-vid'), cv = $('m-cv');
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  v.srcObject = stream; await v.play();
  // film the clean camera feed at the same time, so the annotated video can be made afterwards
  t0 = performance.now();
  try {
    const mt = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (mt) { recChunks = []; t0 = performance.now(); rec = new MediaRecorder(stream, { mimeType: mt, videoBitsPerSecond: 4e6 }); rec.ondataavailable = e => e.data.size && recChunks.push(e.data); rec.start(1000); }
  } catch (e) { rec = null; }
  $('m-st').textContent = 'Tracking live. Green elbow dot = straight arm. Big dot = your centre of mass: green when it is over your feet, red when it hangs out. Tap Stop when done.';
  running = true; let last = -1;
  const loop = () => { if (!running) return; if (v.currentTime !== last) { last = v.currentTime; frame(v, cv, performance.now() - t0, 'full'); } raf = requestAnimationFrame(loop); };
  loop();
}

const seek = (v, t) => new Promise(r => { v.onseeked = r; v.currentTime = t; });
// person: a track number from the last scan, to coach somebody else in the same video
export async function runVideo(file, person) {
  stopAll(); prep();
  await landmarker('heavy'); cur = 'heavy';
  const v = $('m-vid'), cv = $('m-cv');
  srcBlob = file; srcIsFile = true;
  v.srcObject = null; v.src = URL.createObjectURL(file);
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('this video format cannot be read')); });
  // every frame for clips up to 30 s, then fewer, but never under 8 a second: telling a still hand from a moving one needs that (a lead climb takes minutes)
  const step = Math.min(1 / 8, Math.max(1 / 30, v.duration / 900));
  running = true;
  // finding the climber is a help, not a must: if it fails (an old phone, no signal for the second model), track one body as before
  if (person == null || !who) try { await scan(v); } catch (e) { who = null; detBase = detLast + 1000; await lms.full?.setOptions({ numPoses: 1 }).catch(() => { }); }
  if (!running) return;
  if (who) pickPerson(person); else { chosen = -1; guide = null; }
  // only the part with the climber in view: before and after it the tracker would settle on a spectator or a hold
  const on = chosen < 0 ? [] : [...who.group(chosen)].map(i => who.tracks[i]), from = on.length ? Math.max(0, Math.min(...on.map(k => k.from)) / 1000 - .5) : 0, to = on.length ? Math.min(v.duration, Math.max(...on.map(k => k.t)) / 1000 + .5) : v.duration;
  for (let t = Math.ceil(from / step) * step; t < to && running; t += step) {
    await seek(v, t);
    frame(v, cv, Math.round(t * 1000), 'heavy');
    $('m-st').textContent = `Tracking video… ${Math.round((t - from) / (to - from || 1) * 100)}%`;
  }
  if (running) finish();
}

export async function finish() {
  running = false; cancelAnimationFrame(raf);
  stream?.getTracks().forEach(t => t.stop()); stream = null;
  if (rec && rec.state !== 'inactive') { const mt = rec.mimeType; await new Promise(ok => { rec.onstop = ok; rec.stop(); }); srcBlob = new Blob(recChunks, { type: mt }); }
  rec = null;
  $('m-ctl').hidden = true; $('m-live-v').innerHTML = '';
  settle();
  const good = rows.filter(r => r.le != null || r.re != null || r.lh != null || r.rh != null || r.lk != null || r.rk != null || r.hip);
  if (!good.length) { $('m-st').textContent = 'No body was tracked. Film from further back with your whole body in view.'; return; }
  report(good);
}
// Analyse the tracked frames and show the result. Also run again when the wall angle is changed after a try.
export const debugRows = () => rows; // for testing in the browser console
export const debugObs = () => ({ obs, scanned, tracks: who?.tracks.map((k, i) => ({ i, n: k.n, from: k.from, to: k.t, T: k.T, q: k.qs / k.n, score: who.score(i) })), chosen, group: chosen < 0 ? [] : [...who.group(chosen)], guided: !!guide });
export function debugReplay(o, wall = 'auto') { WALL = wall; obs = o; thumbs = []; settle(); return { rows, res: analyse(rows) }; } // re-judge a saved tracking without the video
export function reanalyse() { const good = rows.filter(r => r.hip || r.le != null || r.re != null); if (good.length) report(good); }
function report(good) {
  const pick = ks => good.flatMap(r => ks.map(k => r[k])).filter(x => x != null);
  const share = (a, th) => a.length ? Math.round(a.filter(x => x > th).length / a.length * 100) : 0;
  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null;
  const el = pick(['le', 're']), hp = pick(['lh', 'rh']), kn = pick(['lk', 'rk']);
  const wgA = WALL === 'auto' ? guessWall(good) : null;
  const s = { wall: WALL === 'auto' ? (wgA?.wall || 'vertical') : WALL, wallAuto: WALL === 'auto', wallSure: wgA ? wgA.sure : null, wallPitch: wgA?.pitch ?? null, wallTilt: wgA?.tilt ?? null, frames: good.length, straightArms: share(el, 155), openHips: share(hp, 150), elbowAvg: avg(el), hipAvg: avg(hp), kneeAvg: avg(kn), track: avg(good.map(r => r.q)) };
  const cv = $('m-cv'), res = analyse(rows);
  if (res && !res.fail) { Object.assign(s, res.save); drawPath(cv, res); }
  window.__poseSummary = s; window.__poseRes = res;
  window.dispatchEvent(new CustomEvent('send:coach', { detail: res }));
  const bar = (n, v, u) => `<div class="b"><span>${n}</span><div class="t"><i style="width:${u === '%' ? v : (v || 0) / 1.8}%"></i></div><span>${v ?? '–'}${u}</span></div>`;
  $('m-bars').innerHTML = bar('Straight arms', s.straightArms, '%') + (s.overKnown && s.overPct != null ? bar('Balance over feet', s.overPct, '%') : '') + bar('Open hips', s.openHips, '%') + bar('Elbow avg', s.elbowAvg, '°') + bar('Hip avg', s.hipAvg, '°') + bar('Knee avg', s.kneeAvg, '°') + bar('Tracking quality', s.track, '%');
  drawPick();
  $('m-vid-go').hidden = !srcBlob;
  if (srcBlob) { $('m-stage').hidden = true; openPlayer(); }
  $('m-res').hidden = false; $('m-st').textContent = `Tracked ${good.length} frames${s.track != null && s.track < 70 ? '. Tracking was weak: film from further back, in good light, with your hips in view' : ''}.`;
}

export function stopAll() { closePlayer(); running = false; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); stream = null; if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch (e) { } } rec = null; }


/* ---------- the review player ---------- */
let pv = null, praf = 0, pUrl = null;
export function closePlayer() { cancelAnimationFrame(praf); if (pv) { pv.pause(); pv.remove(); pv = null; } if (pUrl) { URL.revokeObjectURL(pUrl); pUrl = null; } const b = $('m-player'); if (b) b.innerHTML = ''; }
export async function openPlayer() {
  closePlayer();
  const box = $('m-player'), rs = rows.filter(r => r.k); if (!box || !srcBlob || !rs.length) return;
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
  v.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none'; pUrl = URL.createObjectURL(srcBlob); v.src = pUrl; pv = v;
  try { await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('cannot read the video')); }); } catch (e) { box.innerHTML = ''; return; }
  // a video recorded in the browser can report an endless length: nudge it to find the real one
  if (!isFinite(v.duration)) { await new Promise(ok => { v.ontimeupdate = () => { v.ontimeupdate = null; ok(); }; v.currentTime = 1e7; }); v.currentTime = 0; }
  const dur = isFinite(v.duration) && v.duration > 0 ? v.duration : rs.at(-1).t / 1000;
  const sc = Math.min(1, 960 / v.videoWidth), cv = document.createElement('canvas'); cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
  const kit = await makeKit(v, cv, sc), o = { skel: true, cues: true, trail: true };
  const mm = x => { x = Math.max(0, x); return Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0'); };
  const moms = [...kit.moms].sort((x, y) => x.a - y.a).slice(0, 12), step = 1 / 15;
  box.innerHTML = `<div class="pl"><div class="plv"></div>
    <div class="pbar"><button type="button" id="pl-play" aria-label="Play">▶ Play</button><button type="button" id="pl-bk" aria-label="Back one frame">◀ Frame</button><button type="button" id="pl-fw" aria-label="Forward one frame">Frame ▶</button><span class="ptime" id="pl-time"></span></div>
    <input type="range" id="pl-seek" min="0" max="${Math.round(dur * 1000)}" step="1" value="0" aria-label="Position in the video">
    <div class="pchips" id="pl-speed" role="group" aria-label="Speed"><span class="plab">Speed</span><button type="button" data-v=".25">0.25×</button><button type="button" data-v=".5">0.5×</button><button type="button" data-v="1" aria-pressed="true">1×</button></div>
    <div class="pchips" id="pl-lay" role="group" aria-label="Show"><span class="plab">Show</span><button type="button" data-k="skel" aria-pressed="true">Skeleton</button><button type="button" data-k="cues" aria-pressed="true">Balance cues</button><button type="button" data-k="trail" aria-pressed="true">Hip trail</button></div>
    ${moms.length ? `<div class="pchips" id="pl-jump" role="group" aria-label="Jump to a moment"><span class="plab">Jump to</span>${moms.map((m, i) => `<button type="button" class="${m.kind}" data-i="${i}">${mm(m.a)} ${esc2(m.title.split(',')[0].split(':')[0])}</button>`).join('')}<button type="button" id="pl-loop" aria-pressed="false">Loop it</button></div>` : ''}</div>`;
  const plv = box.querySelector('.plv'); plv.append(cv, v);
  const $$ = id => box.querySelector('#' + id), seek = $$('pl-seek'), playB = $$('pl-play'), time = $$('pl-time'), cx = cv.getContext('2d');
  let range = null, loop = false;
  const render = () => { const t = v.currentTime; if (v.ended || false) { kit.draw(dur, true, o); kit.card(1); } else kit.draw(t, false, o); seek.value = Math.round(t * 1000); time.textContent = `${mm(t)} / ${mm(dur)}`; };
  const tick = () => { if (loop && range && !v.paused && v.currentTime > range[1]) v.currentTime = range[0]; render(); if (!v.paused && !v.ended) praf = requestAnimationFrame(tick); };
  const setPlaying = on => { playB.textContent = on ? '⏸ Pause' : '▶ Play'; playB.setAttribute('aria-label', on ? 'Pause' : 'Play'); };
  v.onplay = () => { setPlaying(true); cancelAnimationFrame(praf); tick(); }; v.onpause = () => { setPlaying(false); render(); }; v.onended = () => { setPlaying(false); render(); }; v.onseeked = render;
  const toggle = () => { if (v.ended) v.currentTime = 0; v.paused || v.ended ? v.play().catch(() => { }) : v.pause(); };
  playB.onclick = toggle; cv.onclick = toggle;
  seek.oninput = () => { v.pause(); v.currentTime = +seek.value / 1000; };
  $$('pl-bk').onclick = () => { v.pause(); v.currentTime = Math.max(0, v.currentTime - step); }; $$('pl-fw').onclick = () => { v.pause(); v.currentTime = Math.min(dur, v.currentTime + step); };
  $$('pl-speed').onclick = e => { const b = e.target.closest('button'); if (!b) return; v.playbackRate = +b.dataset.v; $$('pl-speed').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
  $$('pl-lay').onclick = e => { const b = e.target.closest('button'); if (!b) return; o[b.dataset.k] = !o[b.dataset.k]; b.setAttribute('aria-pressed', o[b.dataset.k]); render(); };
  const jump = $$('pl-jump');
  if (jump) jump.onclick = e => {
    const lb = e.target.closest('#pl-loop'); if (lb) { loop = !loop; lb.setAttribute('aria-pressed', loop); if (loop && !range) { range = [Math.max(0, v.currentTime - .5), Math.min(dur, v.currentTime + 3)]; } return; }
    const b = e.target.closest('button[data-i]'); if (!b) return; const m = moms[+b.dataset.i]; range = [Math.max(0, m.a - .5), Math.min(dur, m.b + .5)];
    v.currentTime = range[0]; jump.querySelectorAll('button[data-i]').forEach(x => x.setAttribute('aria-pressed', x === b)); if (loop) v.play().catch(() => { });
  };
  v.currentTime = 0; render();
}
// "Watch it" buttons in the coaching jump the review player to that moment
document.addEventListener('click', e => { const b = e.target.closest?.('.mv-jump'); if (!b || !pv) return; pv.pause(); pv.currentTime = Math.max(0, +b.dataset.t - .5); $('m-player')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
const esc2 = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- annotated video ---------- */
// Plays the saved video again in real time, draws the skeleton, cues and coaching notes on each frame,
// and records that canvas into a new video file. Takes as long as the video lasts.
const scaleRow = (r, k) => { const q = o => o && { ...o, x: o.x * k, y: o.y * k }, o = { ...r, hip: q(r.hip), com: q(r.com), sp: r.sp && r.sp.map(x => x * k), ank: r.ank == null ? null : r.ank * k, lp: undefined }; return o; };
// the drawing code shared by the player and the saved video
async function makeKit(v, cv, sc) {
  const res = window.__poseRes, lines = window.__coachLines || [], cx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const { momentText } = await import('./coach.js');
    // rows at video time, with the hip trail
    const rs = rows.filter(r => r.k).sort((a, b) => a.t - b.t);
    const at = t => { let lo = 0, hi = rs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (rs[m].t <= t) lo = m; else hi = m - 1; } return lo; };
    const moms = (res?.moments || []).filter(m => m.key !== 'start' && m.key !== 'end').map(m => { const [title, text] = momentText(m); return { a: m.t, b: m.end ?? m.t + (m.key === 'stop' ? Math.max(2.5, m.d) : 2.5), kind: m.kind, title, text }; });
    const fix = lines.filter(l => l.kind === 'fix'), tipsFor = fix.length ? fix.slice(0, 3) : lines.filter(l => l.kind === 'ok').slice(0, 2);
    const font = (px, w = 500) => `${w} ${Math.round(px)}px system-ui, -apple-system, sans-serif`, u = W / 360;
    const card = (a) => {
      cx.fillStyle = 'rgba(15,13,10,' + (.55 + .3 * a) + ')'; cx.fillRect(0, 0, W, H);
      cx.globalAlpha = a; cx.fillStyle = '#fff'; cx.textBaseline = 'top'; let y = H * .12; const x = W * .07, mw = W * .86;
      cx.font = font(20 * u, 700); cx.fillText(fix.length ? 'For your next try' : 'What worked', x, y); y += 34 * u;
      for (const l of tipsFor) {
        cx.fillStyle = l.kind === 'fix' ? '#ff7a62' : GREEN; cx.font = font(15 * u, 700); y = wrapText(cx, l.title, x, y, mw, 19 * u);
        cx.fillStyle = '#fff'; cx.font = font(13 * u); y = wrapText(cx, l.text, x, y, mw, 17 * u);
        if (l.drill) { cx.fillStyle = '#ffd84a'; y = wrapText(cx, 'Drill: ' + l.drill, x, y, mw, 17 * u); }
        y += 12 * u;
      }
      cx.fillStyle = 'rgba(255,255,255,.6)'; cx.font = font(10 * u); wrapText(cx, 'Made by Send. Cut-offs are the app\'s own rough guides, not medical or coaching advice.', x, H - 34 * u, mw, 13 * u);
      cx.globalAlpha = 1;
    };
    const draw = (t, endCard, o = {}) => {
      cx.drawImage(v, 0, 0, W, H);
      if (!endCard && rs.length) {
        const i = at(t * 1000), r = rs[i], P = k => { const q = r.k[IDX.indexOf(k)]; return { x: q[0] * W, y: q[1] * H, v: q[2] }; };
        // hip trail, last 3 s
        const j0 = at(Math.max(0, t - 3) * 1000); cx.save(); cx.lineCap = 'round';
        const back = r.M ? invT(r.M) : null, hp = q => { const w = back && q.w?.hip; if (!w) return q.hip; return applyT(back, w.x, w.y); };
        if (o.trail !== false) for (let j = Math.max(j0, 1); j <= i; j++) { const a = hp(rs[j - 1]), b = hp(rs[j]); if (!a || !b || rs[j].cut) continue; cx.strokeStyle = `rgba(242,176,143,${.15 + .75 * (rs[j].t - rs[j0].t) / Math.max(1, r.t - rs[j0].t)})`; cx.lineWidth = Math.max(3, W / 200); cx.beginPath(); cx.moveTo(a.x * sc, a.y * sc); cx.lineTo(b.x * sc, b.y * sc); cx.stroke(); }
        cx.restore();
        const row = scaleRow(r, sc); overlay(cx, W, H, P, row, o);
        // HUD
        cx.fillStyle = 'rgba(15,13,10,.55)'; cx.fillRect(0, 0, W, 26 * u); cx.fillStyle = '#fff'; cx.font = font(12 * u, 600); cx.textBaseline = 'middle';
        const hudOver = row.over == null || STEEP(effWall()) ? '' : row.over <= OVER ? '   Balance over feet: yes' : '   Balance over feet: no';
        cx.fillText(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}   Elbows ${row.le != null || row.re != null ? (Math.min(row.le ?? 999, row.re ?? 999) > 155 ? 'straight' : 'bent') : '–'}${hudOver}`, 8 * u, 13 * u);
        // coaching note for the moment we are in
        const m = moms.find(x => t >= x.a && t <= x.b);
        if (m) { cx.font = font(12.5 * u); const lh = 16 * u, w = W - 24 * u; cx.textBaseline = 'top';
          const probe = document.createElement('canvas').getContext('2d'); probe.font = cx.font; let n = 1, line = ''; for (const s of m.text.split(' ')) { const tt = line ? line + ' ' + s : s; if (probe.measureText(tt).width > w - 16 * u && line) { n++; line = s; } else line = tt; }
          const h = 28 * u + n * lh, y0 = H - h - 12 * u;
          cx.fillStyle = 'rgba(15,13,10,.78)'; cx.fillRect(12 * u, y0, w, h); cx.fillStyle = m.kind === 'ok' ? GREEN : m.kind === 'fix' ? RED : YEL; cx.fillRect(12 * u, y0, 4 * u, h);
          cx.fillStyle = '#fff'; cx.font = font(13 * u, 700); cx.fillText(m.title, 24 * u, y0 + 6 * u); cx.font = font(12.5 * u); wrapText(cx, m.text, 24 * u, y0 + 6 * u + 18 * u, w - 20 * u, lh); }
      }
    };
  return { draw, card, moms };
}

export async function makeVideo() {
  if (!srcBlob || !rows.length) return;
  const st = $('m-vid-st'), out = $('m-vid-out');
  out.innerHTML = ''; $('m-vid-go').disabled = true;
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', '');
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; document.body.appendChild(v);
  const url = URL.createObjectURL(srcBlob); v.src = url;
  try {
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('cannot read the video')); });
    const sc = Math.min(1, 1280 / v.videoWidth), W = Math.round(v.videoWidth * sc), H = Math.round(v.videoHeight * sc);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d');
    const mt = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mt) throw new Error('this browser cannot save video');
    const chunks = [], mr = new MediaRecorder(cv.captureStream(30), { mimeType: mt, videoBitsPerSecond: 5e6 });
    mr.ondataavailable = e => e.data.size && chunks.push(e.data);
    const stopped = new Promise(ok => mr.onstop = ok);
    const { draw, card } = await makeKit(v, cv, sc);
    mr.start(500);
    await v.play();
    await new Promise(ok => {
      const tick = () => { draw(v.currentTime, false); st.textContent = `Making the video… ${Math.round(v.currentTime / (v.duration || v.currentTime || 1) * 100)}%`; if (v.ended) ok(); else requestAnimationFrame(tick); };
      v.onended = ok; tick();
    });
    // end card with the main points, held for 6 s
    const t1 = performance.now(); await new Promise(ok => { const tick = () => { const a = Math.min(1, (performance.now() - t1) / 400); draw(v.duration, true); card(a); if (performance.now() - t1 > 6000) ok(); else requestAnimationFrame(tick); }; tick(); });
    mr.stop(); await stopped;
    const blob = new Blob(chunks, { type: mt }), ext = mt.startsWith('video/mp4') ? 'mp4' : 'webm', name = `send-climb-${new Date().toISOString().slice(0, 10)}.${ext}`, file = new File([blob], name, { type: mt });
    const link = URL.createObjectURL(blob);
    out.innerHTML = `<video src="${link}" controls playsinline style="width:100%;border-radius:12px;margin-top:8px"></video><div class="row2" style="margin-top:8px"><a class="ghost btnlike" href="${link}" download="${name}">Download</a>${navigator.canShare?.({ files: [file] }) ? '<button class="ghost" id="m-vid-share" type="button">Share / save to Photos</button>' : ''}</div>`;
    $('m-vid-share')?.addEventListener('click', () => navigator.share({ files: [file], title: 'My climb' }).catch(() => { }));
    st.textContent = `Done (${(blob.size / 1e6).toFixed(1)} MB, ${ext}).`;
  } catch (e) { st.textContent = 'Could not make the video: ' + e.message; }
  finally { v.remove(); URL.revokeObjectURL(url); $('m-vid-go').disabled = false; }
}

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
export const MV = 3;           // version of the measurements: pauses and paths from before 25 December 2026 were counted another way, so tries are only compared within a version
export const MIN_STOP = 1.0;   // seconds; shorter pauses are part of a move
// A pause is hips that stay inside a small patch of wall (a dispersion test, as used to find where eyes rest: Salvucci & Goldberg 2000),
// not hips below a speed: at 30 frames a second, one pixel of tracking wobble already looks like movement, so a speed limit found no
// pauses at all in 100 s of World Cup bouldering (25 December 2026). REST and STEP are this app's own, in torso lengths.
export const REST = .3;
const LYING = 45;              // torso tilt in the picture (degrees) from which weight over the feet is not judged
export const STRAIGHT = 145;   // elbow angle (degrees) from which the arm counts as nearly straight during a pause
const STEP = .12;              // hip movement smaller than this is wobble, and is not added to the path
export function pauses(H, torso, rest = REST) {
  const out = []; let a = 0;
  while (a < H.length - 1) {
    let x0 = H[a].x, x1 = x0, y0 = H[a].y, y1 = y0, b = a;
    for (let i = a + 1; i < H.length && !H[i].gap && H[i].t - H[i - 1].t < 1; i++) {
      x0 = Math.min(x0, H[i].x); x1 = Math.max(x1, H[i].x); y0 = Math.min(y0, H[i].y); y1 = Math.max(y1, H[i].y);
      if (Math.hypot(x1 - x0, y1 - y0) > rest * torso) break; b = i;
    }
    const d = H[b].t - H[a].t;
    if (d >= MIN_STOP) { out.push({ a, b, d }); a = b + 1; } else a++;
  }
  // a pause that carries on in almost the same place is one pause
  const m = []; for (const s of out) { const p = m.at(-1), at = q => H[(q.a + q.b) >> 1]; if (p && H[s.a].t - H[p.b].t < .3 && !H[s.a].gap && Math.hypot(at(s).x - at(p).x, at(s).y - at(p).y) < rest * torso) { p.b = s.b; p.d = H[p.b].t - H[p.a].t; } else m.push(s); }
  return m;
}
// the hip path with the wobble taken out: a new point only when the hips have moved STEP torso lengths
const lengthOf = (H, i, j, torso) => { let l = 0, p = H[i]; for (let k = i + 1; k <= j; k++) { if (H[k].gap) { p = H[k]; continue; } const d = Math.hypot(H[k].x - p.x, H[k].y - p.y); if (d >= STEP * torso || k === j) { l += d; p = H[k]; } } return l; };
// new places where a hand or foot settled, more than 0.3 torso lengths from its last settled spot
function settled(H, torso) {
  const mv = { h: 0, f: 0 };
  for (const [ids, g] of [[[15, 16], 'h'], [[27, 28], 'f']]) for (const i of ids) { let prev = null, was = false; for (const h of H) { const c = !!h.r.con?.[i], p = h.r.lp?.[i]; if (c && !was && p) { if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) > .3 * torso) mv[g]++; prev = p; } was = c; } }
  return mv;
}
// Has the same ground been covered again? The path is more than 2.5 times the width plus height of the patch it stayed in.
// A sideways climb goes a long way without doing that (this app's own rule).
export function retraced(H, idx, l, torso) {
  const xs = idx.map(i => H[i].x), ys = idx.map(i => H[i].y);
  return l > 2.5 * (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) / torso;
}
// Side-on videos only: how far the hips are from the wall, in torso lengths. Hands and feet on holds lie on the wall, so the line
// through them stands for it. Nothing is returned unless the shoulders overlap (side-on) and those spots really form a line.
// The limits are this app's own and have not been checked on a real side-on video.
export function hipWall(R, torso) {
  const sw = med(R.map(r => r.sw)); if (sw == null || sw > .35) return null;
  const pts = R.flatMap(r => Object.entries(r.con || {}).filter(([i, on]) => on && r.lp?.[i]).map(([i]) => r.lp[i]));
  if (pts.length < 30) return null;
  const mx = mean(pts.map(p => p.x)), my = mean(pts.map(p => p.y));
  let xx = 0, yy = 0, xy = 0; for (const p of pts) { const x = p.x - mx, y = p.y - my; xx += x * x; yy += y * y; xy += x * y; }
  const a = .5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(a), uy = Math.sin(a);
  const along = pts.map(p => (p.x - mx) * ux + (p.y - my) * uy), off = pts.map(p => (p.y - my) * ux - (p.x - mx) * uy);
  if ((Math.max(...along) - Math.min(...along)) / torso < 2 || Math.sqrt(mean(off.map(o => o * o))) / torso > .4) return null;
  const d = R.map(r => ((r.hip.y - my) * ux - (r.hip.x - mx) * uy) / torso), side = Math.sign(med(d));
  if (d.filter(x => Math.sign(x) === side).length < d.length * .9) return null;  // hips on both sides: that line is not the wall
  return Math.round(Math.abs(med(d)) * 10) / 10;
}
function analyse(all) {
  // judge positions in wall coordinates (see camStep); the picture positions stay on the rows for drawing
  const R = all.filter(r => r.hip && r.torso > 0 && r.q >= 35).map(r => r.w?.hip && r.w.torso > 0 ? { ...r, ...r.w } : r);
  if (R.length < 10) return { fail: true, kind: 'tracking', why: [`Your body was found in only ${R.length} of ${all.length} frames.`], tip: 'Film from further back, in good light, with your whole body in the picture.' };
  const qs = med(R.map(r => r.q)); if (qs != null && qs < 45) return { fail: true, kind: 'tracking', why: [`Tracking was weak (${Math.round(qs)}% of the joints seen on average).`], tip: 'Film from further back, in good light, with your whole body in the picture.' };
  const torso = med(R.map(r => r.torso)), wg = WALL === 'auto' ? guessWall(R) : null, wall = WALL === 'auto' ? (wg?.wall || 'vertical') : WALL, steep = STEEP(wall), roof = wall === 'roof';
  const camKnown = R.filter(r => r.cam != null), camPct = camKnown.length >= 10 ? Math.round(camKnown.filter(r => r.cam).length / camKnown.length * 100) : 0;
  // camera follow-up: how often the picture could not be lined up (a cut, or too much blur), and how far the stabilised body size drifted
  const stabbed = all.filter(r => r.how), cuts = stabbed.filter(r => r.cut).length, viaPrev = stabbed.filter(r => r.how === 'prev').length;
  const secs = stabbed.length > 1 ? (stabbed.at(-1).t - stabbed[0].t) / 1000 : 0, cutRate = secs > 0 ? cuts / secs * 10 : 0;
  const q4 = Math.max(3, R.length >> 2), sz = med(R.slice(-q4).map(r => r.torso)) / med(R.slice(0, q4).map(r => r.torso)), szDrift = Math.max(sz, 1 / sz);
  const camStats = { camPct, cuts, viaPrev, cutRate: Math.round(cutRate * 10) / 10, szDrift: Math.round(szDrift * 100) / 100 };
  // only give up on positions when the line-up itself is unreliable (this app's own cut-offs)
  // (szDrift is kept for the record only: the body's size in the picture also changes with pose, e.g. hanging flat under a roof, then upright at the lip)
  if ((cuts > 4 && cutRate > 1.5) || (cuts > 1 && cutRate > 2.5)) return { fail: true, kind: 'camera', stats: camStats,
    why: [`The picture could not be lined up from one frame to the next ${cuts} times (${cutRate.toFixed(1)} per 10 s): the video cuts between shots, or the camera moved too fast and blurred.`,
      'Send follows a moving or zooming camera by lining up the background, but here the line-up was not reliable, so the path, stops and balance would be guesses. Your arm and leg angles below are still fine.'],
    tip: 'Film the whole climb in one shot. Following the climber is fine; quick whip-pans and cuts are not.' };
  // climbing window: from feet leaving the start level to the last frame with feet up
  // starting levels: from the first frames where the feet (and hips) were actually seen, not just the first frames of the video
  const ankSeen = R.filter(r => r.ank != null), base = med(ankSeen.slice(0, 8).map(r => r.ank)), hip0 = med(R.slice(0, 8).map(r => r.hip.y));
  const rise = r => (hip0 - r.hip.y) / torso, hipX0 = med(R.slice(0, 8).map(r => r.hip.x));
  const disp = r => Math.hypot(r.hip.x - hipX0, r.hip.y - hip0) / torso;   // distance from the start in any direction (roofs, traverses)
  // climbing window: feet above their start level; if the feet were hard to see, hips clearly above their start level instead
  const upF = R.map(r => r.ank != null && base != null && base - r.ank > .25 * torso), upH = R.map(r => (roof ? disp(r) : rise(r)) > .5);
  // the window runs from whichever showed the climb first to whichever showed it last
  const ends = [[upF.indexOf(true), upF.lastIndexOf(true)], [upH.indexOf(true), upH.lastIndexOf(true)]].filter(([x, y]) => x >= 0 && y - x >= 6);
  let a = ends.length ? Math.min(...ends.map(e => e[0])) : -1, b = ends.length ? Math.max(...ends.map(e => e[1])) : -1;
  const lift = Math.max(0, ...R.map(r => r.ank != null && base != null ? (base - r.ank) / torso : 0));
  // the highest point the hips held for at least 5 tracked frames (a single glitch frame cannot fake a climb)
  const held5 = f => R.map(f).sort((x, y) => y - x)[Math.min(4, R.length - 1)];
  const top = held5(rise), far = held5(disp), feetUp = upF.indexOf(true) >= 0 && upF.lastIndexOf(true) - upF.indexOf(true) >= 6;
  // a climb: hips rose 1.2+ torso lengths; or, on a roof or a traverse, hips travelled 1.5+ in any direction with the feet off the start
  const isClimb = top >= 1.2 || (far >= 1.5 && (roof || feetUp));
  // a clip that starts part-way up: no ground to measure from, but a hand stays above its shoulder most of the time, the hands go to new
  // holds and the hips travel. Someone talking, walking or doing pull-ups does not do all three. (This app's own cut-offs.)
  const armsUp = R.filter(r => r.hang != null).length / R.length, mvAll = settled(R.map(r => ({ r })), torso);
  const midway = !isClimb && armsUp >= .6 && far >= .8 && mvAll.h >= 2;
  if (midway) { a = 0; b = R.length - 1; }
  if (!(a >= 0 && b - a >= 6) || !(isClimb || midway)) return { fail: true, kind: 'notclimb', stats: { rise: Math.round(top * 10) / 10, lift: Math.round(lift * 10) / 10 },
    why: [roof ? `Your hips moved ${Math.max(0, far).toFixed(1)} torso lengths from where they started. A roof climb needs about 1.5 or more (a torso length is shoulder to hip, roughly half a metre).` : `Your hips rose ${Math.max(0, top).toFixed(1)} torso lengths and moved ${Math.max(0, far).toFixed(1)} in all. A climb needs a rise of about 1.2, or 1.5 of travel with your feet off the ground (a torso length is shoulder to hip, roughly half a metre).`, `Your feet ${lift >= .25 ? 'left' : 'never left'} their starting height${lift >= .25 ? ' for only a moment' : ` (most they rose: ${lift.toFixed(1)} torso lengths; a climb needs about 0.25 for a sustained stretch)`}.`],
    tip: roof ? 'Film the whole roof from the side, full body in view, from the start holds.' : 'Film the whole climb from behind, full body in view, starting with both feet on the ground. If it was a roof, set the wall to Roof and it will be checked again.' };
  const W = R.slice(Math.max(0, a - 1), b + 2);
  let H = W.map((r, i) => { let a = i, b = i; while (a > 0 && r.t - W[a - 1].t <= 150) a--; while (b < W.length - 1 && W[b + 1].t - r.t <= 150) b++; const s = W.slice(a, b + 1); return { t: r.t / 1000, x: med(s.map(q => q.hip.x)), y: med(s.map(q => q.hip.y)), r }; });
  // drop the descent at the end (jumping or climbing down), when the hips fall more than a torso length
  let e = H.length - 1; while (e > 1 && H[e].y >= H[e - 1].y - .05 * torso) e--;
  if (!roof && H.at(-1).y - H[e].y > torso && e > 5) H = H.slice(0, e + 1);
  // a jump of more than 4 torso lengths per second is a tracking glitch or a fall: not part of the path
  H.forEach((h, i) => { h.gap = i > 0 && (!!h.r.cut || Math.hypot(h.x - H[i - 1].x, h.y - H[i - 1].y) / torso / Math.max(.02, h.t - H[i - 1].t) > 4); });
  const dur = H.at(-1).t - H[0].t; if (dur < 3) return { fail: true, kind: 'short', why: [`The climbing part lasted only ${dur.toFixed(1)} s.`], tip: 'Film the whole climb, from the first foot leaving the ground to the top.' };
  // 1. fluency: geometric index of entropy of the hip path, log2(2L / c)
  const L = lengthOf(H, 0, H.length - 1, torso);
  const c = hullPerimeter(H), gie = c > torso * .5 ? Math.log2(2 * L / c) : null;
  // 2. stops: the hips stay in one small patch of wall for at least MIN_STOP seconds
  const stops = pauses(H, torso);
  const stopTime = stops.reduce((s, x) => s + x.d, 0);
  // 3. arms while stopped: straight (hanging on the skeleton) or bent
  const elb = r => mean([r.le, r.re]), knee = r => mean([r.lk, r.rk]);
  const stopArms = stops.map(st => med(H.slice(st.a, st.b + 1).map(h => h.r.hang ?? null)));
  const known = stopArms.filter(x => x != null), straightStops = known.filter(x => x >= STRAIGHT).length;
  // a pause on a straight arm is a rest: good climbers use them on purpose, so only pauses on bent arms count as hesitation.
  // From behind, the arms are often hidden by the body: those pauses are counted, but not judged
  const restTime = stops.reduce((s, x, i) => s + (stopArms[i] >= STRAIGHT ? x.d : 0), 0), waits = stops.filter((x, i) => stopArms[i] != null && stopArms[i] < STRAIGHT), waitTime = waits.reduce((s, x) => s + x.d, 0);
  // 4. what drives the upward moves: knees extending (legs) or elbows bending (arms)
  const edges = [0, ...stops.flatMap(st => [st.a, st.b]), H.length - 1], ups = [];
  for (let k = 0; k < edges.length - 1; k++) {
    const s0 = edges[k], s1 = edges[k + 1]; if (s1 - s0 < 2) continue;
    const rise = (H[s0].y - H[s1].y) / torso; if (rise < .25) continue;
    const at = (i, f) => mean(H.slice(Math.max(0, i - 1), i + 2).map(h => f(h.r)));
    // dK: how much the knees straightened; dE: how much the elbows bent (degrees; negative = the opposite)
    const k0 = at(s0, knee), k1 = at(s1, knee), e0 = at(s0, elb), e1 = at(s1, elb);
    if (k0 == null || k1 == null || e0 == null || e1 == null) continue;
    const dK = k1 - k0, dE = e0 - e1;
    // legs: the knees straightened at least 15 degrees and at least as much as the elbows bent. arms: the elbows bent 15+ degrees
    // and 10+ more than the knees straightened. Anything else (both small, or both going the other way) is not judged. App's own cut-offs.
    const legs = dK >= 15 && dK >= dE ? true : dE >= 15 && dE >= dK + 10 ? false : null;
    if (legs != null) ups.push({ legs, dK, dE, rise, s0, s1 });
  }
  if (roof) ups.length = 0;   // on a roof, "up" is not the direction of travel
  const legUps = ups.filter(u => u.legs).length;
  // key moments, in video time
  const T0 = W[0].t / 1000, ts = h => h.r.t / 1000;
  const tort = (i, j) => { const l = lengthOf(H, i, j, torso), d = Math.hypot(H[j].x - H[i].x, H[j].y - H[i].y); return { l: l / torso, ratio: l / Math.max(d, torso * .3) }; };
  const segs = []; for (let k = 0; k < edges.length - 1; k++) { const a = edges[k], b = edges[k + 1]; if (b - a >= 3 && ts(H[b]) - ts(H[a]) >= 1) segs.push({ a, b, ...tort(a, b) }); }
  const moments = [{ t: ts(H[0]), kind: 'info', key: 'start' }];
  const ht = i => (H[0].y - H[i].y) / torso, avgOf = (st, f) => mean(H.slice(st.a, st.b + 1).map(h => f(h.r)));
  stops.forEach((st, k) => moments.push({ t: ts(H[st.a]), kind: stopArms[k] == null ? 'info' : stopArms[k] >= STRAIGHT ? 'ok' : 'fix', key: 'stop', d: st.d, arms: stopArms[k], ht: ht(st.a), over: steep ? null : avgOf(st, r => r.tilt > LYING ? null : r.over), side: avgOf(st, r => r.sgn) }));
  if (!roof) for (const up of ups) if (!up.legs) moments.push({ t: ts(H[up.s0]), end: ts(H[up.s1]), kind: 'fix', key: 'armpull', rise: up.rise, dE: up.dE, dK: up.dK });
  const moving = segs.filter(x => x.l > .5);
  if (moving.length >= 2) {
    const worst = moving.reduce((a, b) => b.ratio > a.ratio ? b : a), best = moving.reduce((a, b) => b.ratio < a.ratio ? b : a);
    if (worst.ratio > 1.6) moments.push({ t: ts(H[worst.a]), end: ts(H[worst.b]), kind: 'fix', key: 'crux', l: worst.l, ratio: worst.ratio, rise: (H[worst.a].y - H[worst.b].y) / torso });
    if (best !== worst && best.ratio < 1.4) moments.push({ t: ts(H[best.a]), end: ts(H[best.b]), kind: 'ok', key: 'clean', l: best.l, ratio: best.ratio, rise: (H[best.a].y - H[best.b].y) / torso });
  }
  // 5. hips over feet: sideways gap between hip centre and feet, in torso lengths (OVER, this app's own rule)
  // only while the body is fairly upright: lying sideways off a heel hook, nobody is standing on their feet
  const ov = H.map(h => steep || h.r.tilt > LYING ? null : h.r.over), ovKnown = ov.filter(x => x != null), overPct = ovKnown.length ? Math.round(ovKnown.filter(x => x <= OVER).length / ovKnown.length * 100) : null;
  const offRuns = []; { let i0 = null; for (let i = 0; i <= H.length; i++) { const bad = i < H.length && ov[i] != null && ov[i] > OVER; if (bad && i0 == null) i0 = i; if (!bad && i0 != null) { const d = H[i - 1].t - H[i0].t; if (d >= 1.5) offRuns.push({ a: i0, b: i - 1, d, m: Math.max(...ov.slice(i0, i).filter(x => x != null)) }); i0 = null; } } }
  offRuns.sort((x, y) => y.d - x.d).slice(0, 2).forEach(o => moments.push({ t: ts(H[o.a]), end: ts(H[o.b]), kind: 'fix', key: 'hipsoff', d: o.d, gap: o.m, side: mean(ov.slice(o.a, o.b + 1).map((x, q) => H[o.a + q].r.sgn)) }));
  // 6. holds: a hand or foot counts as a new move when it settles somewhere more than 0.3 torso lengths from its last settled spot
  const mv = settled(H, torso);
  const hk = H.filter(h => h.r.con && Object.keys(h.r.con).length), feetOff = hk.filter(h => (h.r.con[15] || h.r.con[16]) && !h.r.con[27] && !h.r.con[28] && (h.r.lp?.[27] || h.r.lp?.[28])).length;
  moments.push({ t: ts(H.at(-1)), kind: 'info', key: 'end' });
  moments.sort((a, b) => a.t - b.t);
  // one-line verdict: each third of the climb. Rests on a straight arm are not hesitation.
  const third = k => { const t0 = H[0].t + dur * k / 3, t1 = t0 + dur / 3, idx = H.map((h, i) => i).filter(i => H[i].t >= t0 && H[i].t <= t1); if (idx.length < 3) return null;
    const part = S => S.reduce((s, x) => s + Math.max(0, Math.min(t1, H[x.b].t) - Math.max(t0, H[x.a].t)), 0) / (t1 - t0), st = part(waits), all = part(stops), { l, ratio } = tort(idx[0], idx.at(-1));
    // "searching" is moving back and forth without getting anywhere. Swaying through a long rest is not, and top climbers' paths wander more than you would think: 2 to 4 times the straight line
    return st > .6 ? 'hesitant' : ratio > 3 && l > 2 && all < .3 && retraced(H, idx, l, torso) ? 'searching' : all < .15 && ratio < 1.4 ? 'flowing' : 'steady'; };
  const verdict = [third(0), third(1), third(2)];
  thumbs.forEach(x => x.s = x.t / 1000);
  const direct = Math.hypot(H.at(-1).x - H[0].x, H.at(-1).y - H[0].y), riseBL = (H[0].y - Math.min(...H.map(h => h.y))) / torso, save = { mv: MV, wall, wallAuto: WALL === 'auto', wallSure: wg ? wg.sure : null, wallPitch: wg?.pitch ?? null, wallTilt: wg?.tilt ?? null, ...camStats, camFollowed: camPct > 0 || cuts > 0, moveBL: Math.round(direct / torso * 10) / 10, riseBL: Math.round(riseBL * 10) / 10, travelBL: Math.round(L / torso * 10) / 10, pathRatio: Math.round(L / Math.max(direct, torso * .5) * 10) / 10, climbSec: Math.round(dur), hipWall: hipWall(W, torso), gie: gie == null ? null : Math.round(gie * 100) / 100, stops: stops.length, stopPct: Math.round(stopTime / dur * 100),
    handMoves: mv.h, footMoves: mv.f, feetOffPct: hk.length ? Math.round(feetOff / hk.length * 100) : null, holdsKnown: hk.length, overPct: steep ? null : overPct, overKnown: ovKnown.length, overShare: Math.round(ovKnown.length / H.length * 100), overRuns: offRuns.length, longStop: stops.length ? Math.round(Math.max(...stops.map(x => x.d)) * 10) / 10 : 0, restPct: Math.round(restTime / dur * 100), waitPct: Math.round(waitTime / dur * 100), hidPct: Math.round((stopTime - restTime - waitTime) / dur * 100), longWait: waits.length ? Math.round(Math.max(...waits.map(x => x.d)) * 10) / 10 : 0, stopsKnown: known.length, straightStops, ups: ups.length, legUps,
    // compact hip path for comparing with a reference climber: [seconds from start, x, height] in torso lengths
    t0: Math.round(ts(H[0]) * 10) / 10, path: H.filter((h, i) => !h.gap && i % Math.max(1, Math.ceil(H.length / 90)) === 0 || i === H.length - 1)
      .map(h => [Math.round((h.t - H[0].t) * 10) / 10, Math.round((h.x - H[0].x) / torso * 100) / 100, Math.round((H[0].y - h.y) / torso * 100) / 100]),
    stopsAt: stops.map(x => [Math.round((H[x.a].t - H[0].t) * 10) / 10, Math.round(x.d * 10) / 10]) };
  return { save, H, stops, torso, moments, verdict, thumbs, Mend: all.filter(r => r.M).at(-1)?.M || null };
}
function drawPath(cv, res) {
  const cx = cv.getContext('2d'), { stops, torso } = res, inv = res.Mend ? invT(res.Mend) : null;
  // the path is in wall coordinates: put it back into the last frame's picture
  const H = res.H.map(h => { if (!inv) return h; const q = applyT(inv, h.x, h.y); return { ...h, x: q.x, y: q.y }; }), k = inv ? scaleOf(inv) : 1;
  cx.fillStyle = 'rgba(20,18,15,.45)'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.lineWidth = Math.max(3, cv.width / 220); cx.lineJoin = cx.lineCap = 'round'; cx.strokeStyle = '#f2b08f';
  cx.beginPath(); H.forEach((h, i) => i && !h.gap ? cx.lineTo(h.x, h.y) : cx.moveTo(h.x, h.y)); cx.stroke();
  for (const st of stops) { const h = H[Math.round((st.a + st.b) / 2)]; cx.beginPath(); cx.arc(h.x, h.y, torso * k * .08 * Math.sqrt(st.d), 0, 7); cx.strokeStyle = '#ffffff'; cx.lineWidth = Math.max(2, cv.width / 400); cx.stroke(); }
}
