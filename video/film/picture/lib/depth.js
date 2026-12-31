// a camera that goes into the picture instead of over it: flat drawings stand one behind the other, and it flies between them.
//   const cam = F.fly(t, [
//     { at: 0, x: 540, y: 960, z: -1000 },                      // z -1000 sees the plane z = 0 in its own size
//     { at: "open+1", z: 500, focus: 900 },                      // what is not said stays as it was
//     { at: "open+4", x: 700, z: 1900, focus: 2400 },
//   ]);
//   F.depth(x, cam, [
//     { z: 2600, draw: sky }, { z: 1800, draw: hills }, { z: 900, draw: (y) => bank(y) }, { z: 300, draw: branches },
//   ], { haze: "#C9B79A", blur: 10 });
// z: Infinity is the sky: it stays where it is and always fills the picture.
// Every plane is drawn in the coordinates of the picture, as if it stood at z = 0. Draw those far away larger than the picture.
const { createCanvas } = require("@napi-rs/canvas");
const M = require("./m");
const { W, H } = require("./frame");
const D = 1000; // from the camera to the plane that is seen in its own size
const sheets = [];
const KEYS = ["x", "y", "z", "r", "focus"];

// the flight: one smooth movement through all stations, which never overshoots. Two stations that are the same: it stands still
const fly = (at) => (t, list) => {
  const o = {},
    now = { x: W / 2, y: H / 2, z: -D, r: 0, focus: null };
  const all = list.map((s) => {
    for (const k of Object.keys(s)) if (k !== "at" && !KEYS.includes(k)) throw new Error(`F.fly does not know "${k}"; a station has: at, ${KEYS.join(", ")}`);
    return { at: at(s.at), ...Object.assign(now, s, { at: undefined }), t: at(s.at) };
  });
  all.forEach((s, i) => {
    if (i && s.t <= all[i - 1].t) throw new Error("F.fly: every station comes later than the one before it");
  });
  for (const k of KEYS) o[k] = M.keys(t, all.map((s) => [s.t, s[k] ?? s.z + D])); // sharp is what it looks at, unless you say so
  return o;
};

// how a plane looks from there: { k: size, a: how much of it is still there, blur }
function seen(z, cam, { blur = 8, near = 90 } = {}) {
  if (z === Infinity) return { k: 1, a: 1, blur: 0 };
  const far = z - cam.z;
  if (far <= near) return null; // the camera has passed it
  const focus = Math.max(near, (cam.focus ?? cam.z + D) - cam.z);
  return { k: D / far, a: M.ss(near, near * 2.6, far), blur: blur * Math.min(4, Math.abs(focus / far - 1)) };
}
function depth(x, cam, planes, o = {}) {
  const list = planes.map((p) => ({ ...p, s: seen(p.z ?? 0, cam, o) })).filter((p) => p.s),
    outer = x.getTransform();
  list.sort((a, b) => (a.z === b.z ? 0 : (b.z ?? 0) - (a.z ?? 0)));
  for (const p of list) {
    const { k, a } = p.s,
      blur = p.s.blur * (p.blur ?? 1),
      mist = o.haze && p.z !== Infinity ? M.clamp((p.z - cam.z - D) / (o.thick ?? 5000)) * (p.haze ?? 1) : 0;
    // a sharp plane without mist is drawn straight away; the others need a sheet of their own, smaller the softer they are
    const q = blur > 0.6 ? Math.max(1, Math.min(4, blur / 2)) : 1,
      own = blur > 0.6 || mist > 0.004 || a < 0.999,
      name = q > 1 ? Math.ceil(q) : 1,
      c = own ? (sheets[name] ||= createCanvas(Math.ceil(W / name), Math.ceil(H / name))) : null,
      y = own ? c.getContext("2d") : x;
    y.save();
    if (own) {
      y.setTransform(1, 0, 0, 1, 0, 0);
      y.clearRect(0, 0, c.width, c.height);
      y.scale(1 / name, 1 / name);
      y.transform(outer.a, outer.b, outer.c, outer.d, outer.e, outer.f);
    }
    if (p.z !== Infinity) {
      y.translate(W / 2, H / 2);
      y.rotate(cam.r || 0);
      y.scale(k, k);
      y.translate(-(cam.x ?? W / 2), -(cam.y ?? H / 2));
    }
    p.draw(y, p.s);
    y.restore();
    if (!own) continue;
    if (mist > 0.004) {
      y.save();
      y.setTransform(1, 0, 0, 1, 0, 0);
      y.globalCompositeOperation = "source-atop";
      y.fillStyle = M.rgba(o.haze, mist);
      y.fillRect(0, 0, c.width, c.height);
      y.restore();
    }
    x.save();
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha *= a;
    x.imageSmoothingQuality = "high";
    if (blur > 0.6) x.filter = `blur(${blur.toFixed(2)}px)`;
    x.drawImage(c, 0, 0, c.width * name, c.height * name);
    x.restore();
  }
}
module.exports = { fly, depth, seen, D };
