// animations in the Lottie format (.json) from assets/, for example from lottiefiles.com: mind the licence written there.
// lottie(x, "confetti.json", t - F.at("order"), cx, cy, h): seconds since it started, its middle and its height. Before that
// nothing is drawn, afterwards its last picture stays. o: speed, over: 0.8 (plays it in so many seconds), loop, gone (leaves
// when it is over), a, colors: { "#FF5A5F": F.C.accent } gives it the colours of the film
const fs = require("fs"),
  path = require("path");
const { createCanvas, LottieAnimation } = require("@napi-rs/canvas");
const { clamp, hex } = require("./m");
const DIR = path.join(__dirname, "../../assets");
const name = (v) => "#" + v.slice(0, 3).map((q) => Math.round(clamp(q) * 255).toString(16).padStart(2, "0")).join("");
// calls f with every colour of the file, [red, green, blue, …] from 0 to 1; what f changes in it is changed in the file
function each(q, f) {
  if (!q || typeof q !== "object") return;
  const steps = (p) => (p.k?.[0]?.t === undefined ? [p.k] : p.k.flatMap((k) => [k.s, k.e]).filter(Boolean)); // colours may change over time
  if ((q.ty === "fl" || q.ty === "st") && q.c?.k) steps(q.c).forEach(f);
  if ((q.ty === "gf" || q.ty === "gs") && q.g?.k?.k)
    for (const v of steps(q.g.k))
      for (let i = 0; i < q.g.p; i++) {
        const c = v.slice(4 * i + 1, 4 * i + 4); // place, red, green, blue
        f(c);
        v.splice(4 * i + 1, 3, ...c);
      }
  if (q.ty === 1 && typeof q.sc === "string") {
    const c = hex(q.sc).map((v) => v / 255);
    f(c);
    q.sc = name(c);
  }
  for (const v of Object.values(q)) each(v, f);
}
const open = new Map();
function get(file, colors) {
  const key = file + JSON.stringify(colors);
  if (open.has(key)) return open.get(key);
  if (/\.lottie$/i.test(file)) throw new Error(`${file}: this is the packed form; download the animation as "Lottie JSON" instead`);
  const f = path.join(DIR, file);
  if (!fs.existsSync(f)) throw new Error(`the animation ${file} is not in assets/`);
  const data = JSON.parse(fs.readFileSync(f, "utf8")),
    there = new Set(),
    to = Object.fromEntries(Object.entries(colors).map(([a, b]) => [name(hex(a).map((v) => v / 255)), hex(b).map((v) => v / 255)]));
  if (!data.layers) throw new Error(`${file} is not a Lottie animation`);
  each(data, (c) => {
    const n = name(c);
    there.add(n);
    if (to[n]) c.splice(0, 3, ...to[n]);
  });
  for (const n of Object.keys(to)) if (!there.has(n)) throw new Error(`${file} has no colour ${n}; it has: ${[...there].join(", ")}`);
  const a = LottieAnimation.loadFromData(JSON.stringify(data));
  open.set(key, a);
  return a;
}
function lottie(x, file, s, cx, cy, h, { speed = 1, over, loop = false, gone = false, a = 1, colors = {} } = {}) {
  const m = get(file, colors),
    long = over || m.duration / speed;
  if (s < 0 || (gone && !loop && s >= long)) return;
  const u = loop ? (s / long) % 1 : Math.min(1, s / long),
    w = (h * m.width) / m.height,
    // the player knows nothing of translate, rotate, clip and globalAlpha, so it gets a canvas of its own, as sharp as needed
    q = x.getTransform(),
    k = Math.min(4, Math.max(0.1, Math.hypot(q.a, q.b), Math.hypot(q.c, q.d))),
    c = createCanvas(Math.max(1, Math.ceil(w * k)), Math.max(1, Math.ceil(h * k)));
  m.seekFrame(Math.min(m.frames - 0.01, u * m.frames)); // the very last moment is empty in many files
  m.render(c.getContext("2d"), { x: 0, y: 0, width: c.width, height: c.height });
  x.save();
  x.globalAlpha *= a;
  x.drawImage(c, cx - w / 2, cy - h / 2, w, h);
  x.restore();
}
module.exports = { lottie };
