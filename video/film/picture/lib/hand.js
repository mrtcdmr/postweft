// somebody is there: a hand that puts, takes, pushes and turns, seen from above. Nothing comes or goes by itself any more.
//   F.hand(x, { x: 540, y: 900, k: 1.2, r: 0.2, pose: ["open", "pinch", u], color: "#C98F6B", sleeve: "#22304A" })
// (x, y) is the spot it works with: between the fingertips when it holds, under the middle finger when it pushes or points.
// r turns it around that spot; at 0 the arm comes from below. side: "left" is the other hand. A pose is a name, or two names
// and how far it is from one to the other. Without `color` it is one dark shape: right for its shadow (F.light, shade) or for
// hands against the light. How it looks close up (rings, nails, a glove, the pen in it) is drawn for the film: it gives back
// the fingertips, the knuckles and the wrist in the coordinates of the picture's current transform.
const M = require("./m");
// per finger from the thumb on: how far it is spread (degrees from straight ahead) and how far its two joints are bent.
// Seen from above, a bent finger looks shorter: bend 0 is its whole length, 1 is folded under the hand
const POSES = {
  open: [[-58, 0.0], [-17, 0.02], [-3, 0.0], [10, 0.03], [25, 0.06]],
  flat: [[-34, 0.05], [-6, 0.0], [-1, 0.0], [4, 0.0], [10, 0.02]],
  push: [[-40, 0.15], [-7, 0.12], [-1, 0.08], [5, 0.12], [12, 0.2]],
  pinch: [[-13, 0.0], [5, 0.3], [6, 0.52], [13, 0.62], [22, 0.7]],
  hold: [[-24, 0.0], [-3, 0.28], [2, 0.26], [8, 0.34], [16, 0.45]],
  point: [[-20, 0.42], [-3, 0.0], [2, 0.74], [8, 0.78], [15, 0.8]],
  fist: [[-6, 0.45], [-5, 0.8], [0, 0.78], [6, 0.8], [12, 0.82]],
};
// where a finger begins on the hand, how long and how thick it is; the middle of the wrist is (0, 0), the hand points up
const FINGERS = [
  { x: -50, y: -52, len: 104, w: 41 },
  { x: -48, y: -146, len: 108, w: 35 },
  { x: -14, y: -156, len: 122, w: 36 },
  { x: 21, y: -148, len: 112, w: 34 },
  { x: 52, y: -128, len: 86, w: 29 },
];
const pose = (p) => {
  const get = (n) => POSES[n] || (() => { throw new Error(`F.hand has no pose "${n}"; it has: ${Object.keys(POSES).join(", ")}`); })();
  if (typeof p === "string") return get(p);
  const [a, b, u = 0] = [get(p[0]), get(p[1]), p[2]];
  return a.map((f, i) => f.map((v, j) => M.lerp(v, b[i][j], M.clamp(u))));
};
function shape(p) {
  const f = pose(p).map(([deg, bend], i) => {
    const { x, y, len, w } = FINGERS[i],
      r = deg * M.D2R,
      l = len * (1 - bend),
      half = l * 0.52,
      in_ = i ? 0.14 : 0.35, // the last joint leans in a little
      s = i ? Math.sign(-deg || 1) * in_ * Math.min(1, Math.abs(deg) / 20) : in_,
      mid = [x + Math.sin(r) * half, y - Math.cos(r) * half],
      tip = [mid[0] + Math.sin(r + s) * (l - half), mid[1] - Math.cos(r + s) * (l - half)];
    return { root: [x, y], mid, tip, w, bend, r: r + s };
  });
  const [t, i, m] = f;
  const spot = { pinch: [(t.tip[0] + i.tip[0]) / 2, (t.tip[1] + i.tip[1]) / 2 - 8] }[Array.isArray(p) ? p[M.clamp(p[2]) < 0.5 ? 0 : 1] : p];
  return { f, spot: spot || [m.tip[0], m.tip[1]] };
}
// between two poses the spot must not jump, so it is worked out for both and mixed
const spotOf = (p) => {
  if (typeof p === "string") return shape(p).spot;
  const [a, b] = [shape(p[0]).spot, shape(p[1]).spot],
    u = M.clamp(p[2] ?? 0);
  return [M.lerp(a[0], b[0], u), M.lerp(a[1], b[1], u)];
};
// a finger: round at the end, a little thinner towards the tip
function limb(x, pts, a, b) {
  const n = 9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p, q] = [pts[i], pts[i + 1]];
    for (let j = 0; j <= n; j++) {
      const u = (i + j / n) / (pts.length - 1),
        v = j / n;
      const r = M.lerp(a, b, u) / 2;
      x.moveTo(M.lerp(p[0], q[0], v) + r, M.lerp(p[1], q[1], v));
      x.arc(M.lerp(p[0], q[0], v), M.lerp(p[1], q[1], v), r, 0, M.TAU);
    }
  }
}
const palm = (x) => {
  x.moveTo(-40, 26);
  x.bezierCurveTo(-52, -10, -74, -38, -70, -76);
  x.bezierCurveTo(-68, -112, -70, -140, -62, -152);
  x.bezierCurveTo(-46, -172, 30, -174, 50, -150);
  x.bezierCurveTo(68, -142, 70, -122, 68, -100);
  x.bezierCurveTo(64, -56, 44, -20, 42, 26);
  x.closePath();
};
function hand(x, { x: X, y: Y, k = 1, r = 0, pose: p = "open", side = "right", color = null, sleeve = null, arm = 900, line = null, nail = null }) {
  const { f } = shape(p),
    s = spotOf(p),
    m0 = x.getTransform();
  x.save();
  x.translate(X, Y);
  x.rotate(r);
  x.scale(side === "left" ? -k : k, k);
  x.translate(-s[0], -s[1]);
  const m = x.getTransform();
  const skin = color || "#0B0D14",
    dark = line || (color ? M.rgba("#1A0E0A", 0.38) : null);
  // the arm, wider the farther it goes, and the sleeve over it
  x.fillStyle = skin;
  x.beginPath();
  x.moveTo(-42, 20);
  x.lineTo(43, 20);
  x.lineTo(60, arm);
  x.lineTo(-62, arm);
  x.closePath();
  x.fill();
  const finger = (q, i) => {
    x.beginPath();
    limb(x, [q.root, q.mid, q.tip], q.w * (i ? 1 : 1.25), q.w * 0.8);
    x.fill();
    if (!dark) return;
    x.save();
    x.strokeStyle = dark;
    x.lineCap = "round";
    x.lineWidth = 2.2;
    if (q.bend < 0.5) {
      const c = Math.cos(q.r),
        d = Math.sin(q.r),
        z = q.w * 0.2;
      for (const o of [-3, 3]) {
        x.beginPath();
        x.moveTo(q.mid[0] - c * z + d * o, q.mid[1] - d * z - c * o);
        x.lineTo(q.mid[0] + c * z + d * o, q.mid[1] + d * z - c * o);
        x.stroke();
      }
    }
    if (nail !== false && q.bend < 0.6) {
      x.translate(q.tip[0], q.tip[1]);
      x.rotate(q.r);
      x.fillStyle = nail || M.rgba("#FFFFFF", 0.32);
      x.beginPath();
      x.roundRect(-q.w * 0.24, -q.w * 0.3, q.w * 0.48, q.w * 0.5 * (1 - q.bend * 0.8), q.w * 0.18);
      x.fill();
    }
    x.restore();
  };
  // a thin gap between the fingers keeps them apart when they lie next to each other
  const gap = (q) => {
    if (!dark) return;
    x.save();
    x.strokeStyle = dark;
    x.lineWidth = 5;
    x.beginPath();
    limbLine(x, q);
    x.stroke();
    x.restore();
  };
  // nothing of those lines may stick out of the hand
  x.save();
  x.beginPath();
  f.forEach((q, i) => limb(x, [q.root, q.mid, q.tip], q.w * (i ? 1 : 1.25), q.w * 0.8));
  palm(x);
  x.fill();
  x.clip();
  for (const i of [4, 3, 2, 1]) {
    gap(f[i]);
    x.fillStyle = skin;
    finger(f[i], i);
  }
  x.fillStyle = skin;
  x.beginPath();
  palm(x);
  x.fill();
  if (dark) {
    // knuckles and the sinews behind them
    x.strokeStyle = dark;
    x.lineCap = "round";
    x.lineWidth = 2;
    for (const i of [1, 2, 3, 4]) {
      const [a, b] = f[i].root;
      x.beginPath();
      x.arc(a, b + 8, 9, Math.PI * 1.15, Math.PI * 1.85);
      x.stroke();
    }
  }
  gap(f[0]);
  x.fillStyle = skin;
  finger(f[0], 0);
  x.restore();
  if (sleeve) {
    x.fillStyle = sleeve;
    x.beginPath();
    x.moveTo(-62, 96);
    x.quadraticCurveTo(0, 82, 63, 96);
    x.lineTo(96, arm + 4);
    x.lineTo(-98, arm + 4);
    x.closePath();
    x.fill();
    x.fillStyle = "rgba(0,0,0,.22)"; // the cuff
    x.beginPath();
    x.moveTo(-62, 96);
    x.quadraticCurveTo(0, 82, 63, 96);
    x.lineTo(65, 122);
    x.quadraticCurveTo(0, 108, -65, 122);
    x.closePath();
    x.fill();
  }
  x.restore();
  const i = m0.inverse ? m0.inverse() : null,
    put = ([a, b]) => {
      const [u, v] = [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f];
      return i ? [i.a * u + i.c * v + i.e, i.b * u + i.d * v + i.f] : [u, v];
    };
  return { tips: f.map((q) => put(q.tip)), knuckles: f.map((q) => put(q.root)), wrist: put([0, 0]) };
}
function limbLine(x, q) {
  const c = Math.cos(q.r),
    d = Math.sin(q.r),
    w = q.w * 0.46;
  for (const s of [-1, 1]) {
    x.moveTo(q.root[0] + c * w * s, q.root[1] + d * w * s);
    x.lineTo(q.mid[0] + c * w * s, q.mid[1] + d * w * s);
    x.lineTo(q.tip[0] + c * w * 0.85 * s, q.tip[1] + d * w * 0.85 * s);
  }
}
module.exports = { hand, POSES };
