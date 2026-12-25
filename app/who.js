// Which of the people in the picture is the climber? (25 December 2026)
// Gyms and crags are busy: a tracker that follows "one body" can jump to the person on the next problem, a spotter or a spectator
// without saying so. Send first looks for up to three bodies a few times a second (scan() in pose.js), joins each one up over time
// into a track here, and coaches the track that climbs.
// All cut-offs are this app's own, tuned on World Cup bouldering footage with two climbers and a crowd in the picture.

const GAP = 2500;        // ms a body can be out of sight (behind a hold, a spectator or its own arms) and still be the same track
const MINQ = .4;         // average joint visibility needed to start a new track; below this it is usually a blurred head or a hold
const INV = 2;            // torso more than about 115 degrees from upright: head well below the hips. Real, but far more often the skeleton drawn upside down
const FLIP = 4000;       // ms: a body cannot turn upside down from one frame to the next, so a sudden flip is ignored unless it lasts this long
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
const BODY = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

// one detected body: raw landmarks (0-1), picture size, a transform apply(x, y) and its scale -> { x, y, T, q, ... } in pixels
export function body(raw, W, H, apply, k = 1) {
  const m = (a, b, f) => (raw[a][f] + raw[b][f]) / 2, hx = m(23, 24, 'x') * W, hy = m(23, 24, 'y') * H, sx = m(11, 12, 'x') * W, sy = m(11, 12, 'y') * H;
  const p = apply(hx, hy), limb = Math.hypot(sx - hx, sy - hy);
  const xs = BODY.map(i => raw[i].x * W), ys = BODY.map(i => raw[i].y * H);
  return { x: p.x, y: p.y, bb: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], T: limb * k, a: Math.atan2(sx - hx, hy - sy), q: BODY.reduce((s, i) => s + Math.min(1, raw[i].visibility ?? 1), 0) / BODY.length };
}

// how much two boxes overlap, as a share of the smaller one
const lap = (a, b) => { const w = Math.min(a[1], b[1]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[2], b[2]), s = Math.min((a[1] - a[0]) * (a[3] - a[2]), (b[1] - b[0]) * (b[3] - b[2])); return w > 0 && h > 0 ? w * h / (s || 1) : 0; };

export function makeWho() {
  const tracks = []; let shot = 0;
  return {
    tracks,
    // bodies: the output of body() for everyone in this frame. cut: the video changed shot, so nobody carries over by position.
    // Returns the track number of each body, or -1 (too poorly seen, or the same person found twice).
    step(t, bodies, cut = false) {
      if (cut) { shot++; tracks.forEach(k => k.open = false); }
      const ids = bodies.map(() => -1), pairs = [];
      // the tracker can return the same person twice, once clearly and once badly (even upside down): keep the clearer one
      const worth = b => b.q - (Math.abs(b.a) > INV ? .4 : 0);
      const twin = bodies.map((b, j) => bodies.some((c, m) => m !== j && lap(b.bb, c.bb) > .6 && (worth(c) > worth(b) || (worth(c) === worth(b) && m < j))));
      tracks.forEach((k, i) => {
        if (!k.open || t - k.seen > GAP) return;
        const dt = (t - k.t) / 1000, T = k.T;
        bodies.forEach((b, j) => {
          const d = Math.hypot(b.x - k.x, b.y - k.y) / T, r = b.T / T;
          // a body moves up to about 4 torso lengths a second; its torso looks shorter when it folds or leans away, so size is a loose check
          if (Math.abs(b.a) > INV && turn(b.a, k.a) > 1.2 && t - k.t < FLIP) { if (!twin[j] && lap(b.bb, k.bb) > .3) k.seen = t; return; }
          const same = dt < .4 && lap(b.bb, k.bb) > .6; // a scrambled pose can put the hips in the wrong place, but the body still fills the same part of the picture
          if (!twin[j] && b.q > .2 && (same || d < .7 + Math.min(1.8, 4 * dt) && r > .35 && r < 2)) pairs.push([d + .5 * Math.abs(Math.log(Math.max(.1, r))) - Math.min(.3, k.n / 300), i, j]);
        });
      });
      pairs.sort((a, b) => a[0] - b[0]); const used = new Set();
      for (const [, i, j] of pairs) { if (used.has(i) || ids[j] >= 0) continue; used.add(i); ids[j] = i; }
      bodies.forEach((b, j) => {
        let i = ids[j];
        if (i < 0) {
          if (twin[j] || Math.abs(b.a) > INV || b.q < MINQ || !(b.T > 0)) return;
          i = tracks.length; tracks.push({ open: true, seen: t, shot, fx: b.x, fy: b.y, T: b.T, Ts: [], n: 0, on: 0, qs: 0, from: t, ys: [], xs: [] }); ids[j] = i;
        }
        const k = tracks[i], dt = k.n ? Math.min(1500, t - k.t) : 0;
        k.x = b.x; k.y = b.y; k.bb = b.bb; k.a = b.a; k.seen = k.t = t; k.n++; k.on += dt; k.qs += b.q; if (b.q > MINQ) { k.xs.push(b.x); k.ys.push(b.y); }
        k.Ts.push(b.T); if (k.Ts.length > 45) k.Ts.shift(); k.T = med(k.Ts);
      });
      return ids;
    },
    // how much a track looks like the climber: seen for long, seen well, big in the picture, and moving up or down the wall
    score(i) {
      const k = tracks[i]; if (!k || k.n < 5) return 0;
      const r = a => { const b = a.slice().sort((x, y) => x - y); return b.length < 5 ? 0 : b[Math.floor(b.length * .95)] - b[Math.floor(b.length * .05)]; };
      const climb = Math.min(3, (r(k.ys) + .3 * r(k.xs)) / k.T);
      return k.on / 1000 * (k.qs / k.n) * k.T * (.25 + climb);
    },
    // the same climber can be split into several tracks (out of sight for longer, or a new shot): collect the parts that do not overlap
    // in time and either carry on from the same place on the wall or belong to another shot. Returns a Set of track numbers.
    group(b) {
      const set = new Set([b]); if (!tracks[b]) return set;
      const near = (a, c) => { const [p, q] = a.from < c.from ? [a, c] : [c, a]; return p.t <= q.from + 100 && (p.shot !== q.shot || Math.hypot(q.fx - p.x, q.fy - p.y) < 2 * Math.max(p.T, q.T)) && p.T / q.T > .5 && p.T / q.T < 2; };
      const order = tracks.map((k, i) => i).filter(i => i !== b).sort((x, y) => this.score(y) - this.score(x));
      for (let again = true; again;) { again = false; for (const i of order) if (!set.has(i) && tracks[i].n >= 5) {
        const k = tracks[i], G = [...set].map(j => tracks[j]); if (G.some(g => g.from <= k.t && k.from <= g.t)) continue;
        // only the neighbours in time decide
        const prev = G.filter(g => g.t < k.from).sort((x, y) => y.t - x.t)[0], next = G.filter(g => g.from > k.t).sort((x, y) => x.from - y.from)[0];
        if ((prev && near(prev, k)) || (next && near(k, next))) { set.add(i); again = true; } } }
      return set;
    },
    best() { let b = -1, s = 0; tracks.forEach((k, i) => { const v = this.score(i); if (v > s) { s = v; b = i; } }); return b; }
  };
}
