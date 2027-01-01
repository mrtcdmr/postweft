// the idea falls out of its word and plays: strings, bars, and then the first posts
const F = require("../base");
const { W, H, C, M, Y } = F;
const { R, HOP, WARP, SIZE, ROW1, ROW2, word, dot, ball, hits, cam, wall, thread, POSTS, BACK, swing } = require("./world");
const { E } = M;
const COLS = [C.ink, C.brass, C.red];
const LAST = hits.at(-1),
  UP = 8.3, // the last string throws the ball up …
  DOWN = F.at("turn"); // … and it comes down through the paper
const CARDS = hits.filter((h) => h.kind === "post").map((h, i) => ({ ...h, s: 440, cx: [300, 780, 300][i], cy: h.y + 220 + 4, what: ["text", "picture", "video"][i], id: ["a", "b", "c"][i], wx: [778, 292, 778][i], wy: h.by + 470 }));
const say = (id) => F.L[id].words.map((w) => w.w).join(" "),
  BIG = Math.min(...CARDS.map((c) => Y.fit(say(c.id), (s) => Y.font("head", s, 700), 124, 450)));
let n = 0;
const STRINGS = hits.filter((h) => h.kind === "string").map((h) => {
  const l = WARP.findLast((q) => q < h.x),
    r = WARP.find((q) => q > h.x),
    k = Math.tan(h.turn);
  return { ...h, cx: (l + r) / 2, cy: h.y + ((l + r) / 2 - h.x) * k, len: (r - l) / Math.cos(h.turn), at: (h.x - (l + r) / 2) / (r - l), col: COLS[n++ % 3] };
});
// where the ball is: on its way, held by the last string for a moment, then towards the viewer and back
function where(t) {
  if (t < HOP) {
    const u = t / HOP;
    return { x: dot.x, y: dot.y - 3 * Math.abs(Math.sin(u * M.TAU * 1.5)) * u, z: 0, r: dot.r * (1 + 0.12 * E.outC(u)), n: 0 };
  }
  if (t < LAST.t) return { ...ball(t), z: 0, r: M.lerp(dot.r * 1.12, R, M.ss(HOP, HOP + 0.45, t)) };
  if (t < UP) return { x: LAST.bx, y: LAST.by + 96 * Math.sin((Math.PI * (t - LAST.t)) / (UP - LAST.t)), z: 0, r: R, n: hits.length, held: true };
  const u = M.clamp((t - UP) / (DOWN - UP));
  return { x: LAST.bx, y: M.lerp(LAST.by, cam(t), E.outC(M.clamp(u * 1.4))), z: 3150 * 4 * u * (1 - u), r: R, n: hits.length + 1 };
}
module.exports = (x, t) => {
  const cy = cam(t),
    sy = (y) => y - cy + H / 2,
    b = where(t);
  wall(x, cy);
  // the first words. The letter that loses its dot bows and springs back
  if (sy(ROW2) > -40) {
    Y.text(x, "Ortaya bir", W / 2, sy(ROW1), Y.font("head", SIZE * 0.92, 700), C.ink, { al: "center" });
    word.glyphs.forEach((g, i) => {
      const u = t - HOP - Math.abs(i - 1) * 0.02,
        dip = i < 5 ? swing(u, i === 1 ? 0.16 : 0.05, 4, 6) : 0;
      x.save();
      x.translate(W / 2, sy(ROW2));
      x.scale(1, 1 - dip);
      x.fillStyle = C.ink;
      x.fill(i === 1 ? dot.stem : g.p);
      x.restore();
    });
  }
  // the words of the posts
  for (const c of CARDS) {
    const u = t - c.t;
    if (u < 0 || sy(c.wy) < -60 || sy(c.wy) > H + 200) continue;
    const o = Y.outline(say(c.id), "head", BIG, 700, { al: "center" });
    o.glyphs.forEach((g, i) => {
      const v = u - Math.abs(i - 1) * 0.022;
      if (v < 0) return;
      x.save();
      x.translate(c.wx, sy(c.wy) + 34 * (1 - E.outB(M.clamp(v / 0.22))) + swing(v, 9, 9, 6));
      x.globalAlpha = M.clamp(v / 0.06);
      x.fillStyle = C.ink;
      x.fill(g.p);
      x.restore();
    });
  }
  // the thread that the ball pulls behind it: an arc at first, then it is tight
  const stops = [[dot.x, dot.y], ...hits.map((h) => [h.x, h.y])],
    done = Math.min(b.n, hits.length);
  for (let i = 0; i < done; i++) {
    const [[ax, ay], [bx, by]] = [stops[i], stops[i + 1]];
    if (sy(Math.max(ay, by)) < -60) continue;
    const from = i ? hits[i - 1].t : HOP,
      u = t - hits[i].t,
      loose = Math.exp(-7 * u) * Math.cos(M.TAU * 3.1 * u);
    thread(x, (p) => {
      for (let k = 0; k <= 24; k++) {
        const v = k / 24,
          q = ball(M.lerp(from, hits[i].t - 1e-4, v)),
          [X, Z] = [M.lerp(ax, bx, v), M.lerp(ay, by, v)];
        p[k ? "lineTo" : "moveTo"](M.lerp(X, q.x, loose), sy(M.lerp(Z, q.y, loose)));
      }
    }, C.brass, 5);
  }
  if (b.n >= 0 && t > HOP && t < LAST.t)
    thread(x, (p) => {
      const from = b.n ? hits[b.n - 1].t : HOP;
      for (let k = 0; k <= 24; k++) {
        const v = k / 24,
          q = ball(M.lerp(from, t, v)),
          s = 1 - v; // it starts where it is tied, not in the middle of the ball
        const a = stops[b.n];
        p[k ? "lineTo" : "moveTo"](M.lerp(q.x, a[0], s ** 8), sy(M.lerp(q.y, a[1], s ** 8)));
      }
    }, C.brass, 5);
  // everything with depth: one light, one shadow
  const near = (y, r) => sy(y) > -r && sy(y) < H + r,
    list = [];
  for (const s of STRINGS) if (near(s.cy, 190)) list.push({ model: "string", x: s.cx, y: sy(s.cy), roll: s.turn, len: s.len, at: s.at, col: s.col, thick: 10, bend: swing(t - s.t, 34 * s.force), ring: swing(t - s.t, 7 * s.force, 14, 6), peg: 21 });
  for (const s of hits.filter((h) => h.kind === "bar")) {
    const u = t - s.t,
      d = swing(u, 15, 7, 7);
    if (near(s.y, 120)) list.push({ model: "bar", x: s.x - 17 * Math.sin(s.turn), y: sy(s.y) + 17 * Math.cos(s.turn) + d, roll: s.turn + swing(u, 0.09, 7, 7), w: 156 });
  }
  for (const c of CARDS) {
    if (!near(c.cy, 420)) continue;
    const u = t - c.t,
      v = M.clamp(u / 0.62),
      e = u < 0 ? 0 : E.outB(v, 1.1),
      sway = swing(u - 0.3, 0.05, 1.6, 2.4);
    list.push({ model: "card", w: c.s, h: c.s, r: 26, thick: 12, x: c.cx, y: sy(c.cy) + swing(u, 22, 3, 7), z: 230 * Math.sin(Math.PI * M.clamp(v * 1.05)), tilt: Math.PI * (1 - e), roll: (u < 0 ? c.turn * 0.35 : M.lerp(c.turn * 0.35, 0.02 * (c.cx > 540 ? 1 : -1), v)) + sway, front: POSTS[c.what](u), back: BACK, side: "#FFFDF6", rough: 0.6 });
  }
  if (sy(LAST.y) < H + 200) {
    const press = b.held ? b.y - LAST.by : 0;
    list.push({ model: "string", x: 540, y: sy(LAST.y), roll: 0, len: 760, at: 0, col: C.red, thick: 13, peg: 27, bend: b.held ? press : swing(t - UP, -52, 7, 3.4), ring: b.held ? 0 : swing(t - UP, 10, 13, 5) });
  }
  if (t < DOWN) list.push({ model: "ball", x: b.x, y: sy(b.y), z: b.z + 6, r: b.r });
  F.three(x, list, { shadow: { wall: -46, a: 0.3, soft: 22, col: "#3A2412" }, light: [-0.55, 0.85, 1.25] });
};
