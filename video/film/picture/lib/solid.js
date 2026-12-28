// things with depth in a drawn film, made with three.js (python3 make.py add three): one thing or a list that shares light
// and shadow, in the pixels of the film. three(x, { model: "phone", x: 540, y: 900, h: 1100, turn: -0.5, screen: canvas })
// models: phone, box, card, letters, logo, file (a .glb in assets/), and the film's own in picture/models/<name>.js
const fs = require("fs"),
  path = require("path");
const { W, H } = require("./frame");
const gpu = require("./gpu"),
  Y = require("./type");
const OWN = path.join(__dirname, "../models"),
  READY = ["phone", "box", "card", "letters", "logo", "file"];
const own = fs.existsSync(OWN) ? fs.readdirSync(OWN).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)) : [];
let paths = null; // F.svg, set by base.js
function shapes({ text, role = "head", size, weight = 700, ls, file, h, ...s }) { // letters and logos become outlines
  if (text !== undefined) {
    const { glyphs } = Y.outline(text, role, size, weight, { ls, al: "center" });
    return { ...s, model: "solid", shapes: glyphs.filter((g) => g.d).map(({ d }) => ({ d })), middle: [0, -size * 0.35], key: ["t", text, role, size, weight, ls, s.depth, s.bevel].join("|") };
  }
  const { box, paths: p } = paths(file),
    k = h / box[3];
  return {
    ...s,
    model: "solid",
    k: (s.k ?? 1) * k,
    depth: (s.depth ?? 40) / k,
    bevel: (s.bevel ?? 3) / k,
    shapes: p.map((q) => ({ d: q.d, rule: q.rule, col: s.col || !q.fill || q.fill === "none" ? undefined : q.fill })),
    middle: [box[0] + box[2] / 2, box[1] + box[3] / 2],
    key: ["l", file, s.depth, s.bevel, h].join("|"),
  };
}
// o: look "flat" (even tones, for a drawn world), light [x, y, z] from where, sun its colour, fov 26 (more: closer),
// shadow { a, col, soft, gap: how far behind them the wall is } or { floor: y, a, col, soft } or null. Where things turn over
// or come and go, give the wall a place of its own, { wall: -60 }, or it moves with them and the shadows jump
function three(x, things, o = {}) {
  const pics = [],
    pack = (v) => {
      if (v && typeof v === "object") {
        if (v.width && v.height && (v.getContext || v.src !== undefined)) return { pic: pics.push(v) - 1 };
        return Array.isArray(v) ? v.map(pack) : Object.fromEntries(Object.entries(v).map(([k, q]) => [k, pack(q)]));
      }
      return v;
    };
  const list = [].concat(things).map((s) => {
    if (!READY.includes(s.model) && !own.includes(s.model)) throw new Error(`there is no model "${s.model}"; there are: ${[...READY, ...own].join(", ")}. Your own: picture/models/${s.model}.js`);
    if (s.model !== "letters" && !own.includes(s.model) && !(s.h > 0)) throw new Error(`the ${s.model} needs its height: { model: "${s.model}", h: 900 }`);
    if (s.model === "file" && !fs.existsSync(path.join(__dirname, "../../assets", s.file || ""))) throw new Error(`the model ${s.file} is not in assets/`);
    s = { x: W / 2, y: H / 2, ...s };
    if (s.model === "letters" || s.model === "logo") s = shapes(s);
    return pack(s);
  });
  if (gpu.off) { // a stand-in where the thing is
    for (const s of list) x.fillRect(s.x - 1, s.y - 1, 2, 2);
    return;
  }
  gpu.ask(x, { kind: "three", things: list, o, own }, pics, W, H);
}
module.exports = { three, use: (svg) => (paths = svg) };
