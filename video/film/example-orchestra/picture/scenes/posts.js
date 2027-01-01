// the whole wall is full of posts; they turn over in rings, then all of it draws together into the one ball
const F = require("../base");
const { W, H, C, M } = F;
const { wall, post, BACK } = require("./world");
const { E } = M;
const T0 = F.at("turn+4"),
  END = F.at("close");
const [COLS, ROWS, S, P] = [5, 9, 192, 214];
const LOOK = [
  ["picture", { ground: C.red, body: "#F4E9D3", steam: C.glow }],
  ["text", { ground: "#FBF6EA", lines: ["Bugün", "erken açtık,", "gel."] }],
  ["video", { ground: "#2A4A46", body: C.glow, steam: "#F4E9D3" }],
  ["picture", { ground: C.glow, body: C.red, steam: C.ink }],
  ["text", { ground: C.red, ink: "#FBF6EA", accent: C.glow }],
  ["picture", { ground: "#EFE6D5", body: "#2A4A46", steam: C.red }],
  ["video", { ground: C.brass, body: "#FBF6EA", steam: C.ink }],
  ["text", { ground: "#2A4A46", ink: "#FBF6EA", accent: C.glow, lines: ["Bir fincan,", "bir pencere,", "sabah."] }],
];
const small = {}; // the posts of this wall are small and stand still
const face = (i) =>
  (small[i] ||= (() => {
    const c = F.createCanvas(260, 260),
      y = c.getContext("2d");
    y.imageSmoothingQuality = "high";
    y.drawImage(i < 0 ? BACK : post("wall" + i, LOOK[i][0], { ...LOOK[i][1], u: 2 }), 0, 0, 260, 260);
    return c;
  })());
const cells = [];
for (let j = 0; j < ROWS; j++)
  for (let i = 0; i < COLS; i++) {
    const [a, b] = [i - (COLS - 1) / 2, j - (ROWS - 1) / 2];
    cells.push({ x: W / 2 + a * P, y: H / 2 + b * P, ring: Math.hypot(a, b * 0.8), n: (i * 3 + j * 5) % LOOK.length, i, j });
  }
const { START: TO } = require("./close"); // here the thread of the logo begins
module.exports = (x, t) => {
  const u = t - T0,
    out = M.clamp((t - (END - 0.62)) / 0.62), // 0 … 1: everything goes into the ball
    near = (c) => Math.hypot(c.x - TO.x, (c.y - TO.y) * 0.8) / 1100, // the nearest go first, like a flock
    gone = (c) => E.ioC(M.clamp(out * 1.5 - near(c) * 0.5));
  wall(x, 0, { ground: C.ink, warp: null, light: 0.4 });
  const zoom = M.lerp(1.5, 1, E.outC(M.clamp(u / 1.1)));
  const list = [];
  for (const c of cells) {
    const v = u - c.ring * 0.13,
      e = E.outB(M.clamp(v / 0.42), 1.2),
      again = E.ioC(M.clamp((u - 1 - c.ring * 0.1) / 0.36)),
      g = gone(c),
      [ax, ay] = [W / 2 + (c.x - W / 2) * zoom - TO.x, H / 2 + (c.y - H / 2) * zoom - TO.y],
      w = 1.5 * g * (1 - 0.3 * g), // round the ball on their way into it
      [X, Y] = [TO.x + (ax * Math.cos(w) - ay * Math.sin(w)) * (1 - g), TO.y + (ax * Math.sin(w) + ay * Math.cos(w)) * (1 - g)],
      back = zoom * (1 - 0.93 * g);
    if (g > 0.985) continue;
    if (X < -200 || X > W + 200 || Y < -200 || Y > H + 200) continue;
    const half = Math.sin(Math.PI * M.clamp(v / 0.42)) + Math.sin(Math.PI * again);
    list.push({ model: "card", w: S, h: S, r: 16, thick: 7, x: X, y: Y, k: back, roll: w * 1.6, z: 120 * half + 60 * Math.exp(-6 * Math.max(0, v)) * (v > 0), turn: Math.PI * (1 - e) + again * Math.PI * 2 + 5 * g, tilt: 0, front: face(again > 0.25 ? (c.n + 3) % LOOK.length : c.n), back: face(-1), side: "#FFFDF6", rough: 0.6 });
  }
  if (out > 0.3) list.push({ model: "ball", x: TO.x, y: TO.y, z: 20, r: 34 * E.outB(M.clamp((out - 0.3) / 0.7), 2.2), col: C.brass });
  F.three(x, list, { shadow: { wall: -40, a: 0.5, soft: 20, col: "#000000" }, light: [-0.5, 0.8, 1.3] });
};
