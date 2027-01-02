// everything a scene needs in one object: const F = require("../base")
const fs = require("fs"),
  path = require("path");
const { createCanvas, loadImage, Image, Path2D } = require("@napi-rs/canvas");
const frame = require("./lib/frame"),
  M = require("./lib/m"),
  T = require("./lib/tex"),
  Y = require("./lib/type"),
  K = require("./lib/say"),
  rig = require("./lib/rig"),
  recorded = require("./lib/person"),
  gpu = require("./lib/gpu"),
  { transition } = require("./lib/through"),
  solid = require("./lib/solid"),
  { lottie } = require("./lib/lottie"),
  falling = require("./lib/physics"),
  { light, mood } = require("./lib/light"),
  space = require("./lib/depth"),
  { fold, trace } = require("./lib/fold"),
  { hand } = require("./lib/hand"),
  { look } = require("./lib/look");
const { film, WORK, W, H } = frame;
const ROOT = path.join(__dirname, "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, "build", WORK, f), "utf8"));
if (!fs.existsSync(path.join(ROOT, "build", WORK, "cues.json")))
  throw new Error("no timing yet; go through make.py, for example: python3 make.py still 0");
// an eased radius can pass below zero for a moment; draw nothing instead of stopping
{
  const P = Object.getPrototypeOf(createCanvas(1, 1).getContext("2d")),
    { arc, ellipse } = P;
  P.arc = function (x, y, r, ...q) {
    return arc.call(this, x, y, Math.max(0, r), ...q);
  };
  P.ellipse = function (x, y, r, s, ...q) {
    return ellipse.call(this, x, y, Math.max(0, r), Math.max(0, s), ...q);
  };
}
const cues = read("cues.json"),
  mk = cues.marks; // story marks in seconds: mk.turn
// lines of the script by id: L.a = { t, end, until, voice, words: [{ w, a, b }] }
const L = Object.fromEntries(cues.lines.map((l) => [l.id, l]));
for (const l of cues.lines) for (const w of l.words) w.w = w.w.replace(/'/g, "’");
// seconds, or a mark with an offset: at("turn+0.5")
const at = (v) => {
  const m = typeof v === "string" && /^\s*([\p{L}_][\p{L}\p{N}_]*)\s*(?:([+-])\s*([\d.]+))?\s*$/u.exec(v);
  if (!m && !Number.isFinite(+v)) throw new Error(`"${v}" is neither seconds nor a mark like "turn+0.5"`);
  if (!m) return +v;
  if (!(m[1] in mk)) throw new Error(`film.json has no mark "${m[1]}"`);
  return mk[m[1]] + (m[2] ? +(m[2] + m[3]) : 0);
};
// how loud a narrator is at time t, 0…1 (voice as in film.json "voices"); 0 before the sound is built
let loud = {};
try {
  loud = read("env.json");
} catch {}
const env = (voice, t) => {
  const a = loud["v" + voice];
  if (!a) return 0;
  const i = t * loud.rate,
    k = Math.floor(i);
  return k < 0 || k + 1 >= a.length ? 0 : M.lerp(a[k], a[k + 1], i - k);
};
// pictures from assets/, by file name: F.img["ekran.png"] (loaded before the first frame)
const img = {};
async function load() {
  const dir = path.join(ROOT, "assets");
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    if (/\.(png|jpe?g|webp|svg)$/i.test(f) && !img[f]) {
      img[f] = await loadImage(path.join(dir, f));
      if (/svg$/i.test(f)) {
        const k = 2400 / Math.max(img[f].width, img[f].height); // sharp at any size on screen
        [img[f].width, img[f].height] = [img[f].width * k, img[f].height * k];
      }
    }
  await falling.ready(at);
}
// a real video from film.json "clips" (clips.py takes it apart): F.clip(x, "demo", t - F.at("proof"), 90, 300, 900, 1200, { r: 40 })
// u: seconds since it began; before that its first picture stands still, after its end the last one.
// o: fit "cover" fills the frame, "contain" shows all of it; r round corners; speed; loop
const clips = {},
  shown = new Map(); // the last pictures, because a slow video shows each of them more than once
function clip(x, name, u, X, Y, w, h, { fit = "cover", r = 0, speed = 1, loop = false } = {}) {
  if (!film.clips?.[name]) throw new Error(`film.json has no clip "${name}"; it has: ${Object.keys(film.clips || {}).join(", ") || "none"}`);
  const box = path.join(ROOT, "build/clips", name),
    c = (clips[name] ||= JSON.parse(fs.readFileSync(path.join(box, "clip.json"), "utf8")));
  let n = Math.floor(u * speed * c.fps + 1e-6);
  n = loop ? ((n % c.count) + c.count) % c.count : M.clamp(n, 0, c.count - 1);
  const f = path.join(box, `${String(n).padStart(5, "0")}.jpg`);
  let i = shown.get(f);
  if (!i) {
    i = new Image();
    i.src = fs.readFileSync(f);
    shown.set(f, i);
    if (shown.size > 6) shown.delete(shown.keys().next().value);
  }
  const k = (fit === "contain" ? Math.min : Math.max)(w / c.w, h / c.h),
    [sw, sh] = fit === "contain" ? [c.w, c.h] : [w / k, h / k],
    [dw, dh] = fit === "contain" ? [c.w * k, c.h * k] : [w, h],
    [dx, dy] = [X + (w - dw) / 2, Y + (h - dh) / 2];
  x.save();
  x.imageSmoothingQuality = "high";
  if (r) {
    x.beginPath();
    x.roundRect(dx, dy, dw, dh, r);
    x.clip();
  }
  x.drawImage(i, (c.w - sw) / 2, (c.h - sh) / 2, sw, sh, dx, dy, dw, dh);
  x.restore();
}
// a vector logo from assets/: its paths, to colour, fill in part or move one by one
const svgs = {};
function svg(f) {
  if (svgs[f]) return svgs[f];
  const s = fs.readFileSync(path.join(ROOT, "assets", f), "utf8"),
    num = (k) => parseFloat((new RegExp(`<svg[^>]*\\s${k}="([^"]+)"`).exec(s) || [])[1]);
  const box = (/viewBox="([^"]+)"/.exec(s)?.[1].split(/[\s,]+/) || [0, 0, num("width"), num("height")]).map(Number);
  const paths = [...s.matchAll(/<path\b[^>]*>/g)].map(([tag]) => {
    const get = (k) => new RegExp(`\\s${k}="([^"]+)"`).exec(tag)?.[1];
    return { d: get("d"), p: new Path2D(get("d")), fill: get("fill"), rule: get("fill-rule") || "nonzero" };
  });
  return (svgs[f] = { box, paths });
}
solid.use(svg);
// draws that logo with its middle at (cx, cy) and the given height; o.col overrides its own colours
function logo(x, f, cx, cy, h, o = {}) {
  const { box, paths } = svg(f),
    k = h / box[3];
  x.save();
  x.globalAlpha *= o.a ?? 1;
  x.translate(cx - (box[2] / 2) * k, cy - h / 2);
  x.scale(k, k);
  x.translate(-box[0], -box[1]);
  for (const q of paths) {
    x.fillStyle = o.col || (q.fill && q.fill !== "none" ? q.fill : film.colors.ink);
    x.fill(q.p, q.rule);
  }
  x.restore();
}
// badges of the app stores, untouched, equally high, side by side. They may not be animated, so show them with a cut:
// if (t >= F.at("close+1")) F.badges(x, ["app-store.svg", "google-play.svg"], { y: 880, h: 84 });
function badges(x, files, { y, h, cx = W / 2, gap = h / 2 }) {
  for (const f of files) if (!img[f]) throw new Error(`assets/${f} is missing`);
  const w = files.map((f) => (h * img[f].width) / img[f].height);
  let X = cx - (w.reduce((a, b) => a + b, 0) + gap * (files.length - 1)) / 2;
  files.forEach((f, i) => {
    x.drawImage(img[f], X, y, w[i], h);
    X += w[i] + gap;
  });
}
// layer("name") → [canvas, context]: an empty sheet of the picture's size, reused from frame to frame
let pool = {};
function layer(name) {
  const c = (pool[name] ||= createCanvas(W, H)),
    x = c.getContext("2d");
  reset(x);
  x.clearRect(0, 0, W, H);
  return [c, x];
}
function reset(x) {
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = "source-over";
  x.filter = "none";
  x.lineCap = "butt";
  x.lineJoin = "miter";
  x.setLineDash([]);
}
// lays a layer over the picture; op is a canvas blend mode
function blit(x, c, a = 1, op) {
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = a;
  if (op) x.globalCompositeOperation = op;
  x.drawImage(c, 0, 0);
  x.restore();
}
// keeps only the part of a layer that a mask shows (T.bleed, T.mask or any canvas)
function masked(x, mask) {
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "destination-in";
  x.imageSmoothingQuality = "high";
  x.drawImage(mask, 0, 0, W, H);
  x.restore();
}
// something lies over the picture and opens: draw the world, then F.hole(x, 540, 960, u, () => cover). u 0 closed, 1 all of it
// gone; what was there all the time appears around (cx, cy). Returns the radius, for a ring along the edge. Draw after it what is
// in both worlds, so that it stays while everything around it changes.
function hole(x, cx, cy, u, cover) {
  const r = Math.max(0, u) * Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
  if (u >= 1) return r;
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (r > 0) {
    x.beginPath();
    x.rect(0, 0, W, H);
    x.moveTo(cx + r, cy);
    x.arc(cx, cy, r, 0, Math.PI * 2, true);
    x.clip("evenodd");
  }
  cover(r);
  x.restore();
  return r;
}
// one world, many shots: [{ at: 0, x: 960, y: 540, z: 2, r: 0, to: { z: 2.4 } }, …]. (x, y) is the spot of the world in
// the middle of the picture, z its size, r its tilt; `at` is seconds or a mark. A shot drifts to `to` until the next cuts in.
function shot(t, list, end = film.seconds) {
  let n = list.length - 1;
  while (n > 0 && t < at(list[n].at)) n--;
  const s = { x: W / 2, y: H / 2, z: 1, r: 0, ...list[n] },
    e = { ...s, ...s.to },
    u = M.inv(at(s.at), n + 1 < list.length ? at(list[n + 1].at) : at(end), t),
    v = s.ease ? s.ease(u) : u;
  return { n, u, x: M.lerp(s.x, e.x, v), y: M.lerp(s.y, e.y, v), z: s.z * (e.z / s.z) ** v, r: M.lerp(s.r, e.r, v) };
}
// looks at the world through that shot; draw the world after it. Returns the part of the world that the picture shows:
// const v = F.view(x, F.shot(t, SHOTS)); x.fillRect(v.l, v.t, v.w, v.h). A ground that is drawn from 0 to W ends inside the
// picture as soon as the camera moves away; one that is drawn from v.l to v.r never does.
function view(x, c) {
  x.translate(W / 2, H / 2);
  x.rotate(c.r);
  x.scale(c.z, c.z);
  x.translate(-c.x, -c.y);
  return seen(x);
}
// the same box for any transform that is set: { l, t, r, b, w, h }
function seen(x) {
  const m = x.getTransform(),
    d = m.a * m.d - m.b * m.c,
    X = [],
    Y = [];
  for (const [u, v] of [[-m.e, -m.f], [W - m.e, -m.f], [-m.e, H - m.f], [W - m.e, H - m.f]]) {
    X.push((m.d * u - m.c * v) / d);
    Y.push((m.a * v - m.b * u) / d);
  }
  const [l, t, r, b] = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  return { l, t, r, b, w: r - l, h: b - t };
}
// draws the scenes that are on at second t, later ones on top. A scene with `through: "InkBleed", over: 0.9` does not cut in:
// for 0.9 seconds a transition turns the picture so far into it. The scene before it has to run on until then.
// `with` holds the settings of the transition, `ease` how it runs: { through: "BrushWipe", with: { strokes: 3 }, ease: F.E.ioC }.
// It begins gently; on a hit in the sound take F.E.outQ, or the picture comes too late
const checked = new WeakSet();
function play(x, t, scenes) {
  const on = scenes.filter((s) => t >= s.from && t < s.to),
    draw = (y, s) => {
      y.save();
      s.draw(y, t, (t - s.from) / (s.to - s.from));
      y.restore();
      reset(y);
    };
  if (!checked.has(scenes)) {
    checked.add(scenes);
    for (const s of scenes) {
      const end = s.from + (s.over ?? 0.8);
      if (s.through && !scenes.some((q) => q !== s && q.from < s.from && q.to > end - 1e-6))
        console.error(`<< the scene at ${s.from.toFixed(2)} s comes in through ${s.through}, but the one before it is over by then: let it run until ${end.toFixed(2)} s`);
    }
  }
  play.changing = false; // checks/text.js: words that are being turned into other words cannot be judged
  on.forEach((s, i) => {
    const over = s.over ?? 0.8,
      u = s.through ? (t - s.from) / over : 1;
    if (u >= 1 - 1e-6) return draw(x, s);
    const [from, a] = layer("·from"),
      [to, b] = layer("·to");
    a.drawImage(x.canvas, 0, 0, W, H);
    b.fillStyle = film.colors.paper; // what will be there when it is over: the ground, whatever stays, and the new scene
    b.fillRect(0, 0, W, H);
    for (const q of [...on.slice(0, i).filter((q) => q.to > s.from + over + 1e-6), s]) draw(b, q);
    transition(x, s.through, from, to, (s.ease || M.E.ioQ)(M.clamp(u)), s.with);
    play.changing = true;
  });
}
// what has happened stays happened: 0 before the mark, 1 from then on, in every shot and every scene. Whoever draws the hero
// asks this and not the scene, so a stamp or a new part can never vanish at a cut: if (F.since("stamp", t)) …
const since = (mark, t, d = 0.3) => {
  const u = t - at(mark) + 1e-6; // it is there in the very frame of the mark, because that frame may be a cut
  return u < 0 ? 0 : d > 0 ? M.E.outC(Math.min(1, u / d)) : 1;
};
// a character with joints, lengths that never change and a list of parts, see lib/rig.js. Make it once, outside of the scenes
const skeleton = (name, o) => rig.skeleton(name, o, at);
// the film's own picture at an earlier second, drawn once and kept: for an ending that gathers what was seen
const past = (s) =>
  T.memo("past" + s, () => {
    const c = createCanvas(W, H),
      mine = pool;
    pool = {}; // the scene that asks may be busy with its own layers
    try {
      require("./film").render(c.getContext("2d"), at(s));
    } finally {
      pool = mine;
    }
    return c;
  });
module.exports = {
  ...frame,
  ...M,
  C: film.colors,
  M,
  T,
  Y,
  K,
  L,
  mk,
  at,
  env,
  img,
  load,
  clip,
  svg,
  logo,
  badges,
  transition,
  play,
  three: solid.three,
  lottie,
  physics: Object.assign(falling.physics, { all: falling.all }),
  bounce: (name, points, o) => falling.bounce(name, points.map(([t, ...p]) => [at(t), ...p]), o),
  light,
  mood: mood((v) => at(v)),
  depth: space.depth,
  fly: space.fly((v) => at(v)),
  fold,
  trace,
  hand,
  look,
  gpu,
  shot,
  view,
  seen,
  since,
  past,
  skeleton,
  chain: rig.chain,
  person: recorded.person,
  talk: recorded.talk,
  jumps: recorded.jumps,
  layer,
  blit,
  masked,
  hole,
  reset,
  createCanvas,
  Path2D,
  ROOT,
};
