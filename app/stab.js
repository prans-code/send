// Camera-motion compensation for Move (22 December 2026).
// A phone that pans, follows the climber or zooms makes "you" move in the picture even when you are still.
// Each frame, the background (the picture outside the climber's box, shrunk to about 128 pixels on its long side, grey)
// is lined up with a reference frame (the "key frame"), allowing a shift, a zoom and a small turn (a similarity transform).
// The line-up uses the Lucas-Kanade method (Lucas & Kanade 1981; Baker & Matthews 2004) on a 3-level image pyramid,
// with outlier-resistant (Huber) weights so other moving people or screen captions count less.
// The result maps each frame onto the first frame's picture: "wall coordinates", where a hold keeps its place even if the camera moved.
// Errors only build up when the key frame is replaced (after big moves), not every frame.
// A shot change (cut) or a frame that cannot be lined up starts a new segment; pose.js joins segments by assuming you did not move during the cut.
// All cut-offs here are this app's own, tuned on three Commons videos.

export const LONG = 128;       // long side of the small grey picture, in pixels
const LEVELS = 3;
export const RES_OK = .35;      // mean leftover difference (in standard deviations of brightness) up to which a line-up counts as good
const MIN_SHARE = .2;          // at least this share of the picture must be usable background after lining up

// transforms are similarities z' = c z + t on complex numbers: [cr, ci, tr, ti], in fine grey pixels
export const ID = [1, 0, 0, 0];
export const compose = (A, B) => [A[0] * B[0] - A[1] * B[1], A[0] * B[1] + A[1] * B[0], A[0] * B[2] - A[1] * B[3] + A[2], A[0] * B[3] + A[1] * B[2] + A[3]]; // A after B
export const invert = T => { const m = T[0] * T[0] + T[1] * T[1], cr = T[0] / m, ci = -T[1] / m; return [cr, ci, -(cr * T[2] - ci * T[3]), -(ci * T[2] + cr * T[3])]; };
export const apply = (T, x, y) => ({ x: T[0] * x - T[1] * y + T[2], y: T[1] * x + T[0] * y + T[3] });
export const scaleOf = T => Math.hypot(T[0], T[1]);

function down(a, w, h) {
  const W = w >> 1, H = h >> 1, o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; o[y * W + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) * .25; }
  return o;
}
function level(g, w, h, f, box) {
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; gx[i] = (g[i + 1] - g[i - 1]) * .5; gy[i] = (g[i + w] - g[i - w]) * .5; }
  return { g, gx, gy, w, h, f, box: box && box.map(v => v * f) };
}
// a pyramid from a grey picture (any brightness scale); brightness is normalised so exposure changes matter less
export function pyramid(g, w, h, box) {
  let s = 0, s2 = 0; for (let i = 0; i < g.length; i++) { s += g[i]; s2 += g[i] * g[i]; }
  const m = s / g.length, sd = Math.sqrt(Math.max(1e-6, s2 / g.length - m * m)), n = new Float32Array(g.length);
  for (let i = 0; i < g.length; i++) n[i] = (g[i] - m) / sd;
  const L = [level(n, w, h, 1, box)];
  for (let l = 1; l < LEVELS; l++) { const p = L[l - 1]; L.push(level(down(p.g, p.w, p.h), p.w >> 1, p.h >> 1, p.f / 2, box)); }
  L.W = w; L.H = h; L.free = box ? Math.max(0, w * h - Math.max(0, box[1] - box[0]) * Math.max(0, box[3] - box[2])) : w * h;
  return L;
}
const inB = (b, x, y) => b && x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3];
const bil = (a, w, u, v) => { const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = y0 * w + x0; return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy; };
function solve4(A, b) { // Gaussian elimination with pivoting; A 4x4 (flat), b 4
  const M = [0, 1, 2, 3].map(r => [A[r * 4], A[r * 4 + 1], A[r * 4 + 2], A[r * 4 + 3], b[r]]);
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null; [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < 4; r++) { const k = M[r][c] / M[c][c]; for (let j = c; j < 5; j++) M[r][j] -= k * M[c][j]; }
  }
  const x = [0, 0, 0, 0]; for (let r = 3; r >= 0; r--) { let s = M[r][4]; for (let j = r + 1; j < 4; j++) s -= M[r][j] * x[j]; x[r] = s / M[r][r]; }
  return x;
}
// centred parameters at fine level: z'_c = c z_c + s, with z_c = z - o
const toC = (T, o) => [T[0], T[1], T[2] + T[0] * o[0] - T[1] * o[1] - o[0], T[3] + T[1] * o[0] + T[0] * o[1] - o[1]];
const fromC = (P, o) => [P[0], P[1], P[2] + o[0] - (P[0] * o[0] - P[1] * o[1]), P[3] + o[1] - (P[1] * o[0] + P[0] * o[1])];

// Lucas-Kanade (forward additive, Gauss-Newton) at one level. K: reference level, C: current level. P: centred params at fine scale.
// Weights: Tukey's biweight, re-scaled every pass from the median leftover difference, so things that move on their own
// (the climber's loose limbs, someone walking past) drop out instead of dragging the line-up with them.
const HB = 64, hist = new Uint32Array(HB + 1);
function lk(K, C, P, iters) {
  const { w, h, f } = K, ox = (w - 1) / 2, oy = (h - 1) / 2;
  let [cr, ci, sr, si] = P; sr *= f; si *= f;
  let res = 9, med = 9, n = 0, cT = 1.5;
  for (let it = 0; it < iters; it++) {
    const A = new Float64Array(16), g = [0, 0, 0, 0]; let sa = 0; n = 0; hist.fill(0);
    for (let y = 1; y < h - 1; y++) {
      const yc = y - oy;
      for (let x = 1; x < w - 1; x++) {
        if (inB(C.box, x, y)) continue;
        const xc = x - ox, u = cr * xc - ci * yc + sr + ox, v = ci * xc + cr * yc + si + oy;
        if (u < 1 || v < 1 || u >= w - 2 || v >= h - 2 || inB(K.box, u, v)) continue;
        const r = bil(K.g, w, u, v) - C.g[y * w + x], ar = Math.abs(r);
        sa += ar; n++; hist[Math.min(HB, (ar * 16) | 0)]++;
        if (ar >= cT) continue;
        const q = 1 - (r / cT) ** 2, wt = q * q;
        const gx = bil(K.gx, w, u, v), gy = bil(K.gy, w, u, v), J = [gx * xc + gy * yc, -gx * yc + gy * xc, gx, gy];
        for (let a = 0; a < 4; a++) { g[a] += wt * J[a] * r; for (let b = a; b < 4; b++) A[a * 4 + b] += wt * J[a] * J[b]; }
      }
    }
    if (n < 30) return null;
    res = sa / n; { let c = 0, i = 0; while (i < HB && c + hist[i] < n / 2) c += hist[i++]; med = (i + .5) / 16; }
    cT = Math.max(.25, 4.685 * 1.4826 * med);
    for (let a = 0; a < 4; a++) for (let b = 0; b < a; b++) A[a * 4 + b] = A[b * 4 + a];
    for (let a = 0; a < 4; a++) A[a * 5] *= 1.0001; A[0] += 1e-3 * n; // tiny damping keeps the zoom steady on plain walls
    if (!TURN) { for (let a = 0; a < 4; a++) A[a * 4 + 1] = A[4 + a] = 0; A[5] = 1; g[1] = 0; } // no turning: see TURN
    const d = solve4(A, g.map(x => -x)); if (!d) return null;
    cr += d[0]; ci += d[1]; sr += d[2]; si += d[3];
    if (Math.abs(d[2]) + Math.abs(d[3]) < .01 && Math.abs(d[0]) + Math.abs(d[1]) < 1e-4) break;
  }
  return { P: [cr, ci, sr / f, si / f], res, med, n, share: n / Math.max(1, K.w * K.h) };
}
// robust (median) leftover difference of C against K under transform T (uncentred, fine pixels), at the fine level
const MB = 256, mh = new Uint32Array(MB + 1);
function medDiff(K, C, T) {
  const L = K[0], M = C[0], { w, h } = L; let n = 0; mh.fill(0);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (inB(M.box, x, y)) continue; const u = T[0] * x - T[1] * y + T[2], v = T[1] * x + T[0] * y + T[3];
    if (u < 1 || v < 1 || u >= w - 2 || v >= h - 2 || inB(L.box, u, v)) continue;
    mh[Math.min(MB, (Math.abs(bil(L.g, w, u, v) - M.g[y * w + x]) * 64) | 0)]++; n++;
  }
  if (n < 50) return null; let c = 0, i = 0; while (i < MB && c + mh[i] < n / 2) c += mh[i++]; return (i + .5) / 64;
}
// brute-force shift search at the coarsest level around a starting guess (for jumps too big for Lucas-Kanade)
function search(K, C, P, R = 6) {
  const { w, h, f } = K, ox = (w - 1) / 2, oy = (h - 1) / 2, [cr, ci] = P;
  let best = 1e9, bs = [P[2], P[3]];
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const sr = P[2] * f + dx, si = P[3] * f + dy; let s = 0, n = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (inB(C.box, x, y)) continue; const xc = x - ox, yc = y - oy, u = Math.round(cr * xc - ci * yc + sr + ox), v = Math.round(ci * xc + cr * yc + si + oy);
      if (u < 0 || v < 0 || u >= w || v >= h || inB(K.box, u, v)) continue; s += Math.abs(K.g[v * w + u] - C.g[y * w + x]); n++;
    }
    if (n > w * h * .25 && s / n < best) { best = s / n; bs = [sr / f, si / f]; }
  }
  return [cr, ci, bs[0], bs[1]];
}
// line up C onto K starting from T (uncentred, fine pixels). Returns T (K from C) and quality numbers.
function align(K, C, T, doSearch) {
  const o = [(K.W - 1) / 2, (K.H - 1) / 2];
  let P = toC(T, o);
  if (doSearch) P = search(K.at(-1), C.at(-1), P);
  for (let l = LEVELS - 1; l >= 0 && P; l--) { const r = lk(K[l], C[l], P, l ? 8 : 20); if (!r) return null; P = r.P; if (!l) return { T: fromC(P, o), res: r.res, med: r.med, n: r.n, share: r.share }; }
  return null;
}
// TURN: whether the camera may roll. Off: shift and zoom only. On the test videos the real roll stayed within about 3 degrees,
// while a free roll locked onto false turns of 20+ degrees when the camera tipped up to a ceiling (perspective), so it is off.
const TURN = false;
const MAX_TURN = 5 * Math.PI / 180;  // a phone rarely rolls more than this between two key frames; bigger turns are false line-ups (seen on a ceiling with strong lines)
const good = r => r && r.res <= RES_OK && r.share >= MIN_SHARE && scaleOf(r.T) > .7 && scaleOf(r.T) < 1.4 && Math.abs(Math.atan2(r.T[1], r.T[0])) <= MAX_TURN;

// Camera motion is smooth: from one tracked frame to the next (1/30 to 1/10 s) the view rarely shifts more than 15% of the width
// or zooms more than 4%. Bigger jumps are false line-ups (seen when the climber filled most of the picture). App's own limits.
const STEP_MOVE = .15, STEP_ZOOM = .04;
function plausible(T, Texp, w, h) {
  const D = compose(invert(Texp), T), c = apply(D, (w - 1) / 2, (h - 1) / 2);
  return Math.abs(scaleOf(D) - 1) <= STEP_ZOOM && Math.hypot(c.x - (w - 1) / 2, c.y - (h - 1) / 2) / w <= STEP_MOVE;
}
// mean brightness difference with no line-up at all, outside both climber boxes: tells a real shot change from a line-up that is just unsure
function rawDiff(A, B) { const L = A[0], M = B[0]; let s = 0, n = 0; for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { if (inB(L.box, x, y) || inB(M.box, x, y)) continue; s += Math.abs(L.g[y * L.w + x] - M.g[y * L.w + x]); n++; } return n > 50 ? s / n : null; }
export const CUT = .55;          // no line-up found and the background differs by more than this (in standard deviations): a new shot (cuts on the test videos: 0.73-0.75; someone walking past: up to 0.47)
export const MIN_FREE = .3;      // below this share of the picture left as background, the line-up is not trusted

// One tracker per video. step() takes the grey picture of each frame and the climber's box (fine pixels, [x0, x1, y0, y1]) and
// returns T: wall-from-this-frame (fine grey pixels), and how it was found:
// 'key' lined up with the key frame; 'prev' lined up with the previous frame only (then this frame becomes the key);
// 'hold' no trustworthy line-up, but the picture looks like the last one: the camera is assumed still for this frame;
// 'cut' no line-up and the picture changed: a new shot, so a new segment starts (brk = true).
export function makeStab() {
  let key = null, Tk = ID, Tkc = ID, prev = null, Tprev = ID, seg = 0, resTyp = .15;
  return {
    get seg() { return seg; },
    // after a cut, pose.js may place the new segment so that the climber continues where they were
    rebase(Twall) { Tk = Twall; Tkc = ID; Tprev = Twall; },
    step(g, w, h, box) {
      const C = pyramid(g, w, h, box);
      if (!key) { key = prev = C; return { T: ID, how: 'first', res: 0, share: 1, brk: false, seg }; }
      const TprevK = compose(invert(Tk), Tprev);   // where the last frame sat relative to the key: the expected answer
      // a line-up whose leftover difference jumps well above this video's usual is not trusted (someone walking through the shot)
      const ok = (r, Texp) => good(r) && r.res <= Math.max(.08, 2.5 * resTyp) && plausible(r.T, Texp, w, h);
      const fake = D => { const dc = apply(D, (w - 1) / 2, (h - 1) / 2); if (Math.hypot(dc.x - (w - 1) / 2, dc.y - (h - 1) / 2) <= 1.5 && Math.abs(scaleOf(D) - 1) <= .02) return false;
        const m0 = medDiff(prev, C, ID), m1 = medDiff(prev, C, D); return m0 != null && m1 != null && m1 > m0 * .85; };
      let T, brk = false, how = 'key', r = null;
      if (C.free / (w * h) >= MIN_FREE) {
        r = align(key, C, TprevK, false);
        if (!ok(r, TprevK)) { const r2 = align(key, C, TprevK, true); r = ok(r2, TprevK) ? r2 : null; }
        if (r) {
          // a jump of 1.5+ pixels since the last frame must explain the background better than "the camera stayed still";
          // if not, something else moved (someone walking through the shot) and the camera is kept still for this frame
          if (fake(compose(invert(TprevK), r.T))) r = null;
        }
        if (r) {
          Tkc = r.T; T = compose(Tk, Tkc); resTyp += (r.res - resTyp) * .05;
          // keep the key frame fresh when the view has drifted a long way from it
          const sc = scaleOf(Tkc), cxy = apply(Tkc, (w - 1) / 2, (h - 1) / 2), moved = Math.hypot(cxy.x - (w - 1) / 2, cxy.y - (h - 1) / 2) / w;
          if (r.share < .45 || Math.abs(sc - 1) > .15 || moved > .25) { key = C; Tk = T; Tkc = ID; }
        } else {
          let q = align(prev, C, ID, false); if (!ok(q, ID)) { q = align(prev, C, ID, true); if (!ok(q, ID)) q = null; }
          if (q && fake(q.T)) q = null;
          if (q) { T = compose(Tprev, q.T); key = C; Tk = T; Tkc = ID; how = 'prev'; r = q; }
        }
      }
      if (!T) {
        const d = rawDiff(prev, C);
        T = Tprev; r = { res: d ?? 9, share: 0 };
        if (d != null && d > CUT) { how = 'cut'; brk = true; seg++; key = C; Tk = T; Tkc = ID; } else how = 'hold'; // a hold keeps the old key frame
      }
      prev = C; Tprev = T;
      return { T, how, res: Math.round(r.res * 100) / 100, share: Math.round(r.share * 100) / 100, brk, seg };
    }
  };
}

// Browser side: draw a video frame small and grey. k = grey pixels per video pixel (the same across and down).
let cv = null, cx = null;
export function grab(v, W, H) {
  const k = LONG / Math.max(W, H), w = Math.max(16, Math.floor(W * k / 4) * 4), h = Math.max(16, Math.floor(H * k / 4) * 4);
  if (!cv) { cv = document.createElement('canvas'); cx = cv.getContext('2d', { willReadFrequently: true }); }
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'medium';
  cx.drawImage(v, 0, 0, W * k, H * k);
  const d = cx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  return { g, w, h, k };
}
