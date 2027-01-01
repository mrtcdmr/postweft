// A look is one world for a whole film: its ground, what things are made of, how they get there, how words stand in it.
//   const P = F.look("paper");                          // or with your colours: F.look("paper", { main: "#2457C5" })
//   P.ground(x, t);                                     // covers the picture, also under a moving camera
//   P.put(x, u, 540, 900, (o) => P.piece(x, P.disc(0, 0, 160), P.C.main, o));   // u 0…1: how far it has arrived
//   P.line(x, [[100, 1200], [900, 1100]], P.C.ink, 10, u);                      // u: how much of it is there
//   P.words(x, "Tek iplik", 540, 400, 150, { al: "center", maxW: 900, u });     // wraps; size is the largest it may have
//   P.finish(x, t);
// The same scene runs in every look, so changing one word shows the film in another world: python3 make.py looks
// Shapes are lists of points, because scissors, needles and chalk need an outline to follow: P.disc, P.box, or your own.
// P.beat(t) is the time at which things in this look are seen: paper moves eight times a second, like something put by hand.
const fs = require("fs"),
  path = require("path");
const { createCanvas, Path2D } = require("@napi-rs/canvas");
const M = require("./m"),
  T = require("./tex"),
  Y = require("./type"),
  { W, H, LANG } = require("./frame");
const S = Math.min(W, H) / 1080,
  TAU = M.TAU;
const DIR = path.join(__dirname, "../looks");
const names = fs.readdirSync(DIR).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)).sort();

// outlines as points
const box = (cx, cy, w, h, r = 0) => {
  r = Math.min(r, w / 2, h / 2);
  if (r <= 0) return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  const o = [];
  for (const [i, sx, sy] of [[0, 1, -1], [1, 1, 1], [2, -1, 1], [3, -1, -1]])
    for (let k = 0; k <= 6; k++) {
      const a = (i - 1 + k / 6) * (Math.PI / 2);
      o.push([cx + sx * (w / 2 - r) + Math.cos(a) * r, cy + sy * (h / 2 - r) + Math.sin(a) * r]);
    }
  return o;
};
const disc = (cx, cy, r, n = 48) => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * r, cy + Math.sin((i / n) * TAU) * r]);
const shape = (pts, close = true) => {
  const p = new Path2D();
  pts.forEach(([a, b], i) => (i ? p.lineTo(a, b) : p.moveTo(a, b)));
  if (close) p.closePath();
  return p;
};
// the same way with a point every `step` pixels, and the part of it up to u
function walk(pts, step, close = false) {
  const q = close ? [...pts, pts[0]] : pts,
    o = [q[0]];
  for (let i = 1; i < q.length; i++) {
    const [a, b] = q[i - 1],
      [c, d] = q[i],
      n = Math.max(1, Math.round(Math.hypot(c - a, d - b) / step));
    for (let k = 1; k <= n; k++) o.push([M.lerp(a, c, k / n), M.lerp(b, d, k / n)]);
  }
  return o;
}
const upto = (pts, u) => {
  const n = (pts.length - 1) * M.clamp(u),
    i = Math.floor(n),
    o = pts.slice(0, i + 1);
  if (i < pts.length - 1 && n > i) o.push([M.lerp(pts[i][0], pts[i + 1][0], n - i), M.lerp(pts[i][1], pts[i + 1][1], n - i)]);
  return o;
};
const trace = (x, pts) => {
  x.beginPath();
  pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
};
// a seamless sheet of this texture over all that the camera sees; it lies still in the world, not on the glass
function lay(x, c, size, a = 1, op = "source-over") {
  const m = x.getTransform(),
    d = m.a * m.d - m.b * m.c,
    X = [],
    Y = [];
  for (const [u, v] of [[-m.e, -m.f], [W - m.e, -m.f], [-m.e, H - m.f], [W - m.e, H - m.f]]) {
    X.push((m.d * u - m.c * v) / d);
    Y.push((m.a * v - m.b * u) / d);
  }
  x.save();
  x.globalAlpha *= a;
  x.globalCompositeOperation = op;
  for (let j = Math.floor(Math.min(...Y) / size); j * size < Math.max(...Y); j++)
    for (let i = Math.floor(Math.min(...X) / size); i * size < Math.max(...X); i++) x.drawImage(c, i * size, j * size, size + 0.5, size + 0.5);
  x.restore();
}
// a texture that repeats: draw(context, size, random) is called once; what crosses the edge comes in again on the other side
const tile = (key, size, draw) =>
  T.memo("look:" + key, () => {
    const c = createCanvas(size, size);
    draw(c.getContext("2d"), size, M.rng(size + key.length * 31));
    return c;
  });
const again = (size, fn) => {
  for (const a of [-size, 0, size]) for (const b of [-size, 0, size]) fn(a, b);
};
const flood = (x, col) => {
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = col;
  x.fillRect(0, 0, W, H);
  x.restore();
};
const heavy = (role) => Y.weights(role).filter((w) => !w.endsWith("i")).sort().at(-1);
const tools = { M, T, Y, W, H, S, TAU, createCanvas, shape, walk, upto, trace, lay, tile, again, flood };
const made = {};

function look(name, colors = {}) {
  if (!names.includes(name)) throw new Error(`there is no look "${name}"; there are: ${names.join(", ")}`);
  const key = name + JSON.stringify(colors);
  if (made[key]) return made[key];
  const L = require(path.join(DIR, name));
  const bad = Object.keys(colors).find((c) => !(c in L.colors));
  if (bad) throw new Error(`the look "${name}" has no colour "${bad}"; it has: ${Object.keys(L.colors).join(", ")}`);
  const C = { ...L.colors, ...colors },
    own = L.make({ ...tools, C });
  const P = {
    name,
    C,
    S,
    best: L.best,
    never: L.never,
    fonts: L.fonts,
    names: Object.keys(L.colors),
    disc,
    box,
    beat: (t) => (L.step ? Math.floor(t * L.step + 1e-6) / L.step : t),
    finish() {},
    ...own,
  };
  // brings a thing to its place the way things get there in this look. foot: the point it stands on, from its middle
  P.put = (x, u, cx, cy, draw, { foot = [0, 0], i = 0 } = {}) => {
    if (u <= 0) return;
    const q = { x: 0, y: 0, r: 0, k: 1, lift: 0, p: 1, ...(u < 1 ? own.come(M.clamp(u), i) : own.come(1, i)) };
    x.save();
    x.translate(cx + foot[0] + q.x, cy + foot[1] + q.y);
    x.rotate(q.r);
    x.scale(q.k, q.k);
    x.translate(-foot[0], -foot[1]);
    draw({ lift: q.lift, p: q.p, i });
    x.restore();
  };
  // rows of words, as large as they may be and still fit
  P.words = (x, s, px, py, size, { al = "left", maxW = W * 0.84, rows = 3, role = "head", weight = heavy(role), col = C.ink, u = 1, lh = L.leading || 1.08, ls = 0 } = {}) => {
    const say = L.upper ? s.toLocaleUpperCase(LANG) : s,
      f = (z) => Y.font(role, z, weight);
    let z = size,
      list;
    for (; z > 12; z *= 0.94) {
      list = Y.wrap(say.split(/\s+/).map((w, a) => ({ w, a })), f(z), maxW);
      if (list.length <= rows && list.every((r) => Y.wordsLine(r, f(z)).W <= maxW)) break;
    }
    let n = 0;
    const all = list.flat().length;
    list.forEach((r, j) => {
      const { r: q, W: wide } = Y.wordsLine(r, f(z)),
        left = px - (al === "center" ? wide / 2 : al === "right" ? wide : 0);
      for (const w of q) {
        const v = M.clamp(u * (all + 1) - n); // one word after the other
        if (v > 0) own.word(x, w.w, left + w.x, py + j * z * lh, { f: f(z), role, weight, size: z, col, u: v, i: n, wd: w.wd, ls });
        n++;
      }
    });
    return { size: z, rows: list.length, bottom: py + (list.length - 1) * z * lh };
  };
  return (made[key] = P);
}
module.exports = { look, names };
