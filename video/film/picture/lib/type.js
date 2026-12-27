// fonts by role, text, rows of words, outlines. film.json "fonts" gives each role a Google Fonts family.
const { GlobalFonts, Path2D, createCanvas } = require("@napi-rs/canvas");
const ot = require("opentype.js");
const fs = require("fs"),
  path = require("path");
const { film } = require("./frame");
const DIR = path.join(__dirname, "../../node_modules/@expo-google-fonts");
const files = {}; // role → weight → font file
for (const [role, family] of Object.entries(film.fonts)) {
  const dir = path.join(DIR, family);
  if (!fs.existsSync(dir)) throw new Error(`the font "${family}" is not installed; run: python3 make.py setup`);
  files[role] = {};
  for (const w of fs.readdirSync(dir)) {
    const d = path.join(dir, w);
    const f = fs.statSync(d).isDirectory() && fs.readdirSync(d).find((n) => n.endsWith(".ttf"));
    if (!f) continue;
    const name = w.slice(0, 3) + (/italic/i.test(w) ? "i" : "");
    files[role][name] = path.join(d, f);
    GlobalFonts.registerFromPath(files[role][name], `${role} ${name}`);
  }
}
function file(role, weight) {
  const r = files[role];
  if (!r) throw new Error(`film.json has no font role "${role}"; it has: ${Object.keys(files)}`);
  if (!r[weight]) throw new Error(`"${film.fonts[role]}" has no weight ${weight}; it has: ${Object.keys(r)}`);
  return r[weight];
}
// font("head", 120, 700), or font("head", 120, "400i") for italics. A missing weight is an error, not a silent swap.
const font = (role, size, weight = 700) => file(role, weight) && `${size}px "${role} ${weight}"`;
// every letter must exist in the font: a letter borrowed from another font looks wrong and differs from computer to
// computer. Many display fonts have no ş, ğ or İ.
const parsed = {},
  known = {};
const parse = (f) => (parsed[f] ||= ot.parse(new Uint8Array(fs.readFileSync(f)).buffer));
function letters(s, f) {
  const key = /"(.+)"/.exec(f)[1],
    seen = (known[key] ||= new Set());
  for (const c of s) {
    if (seen.has(c)) continue;
    const i = key.lastIndexOf(" "),
      role = key.slice(0, i);
    if (!/[\p{Z}\p{C}\p{M}]/u.test(c) && !parse(file(role, key.slice(i + 1))).charToGlyphIndex(c))
      throw new Error(`the font "${film.fonts[role]}" has no "${c}" (needed for "${s}"); choose another family`);
    seen.add(c);
  }
}
let heard = null;
const listen = (fn) => (heard = fn); // checks/text.js hears about every text that is drawn
const weights = (role) => Object.keys(files[role]);
const ruler = createCanvas(1, 1).getContext("2d");
function width(s, f, ls = 0) {
  ruler.font = f;
  return ruler.measureText(s).width + ls * Math.max(0, [...s].length - 1);
}
// the largest size up to `size` at which s fits into max; f is a function of the size: (s) => font("head", s, 800)
const fit = (s, f, size, max) => Math.min(size, Math.floor((size * max) / width(s, f(size))));
// o: al left|center|right, ls letter spacing, a opacity, stroke line width (outline instead of fill)
function text(x, s, px, py, f, col, o = {}) {
  letters(s, f);
  x.save();
  x.font = f;
  x.letterSpacing = (o.ls || 0) + "px";
  x.textAlign = o.al || "left";
  x.textBaseline = o.bl || "alphabetic";
  x.globalAlpha *= o.a ?? 1;
  if (o.al === "center" && o.ls) px += o.ls / 2;
  if (heard) heard(x, s, px, py, col, o);
  if (o.stroke) {
    x.strokeStyle = col;
    x.lineWidth = o.stroke;
    x.lineJoin = "round";
    x.strokeText(s, px, py);
  } else {
    x.fillStyle = col;
    x.fillText(s, px, py);
  }
  x.restore();
}
// where each letter stands, with kerning: { g: [{ c, x, w }], W }
function glyphs(s, f, ls = 0) {
  ruler.font = f;
  const g = [];
  let pre = "";
  for (const c of s) {
    pre += c; // the kerning of a pair moves its second letter, so a letter is measured back from the end of the row
    const w = ruler.measureText(c).width;
    g.push({ c, x: ruler.measureText(pre).width - w + g.length * ls, w });
  }
  const z = g[g.length - 1];
  return { g, W: z ? z.x + z.w : 0 };
}
// words of a line side by side: { r: [{ ...word, x, wd }], W }
function wordsLine(words, f, sp = 1) {
  ruler.font = f;
  const gap = ruler.measureText(" ").width * sp;
  let X = 0;
  const r = words.map((w) => {
    const wd = ruler.measureText(w.w).width,
      q = { ...w, x: X, wd };
    X += wd + gap;
    return q;
  });
  return { r, W: X - gap };
}
// splits words into the fewest rows that fit maxW, the rows as even as possible
const wrapped = {};
function wrap(words, f, maxW, sp = 1) {
  const key = [f, maxW, sp, words.map((w) => w.w + w.a).join(" ")].join("|");
  if (wrapped[key]) return wrapped[key];
  const wide = (a, b) => wordsLine(words.slice(a, b), f, sp).W;
  const best = (from, rows) => {
    if (rows === 1) return { max: wide(from, words.length), cuts: [] };
    let r = { max: 1e9 };
    for (let i = from + 1; i <= words.length - rows + 1; i++) {
      const rest = best(i, rows - 1),
        max = Math.max(wide(from, i), rest.max);
      if (max < r.max) r = { max, cuts: [i, ...rest.cuts] };
    }
    return r;
  };
  for (let rows = 1; rows <= words.length; rows++) {
    const r = best(0, rows);
    if (r.max > maxW && rows < words.length) continue;
    const cuts = [0, ...r.cuts, words.length];
    return (wrapped[key] = cuts.slice(1).map((c, i) => words.slice(cuts[i], c)));
  }
}
const toPath = (cmds) => {
  const p = new Path2D();
  for (const k of cmds) {
    if (k.type === "M") p.moveTo(k.x, k.y);
    else if (k.type === "L") p.lineTo(k.x, k.y);
    else if (k.type === "C") p.bezierCurveTo(k.x1, k.y1, k.x2, k.y2, k.x, k.y);
    else if (k.type === "Q") p.quadraticCurveTo(k.x1, k.y1, k.x, k.y);
    else p.closePath();
  }
  return p;
};
const toText = (cmds) =>
  cmds.map((k) => (k.type === "C" ? `C${k.x1} ${k.y1} ${k.x2} ${k.y2} ${k.x} ${k.y}` : k.type === "Q" ? `Q${k.x1} ${k.y1} ${k.x} ${k.y}` : k.type === "Z" ? "Z" : `${k.type}${k.x} ${k.y}`)).join("");
// letters as shapes, to clip with, to fill in part or to move one by one. The baseline is y = 0.
// { W, all: Path2D, glyphs: [{ c, x, w, p: Path2D, d: the same as SVG path data }] }
const outlines = {},
  shapes = new WeakMap(); // Path2D → { s, x, w, size }, for checks/text.js
function outline(s, role, size, weight = 700, o = {}) {
  const key = [s, role, size, weight, o.ls || 0, o.al || "left"].join("|");
  if (outlines[key]) return outlines[key];
  const b = parse(file(role, weight)),
    f = font(role, size, weight),
    { g, W } = glyphs(s, f, o.ls || 0);
  letters(s, f);
  const shift = o.al === "center" ? -W / 2 : o.al === "right" ? -W : 0;
  const cmds = g.map((q) => b.charToGlyph(q.c).getPath(q.x + shift, 0, size).commands);
  const r = {
    W,
    all: toPath(cmds.flat()),
    glyphs: g.map((q, i) => ({ ...q, x: q.x + shift, p: toPath(cmds[i]), d: toText(cmds[i]) })),
  };
  shapes.set(r.all, { s, x: shift, w: W, size });
  for (const q of r.glyphs) shapes.set(q.p, { s: q.c, x: q.x, w: q.w, size });
  return (outlines[key] = r);
}
function rr(x, X, Y, W, H, r) {
  x.beginPath();
  x.roundRect(X, Y, W, H, r);
}
module.exports = { font, weights, listen, shapes, width, fit, text, glyphs, wordsLine, wrap, outline, rr };
