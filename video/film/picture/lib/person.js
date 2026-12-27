// a recorded person in the film: a clip of film.json from which lines of the script take their words ("clip": "talk").
// speech.py has decided which pictures of the recording belong to every frame, so a scene only says where and how large.
//   F.talk(x, t, { x: 90, y: 300, w: 900, h: 1100, r: 40, zoom: 1.3 })   the recording in a frame, as it is
//   F.person(x, t, { x: 540, y: 760, size: 330 })                 cut out ("cutout": true): the middle of the face, its height
//   F.jumps                                                       the seconds at which the picture jumps: cover them
const fs = require("fs"),
  path = require("path");
const { createCanvas, Image } = require("@napi-rs/canvas");
const { film, WORK, W, H, FPS } = require("./frame"),
  M = require("./m");
const BUILD = path.join(__dirname, "../../build");
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
const plan = read(path.join(BUILD, WORK, "speech.json")) || { parts: [], frames: [] },
  heads = read(path.join(BUILD, WORK, "heads.json")) || [],
  info = Object.fromEntries([...new Set(plan.parts.map((p) => p.clip))].map((c) => [c, read(path.join(BUILD, "clips", c, "clip.json"))]));
const jumps = plan.parts.slice(1).map((p) => p.from);
let heard = null;
const listen = (fn) => (heard = fn); // checks/parts.js hears where the person stands and how large the face is
const files = new Map(); // the last pictures: a slow recording shows each of them more than once
function file(clip, i, cut) {
  const f = path.join(BUILD, cut ? "cutout" : "clips", clip, `${String(i).padStart(5, "0")}.${cut ? "webp" : "jpg"}`);
  let q = files.get(f);
  if (!q) {
    if (!fs.existsSync(f)) throw new Error(cut ? `"${clip}" is not cut out yet: "cutout": true in film.json, then python3 make.py cutout` : `${f} is missing: python3 make.py sound`);
    q = new Image();
    q.src = fs.readFileSync(f);
    files.set(f, q);
    if (files.size > 10) files.delete(files.keys().next().value);
  }
  return q;
}
const now = (t) => plan.frames[M.clamp(Math.floor(t * FPS + 1e-6), 0, plan.frames.length - 1)] || null;
const need = () => {
  if (!plan.parts.length) throw new Error('nobody speaks in a recording: no line of the script has a "clip"');
};
const sheets = {}; // canvases of the size of the recording, or a part of it, by name
function sheet(name, w, h) {
  let c = sheets[name];
  if (!c || c.width !== w || c.height !== h) c = sheets[name] = createCanvas(w, h);
  const x = c.getContext("2d");
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "source-over";
  x.globalAlpha = 1;
  x.filter = "none";
  x.imageSmoothingQuality = "high";
  x.clearRect(0, 0, w, h);
  return [c, x];
}
let made = ["", null]; // the last picture that was put together
function whole([k, list], cut, { tint, light = 0, rim, glow = 0.5, from = [0, 5] } = {}) {
  const clip = plan.parts[k].clip,
    { w, h } = info[clip],
    key = JSON.stringify([clip, list, cut, tint, light, rim, glow, from]);
  if (made[0] === key) return made[1];
  const [a, x] = sheet("mixed", w, h);
  if (list.length > 1) x.globalCompositeOperation = "lighter"; // a quick pause: the pictures of the open shutter add up
  for (const [i, share] of list) {
    x.globalAlpha = list.length > 1 ? share : 1;
    x.drawImage(file(clip, i, cut), 0, 0);
  }
  let small = null,
    out = a;
  if (cut) {
    const [sw, sh] = [Math.round(w / 8), Math.round(h / 8)],
      [s, sx] = sheet("shape", sw, sh);
    sx.drawImage(a, 0, 0, sw, sh);
    sx.globalCompositeOperation = "source-in";
    sx.fillStyle = "#0b0608";
    sx.fillRect(0, 0, sw, sh);
    const [b, bx] = sheet("soft", sw, sh);
    bx.filter = "blur(2.2px)";
    bx.drawImage(s, 0, 0);
    small = b;
  }
  if (tint || light || rim) {
    // the light of the scene falls on the person too, or it looks like a sticker
    const [b, y] = sheet("lit", w, h);
    y.drawImage(a, 0, 0);
    if (tint) {
      y.globalCompositeOperation = "multiply";
      y.fillStyle = tint;
      y.fillRect(0, 0, w, h);
    }
    if (light) {
      y.globalCompositeOperation = "soft-light";
      y.globalAlpha = light;
      y.fillStyle = "#fff1dc";
      y.fillRect(0, 0, w, h);
    }
    if (rim && small) {
      const [r, rx] = sheet("rim", Math.round(w / 2), Math.round(h / 2));
      rx.fillStyle = rim;
      rx.fillRect(0, 0, r.width, r.height);
      rx.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 2; i++) rx.drawImage(small, from[0], from[1], r.width, r.height);
      y.globalCompositeOperation = "screen";
      y.globalAlpha = glow;
      y.drawImage(r, 0, 0, w, h);
    }
    y.globalAlpha = 1;
    y.globalCompositeOperation = "destination-in";
    y.drawImage(a, 0, 0);
    out = b;
  }
  made = [key, { pic: out, small, w, h }];
  return made[1];
}
// where the face is in this part of the recording; the same size and place on screen in every part hides most jumps
const face = (k, cut) => {
  const c = info[plan.parts[k].clip],
    q = heads[k];
  if (cut && !q) throw new Error(`"${plan.parts[k].clip}" is not cut out yet: "cutout": true in film.json, then python3 make.py cutout`);
  return q && "x" in q ? q : { x: c.w / 2, y: c.h * 0.36, size: c.h * 0.17, top: c.h * 0.24, sides: q?.sides || [0, 0] };
};
// o: x, y middle of the face in the film, size its height in pixels, turn a tilt; shadow 0…1 on what is behind; tint a
// colour that lies over everything (#fff4dc: warm light), light 0…1 brighter, rim the colour of the light behind the person,
// glow its strength, from [x, y] where it comes from; covered: true if something in the scene hides the lower edge
function person(x, t, o = {}) {
  need();
  const n = now(t);
  if (!n) return null;
  const { w, h } = info[plan.parts[n[0]].clip],
    f = face(n[0], true),
    { x: X = W / 2, y: Y = H * 0.4, size = H * 0.17, turn = 0, shadow = 0.3 } = o,
    k = size / f.size;
  const at = { k, left: X - f.x * k, up: Y - f.y * k, right: X + (w - f.x) * k, down: Y + (h - f.y) * k, top: Y - (f.y - f.top) * k };
  x.save();
  x.translate(X, Y);
  x.rotate(turn);
  x.translate(-X, -Y);
  if (heard) heard({ t, x, face: [X, Y, size], at, middle: X, sides: f.sides, covered: o.covered });
  else {
    const q = whole(n, true, o);
    x.imageSmoothingQuality = "high";
    if (shadow) {
      x.save();
      x.globalAlpha *= shadow;
      x.drawImage(q.small, at.left + size * 0.06, at.up + size * 0.08, w * k, h * k);
      x.restore();
    }
    x.drawImage(q.pic, at.left, at.up, w * k, h * k);
  }
  x.restore();
  return at;
}
// o: punch 1.3 comes that much closer at every second jump, which makes a cut of it (less than 1.25 looks like a mistake);
// x, y, w, h, r the frame and its round corners. The recording always fills the frame; zoom 1.3 comes closer to the face
// by that much. size is the height of the face in pixels, equally large in every part ("cutout": "face" finds the faces);
// smaller than it is when the recording just fills the frame it cannot get. up: where the face stands, 0 top … 1 bottom
function talk(x, t, { x: X = 0, y: Y = 0, w = W, h = H, r = 0, zoom = 1, punch, size, up = 0.4, tint, light } = {}) {
  need();
  if (punch && jumps.filter((j) => j <= t + 1e-6).length % 2) zoom *= punch;
  const n = now(t);
  if (!n) return null;
  const c = info[plan.parts[n[0]].clip],
    f = face(n[0]);
  const fill = Math.max(w / c.w, h / c.h),
    k = Math.max(fill, (size ? Math.max(fill, size / f.size) : fill) * zoom);
  let [px, py] = [X + (w - c.w * k) / 2, Y + (h - c.h * k) / 2];
  if (size || zoom !== 1) {
    px = M.clamp(X + w / 2 - f.x * k, X + w - c.w * k, X);
    py = M.clamp(Y + h * up - f.y * k, Y + h - c.h * k, Y);
  }
  const at = [px + f.x * k, py + f.y * k];
  if (heard) heard({ t, x, face: [...at, f.size * k] });
  x.save();
  x.beginPath();
  x.roundRect(X, Y, w, h, r);
  x.clip();
  x.imageSmoothingQuality = "high";
  x.drawImage(whole(n, false, { tint, light }).pic, px, py, c.w * k, c.h * k);
  x.restore();
  return { k, left: px, up: py, face: at };
}
module.exports = { person, talk, jumps, listen };
