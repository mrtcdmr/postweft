// transitions between two pictures: 501 ready ones from gl-transitions (python3 make.py add transitions), and the film's own
// in picture/transitions/<Name>.glsl, written the same way: vec4 transition(vec2 uv), with progress, getFromColor, getToColor.
// Their settings are the uniforms of the file, each with its usual value behind it: uniform float strokes; // = 4.0
const fs = require("fs"),
  path = require("path");
const { createCanvas } = require("@napi-rs/canvas");
const gpu = require("./gpu");
const { hex, clamp } = require("./m");
const OWN = path.join(__dirname, "../transitions");
let pack; // folder of the package, "" if it is not there
const shelf = () => {
  try {
    pack ??= path.dirname(require.resolve("gl-transitions", { paths: [path.join(__dirname, "../..")] }));
  } catch {
    pack = "";
  }
  return pack;
};
const catalog = () => (shelf() ? JSON.parse(fs.readFileSync(path.join(shelf(), "gl-transitions.json"), "utf8")) : []);
const known = new Map();
function find(name) {
  if (known.has(name)) return known.get(name);
  const own = path.join(OWN, `${name}.glsl`),
    ready = path.join(shelf(), "glsl3", `${name}.glsl`),
    f = [own, shelf() && ready].find((q) => q && fs.existsSync(q));
  if (!f) {
    if (!shelf()) throw new Error(`picture/transitions/ has no ${name}.glsl; for the ready ones run: python3 make.py add transitions`);
    const near = (n) => [...name.toLowerCase()].filter((c, i, a) => n.toLowerCase().includes(a.slice(i, i + 3).join(""))).length / Math.max(name.length, n.length),
      best = catalog().map((t) => t.name).sort((a, b) => near(b) - near(a));
    throw new Error(`there is no transition "${name}"; close to it: ${best.slice(0, 5).join(", ")}. Look at them on your own cut: python3 make.py transitions ${"8.7"} paper`);
  }
  const src = fs.readFileSync(f, "utf8"),
    set = {};
  for (const [, type, n, value] of src.matchAll(/^\s*uniform\s+(\w+)\s+(\w+)\s*;(?:\s*\/\/\s*=\s*(.+?)\s*$)?/gm))
    set[n] = { type, value: type === "sampler2D" ? null : (/\((.*)\)/.exec(value)?.[1] ?? value ?? "0").split(",").map((v) => ({ true: 1, false: 0 })[v.trim()] ?? parseFloat(v)) };
  const t = { name, url: f === own ? `film/transitions/${name}.glsl` : `gl-transitions/glsl3/${name}.glsl`, set };
  known.set(name, t);
  return t;
}
const SIZE = { float: 1, int: 1, bool: 1, vec2: 2, ivec2: 2, vec3: 3, ivec3: 3, vec4: 4, ivec4: 4 };
// a colour may be written like everywhere in the film: { background: F.C.paper }
function settle(t, o) {
  const values = {},
    extra = [];
  for (const n of Object.keys(o)) if (!(n in t.set)) throw new Error(`the transition ${t.name} has no "${n}"; it has: ${Object.keys(t.set).join(", ") || "no settings"}`);
  for (const [n, { type, value }] of Object.entries(t.set)) {
    let v = o[n] ?? value;
    if (type === "sampler2D") {
      if (!v?.width) throw new Error(`the transition ${t.name} needs a picture: { ${n}: canvas }`);
      extra.push(v);
      v = 1 + extra.length;
    } else {
      if (typeof v === "string") v = hex(v).map((q) => q / 255);
      v = [].concat(v);
      if (v.length === 3 && SIZE[type] === 4) v = [...v, 1];
      if (v.length === 1 && SIZE[type] > 1) v = Array(SIZE[type]).fill(v[0]);
      if (v.length !== SIZE[type]) throw new Error(`the transition ${t.name} takes ${SIZE[type]} numbers for "${n}"`);
    }
    values[n] = { type, value: v };
  }
  return { values, extra };
}
// transition(x, "BrushWipe", from, to, u, { strokes: 3 }) draws the way from one canvas (or picture) to the other: u from 0
// to 1, both of the same size. Its place is the left upper corner; move it with x.translate
function transition(x, name, from, to, u, o = {}) {
  const t = find(name),
    { values, extra } = settle(t, o),
    [w, h] = [from.width, from.height];
  if (u <= 0 || u >= 1 || gpu.off) return x.drawImage(u >= 0.5 ? to : from, 0, 0, w, h);
  if (to.width !== w || to.height !== h) {
    const c = createCanvas(w, h);
    c.getContext("2d").drawImage(to, 0, 0, w, h);
    to = c;
  }
  gpu.ask(x, { kind: "transition", name, url: t.url, u: clamp(u), values }, [from, to, ...extra], w, h);
}
module.exports = { transition, find, catalog };
