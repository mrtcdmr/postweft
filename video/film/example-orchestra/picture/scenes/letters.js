// "bütün orkestra çalsın.": three words of solid letters, and ideas rain on them. Every ball that hits a letter is a note
const F = require("../base");
const { W, H, C, M, Y } = F;
const { wall, swing } = require("./world");
const { E } = M;
const T0 = F.at("turn");
const ROWS = ["bütün", "orkestra", "çalsın."];
const SIZE = Y.fit("orkestra", (s) => Y.font("head", s, 800), 260, 930),
  MID = [470, 735, 1000];
const box = (d) => {
  const n = d.match(/-?\d+(\.\d+)?/g).map(Number),
    xs = n.filter((_, k) => k % 2 === 0),
    ys = n.filter((_, k) => k % 2);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
// where every letter is: the balls bounce off the letters themselves
const LETTERS = ROWS.map((s, j) =>
  Y.outline(s, "head", SIZE, 800, { al: "center" }).glyphs.filter((g) => g.d).map((g) => {
    const [a, b, c, d] = box(g.d);
    return { x: W / 2 + (a + c) / 2, y: MID[j] + SIZE * 0.35 + (b + d) / 2, w: c - a, h: d - b };
  }),
);
const STRINGS = [
  { x: 250, y: 1330, turn: 0.28, len: 420, col: C.paper },
  { x: 830, y: 1330, turn: -0.28, len: 420, col: C.glow },
  { x: 540, y: 1560, turn: 0, len: 560, col: C.paper },
];
const r = M.rng(11),
  COUNT = 36;
const rain = F.physics("rain", {
  from: "turn+0.25",
  seconds: 2.4,
  gravity: 4200,
  still: [
    ...LETTERS.flat().map((l) => ({ x: l.x, y: l.y, w: l.w, h: l.h, corner: 40, bounce: 0.6, grip: 0.1 })),
    ...STRINGS.map((s) => ({ x: s.x, y: s.y, w: s.len, h: 18, turn: s.turn, corner: 8, bounce: 1.15, grip: 0.1 })),
  ],
  move: Array.from({ length: COUNT }, (_, i) => {
    const size = { r: 21 + 15 * r(), bounce: 0.72, grip: 0.15 };
    if (i % 5 > 2) {
      // from the wings, on to the strings
      const s = i % 2 ? 1 : -1;
      return { ...size, x: 540 - s * 600, y: 1040 + 120 * r(), vx: s * (520 + 700 * r()), vy: -500 - 300 * r(), after: 0.02 + i * 0.03 };
    }
    const x = 120 + 840 * ((i * 0.618 + 0.13) % 1);
    return { ...size, x, y: -60, vy: 1500, vx: (x - 540) * 1.9 + (r() - 0.5) * 420 + 260 * (i % 2 ? 1 : -1), after: i * 0.042 };
  }),
});
const COLS = ["#C9963B", "#C9963B", "#EFE6D5", "#1E1713", "#C9963B"];
module.exports = (x, t) => {
  const u = t - T0;
  wall(x, 5400 + u * 60, { ground: C.red, warp: "rgba(30,23,19,.28)", light: 0.8 });
  const hits = rain.hits.filter((h) => h.t <= t && t - h.t < 0.8);
  const list = ROWS.map((s, j) => {
    const v = u - j * 0.125,
      e = E.outB(M.clamp(v / 0.34), 1.3);
    return {
      model: "letters",
      text: s,
      role: "head",
      weight: 800,
      size: SIZE,
      depth: 62,
      bevel: 5,
      col: "#FBF1DD",
      side: C.brass,
      rough: 0.5,
      x: W / 2,
      y: MID[j],
      z: M.lerp(900, 0, e),
      tilt: 0.1 * Math.sin(u * 1.3 + 0.6),
      turn: 0.16 * Math.sin(u * 1.1 - 0.9),
      each: LETTERS[j].map((l) => {
        let [y, roll] = [0, 0];
        for (const h of hits)
          if (Math.abs(h.x - l.x) < l.w / 2 + 34 && Math.abs(h.y - (l.y - l.h / 2)) < 60) {
            y += swing(t - h.t, 46 * h.force ** 0.6, 6, 6);
            roll += swing(t - h.t, 0.2 * h.force ** 0.6 * Math.sign(h.x - l.x || 1), 6, 6);
          }
        return { y: Math.max(-30, Math.min(40, y)), roll };
      }),
    };
  });
  for (const s of STRINGS) {
    let bend = 0;
    for (const h of hits) if (Math.hypot(h.x - s.x, h.y - s.y) < s.len / 2 && Math.abs((h.y - s.y) * Math.cos(s.turn) - (h.x - s.x) * Math.sin(s.turn)) < 66) bend += swing(t - h.t, 44 * h.force, 8, 5);
    const v = E.outB(M.clamp((u - 0.2) / 0.4));
    list.push({ model: "string", x: s.x, y: s.y + 700 * (1 - v), roll: s.turn, len: s.len, thick: 10, peg: 22, col: s.col, bend });
  }
  for (const b of rain(t)) if (b.y > -60 && b.y < H + 60) list.push({ model: "ball", x: b.x, y: b.y, z: 24, r: b.r, col: COLS[b.i % 5], metal: b.i % 5 < 2 || b.i % 5 === 4 ? 0.95 : 0, rough: b.i % 5 === 3 ? 0.25 : 0.24, coat: b.i % 5 > 1 ? 0.6 : 0 });
  F.three(x, list, { shadow: { wall: -60, a: 0.36, soft: 26, col: "#2A0A06" }, light: [-0.55, 0.85, 1.25] });
};
