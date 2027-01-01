// the ball pulls the middle thread of the logo through the warp, the other two follow; it stops where the logo has its point
const F = require("../base");
const { W, H, C, M, Y } = F;
const { wall, swing } = require("./world");
const { E } = M;
const T0 = F.at("close"),
  T1 = F.at("logo");
// the three threads of the official mark (docs/brand/postweft-mark.svg), in its own numbers
const curve = (y) => {
  const p = [];
  for (const [a, b, c, d] of [[[32, y], [68, y - 32], [100, y + 32], [136, y]], [[136, y], [164, y - 24], [186, y - 8], [208, y - 16]]])
    for (let i = p.length ? 1 : 0; i <= 40; i++) {
      const u = i / 40,
        v = 1 - u;
      p.push([0, 1].map((k) => v * v * v * a[k] + 3 * v * v * u * b[k] + 3 * v * u * u * c[k] + u * u * u * d[k]));
    }
  return p;
};
const STRANDS = [
  { y: 76, col: C.paper, w: 15, late: 0.16 },
  { y: 120, col: C.brass, w: 16, late: 0 },
  { y: 164, col: C.red, w: 15, late: 0.3 },
].map((s) => ({ ...s, p: curve(s.y) }));
const K = 4.5,
  AT = { x: W / 2, y: 880 }; // the mark while it is woven: how large, and where its middle is
const START = { x: AT.x + (32 - 120) * K, y: AT.y };
// how far the ball is: it crosses the three warp threads on the beat
const run = (t) => M.keys(t, [[T0, 32], [T0 + 0.5, 72], [T0 + 1, 120], [T0 + 1.25, 168], [T1, 208]]);
const height = (p, X) => {
  const i = Math.max(1, p.findIndex((q) => q[0] >= X));
  const [a, b] = [p[i - 1], p[i]];
  return M.lerp(a[1], b[1], M.clamp((X - a[0]) / (b[0] - a[0] || 1)));
};
// the official lockup: mark at translate(26, 10) scale(0.83), name at 248, 138 in 96 px
const Q = 1.31,
  NAME = Y.font("head", 96 * Q, 700),
  WIDE = Y.width("PostWeft", NAME, -1.5 * Q),
  LEFT = (W - (248 * Q + WIDE - (26 + 26) * Q)) / 2 - (26 + 26) * Q,
  TOP = 690;
const place = (t) => {
  const e = E.io5(M.clamp((t - T1 - 0.22) / 0.62));
  return { e, k: K * (0.83 * Q / K) ** e, x: M.lerp(AT.x, LEFT + (26 + 120 * 0.83) * Q, e), y: M.lerp(AT.y, TOP + (10 + 120 * 0.83) * Q, e) };
};
module.exports = (x, t) => {
  const { e, k, x: cx, y: cy } = place(t),
    X = (v) => cx + (v - 120) * k,
    Z = (v) => cy + (v - 120) * k,
    u = t - T1,
    far = run(t);
  wall(x, 0, { ground: C.ink, warp: null, light: 0.4 });
  x.lineCap = "round";
  // the warp: every thread trembles when the ball goes by
  [72, 120, 168].forEach((v, i) => {
    const hit = [T0 + 0.5, T0 + 1, T0 + 1.25][i],
      come = E.outC(M.clamp((t - T0 + 0.1 - i * 0.05) / 0.4)),
      b = swing(t - hit, 5, 8, 5) + swing(u, 6, 8, 5);
    x.strokeStyle = "rgba(201,150,59,.32)";
    x.lineWidth = 5 * k;
    x.beginPath();
    x.moveTo(X(v), Z(120 - 84 * come));
    x.quadraticCurveTo(X(v + b), Z(120), X(v), Z(120 + 84 * come));
    x.stroke();
  });
  for (const s of STRANDS) {
    const end = u > 0.3 ? 208 : Math.min(208, run(t - s.late * (1 - M.ss(T1 - 0.7, T1, t)))), // all three arrive together, on the beat
      wave = swing(u, 10, 5.5, 3.6);
    if (end <= 32.2) continue;
    x.strokeStyle = s.col;
    x.lineWidth = s.w * k;
    x.lineJoin = "round";
    x.beginPath();
    const pts = [...s.p.filter((q) => q[0] < end), [end, height(s.p, end)]];
    pts.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](X(a), Z(b + wave * Math.sin((Math.PI * (a - 32)) / 176))));
    x.stroke();
  }
  const bx = X(Math.min(208, far)),
    by = Z(height(STRANDS[1].p, Math.min(208, far)));
  // the ball: solid while it moves, the flat point of the logo when it has arrived
  const flat = M.ss(0.2, 0.75, u);
  if (flat < 1) F.three(x, { model: "ball", x: bx, y: by, z: 20, r: M.lerp(34, 9 * k, M.ss(T0 + 0.6, T1 + 0.3, t)), col: C.brass }, { shadow: { wall: -20, a: 0.4, soft: 16 }, light: [-0.55, 0.85, 1.25] });
  if (flat > 0) {
    x.globalAlpha = flat;
    x.fillStyle = C.glow;
    x.beginPath();
    x.arc(bx, by, 9 * k, 0, M.TAU);
    x.fill();
    x.globalAlpha = 1;
  }
  if (e > 0.05) {
    // the name comes out from behind the mark
    const v = E.out5(M.clamp((u - 0.42) / 0.6));
    x.save();
    x.beginPath();
    x.rect(Math.max(LEFT + 236 * Q, X(222)), TOP - 40, W, 400);
    x.clip();
    if (v > 0) Y.text(x, "PostWeft", LEFT + 248 * Q - (1 - v) * 330, TOP + 138 * Q, NAME, C.paper, { ls: -1.5 * Q, a: M.clamp(v * 3) });
    x.restore();
  }
  const line = (s, y, size, col, from, weight = 700) => {
    const v = M.clamp((t - from) / 0.45);
    if (v > 0) Y.text(x, s, W / 2, y + 36 * (1 - E.outC(v)), Y.font("head", size, weight), col, { al: "center", a: v });
  };
  line("Bir fikirden bütün paylaşımlar.", 1096, 52, C.paper, F.L.last.t);
  line("Açık kaynak ve ücretsiz", 1180, 45, C.glow, F.L.last.t + 0.5);
};
module.exports.START = START;
