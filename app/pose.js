// Body tracking with Google MediaPipe Pose Landmarker, running on the phone.
const VER = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const $ = id => document.getElementById(id);
let lm = null, stream = null, raf = 0, rows = [], running = false;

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
  rows.push(row);
  for (const k of ['le', 're']) if (row[k] != null) { const [, b] = J[k]; cx.fillStyle = row[k] > 155 ? '#3ddc84' : '#c8452e'; cx.beginPath(); cx.arc(P(b).x, P(b).y, cx.lineWidth * 2.2, 0, 7); cx.fill(); }
  const f = x => x == null ? '–' : Math.round(x) + '°';
  $('m-live-v').innerHTML = `<span>Elbows ${f(row.le)} / ${f(row.re)}</span><span>Hips ${f(row.lh)} / ${f(row.rh)}</span><span>Knees ${f(row.lk)} / ${f(row.rk)}</span>`;
}

function prep() { rows = []; $('m-res').hidden = true; $('m-stage').hidden = false; $('m-ctl').hidden = false; }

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
  $('m-ctl').hidden = true;
  const good = rows.filter(r => Object.values(r).some((v, i) => i && v != null));
  if (!good.length) { $('m-st').textContent = 'No body was tracked. Film from further back with your whole body in view.'; return; }
  const pick = ks => good.flatMap(r => ks.map(k => r[k])).filter(x => x != null);
  const share = (a, th) => a.length ? Math.round(a.filter(x => x > th).length / a.length * 100) : 0;
  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null;
  const el = pick(['le', 're']), hp = pick(['lh', 'rh']), kn = pick(['lk', 'rk']);
  const s = { frames: good.length, straightArms: share(el, 155), openHips: share(hp, 150), elbowAvg: avg(el), hipAvg: avg(hp), kneeAvg: avg(kn) };
  window.__poseSummary = s;
  const bar = (n, v, u) => `<div class="b"><span>${n}</span><div class="t"><i style="width:${u === '%' ? v : (v || 0) / 1.8}%"></i></div><span>${v ?? '–'}${u}</span></div>`;
  $('m-bars').innerHTML = bar('Straight arms', s.straightArms, '%') + bar('Open hips', s.openHips, '%') + bar('Elbow avg', s.elbowAvg, '°') + bar('Hip avg', s.hipAvg, '°') + bar('Knee avg', s.kneeAvg, '°');
  $('m-res').hidden = false; $('m-st').textContent = `Tracked ${good.length} frames.`;
}

export function stopAll() { running = false; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); stream = null; }
