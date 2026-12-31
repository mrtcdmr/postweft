// paper that folds, turns and stands up, in real perspective: a page, a letter, a door, a figure in a pop-up book. No browser.
//   F.fold(x, front, { x: 200, y: 500, w: 680, h: 900, hinge: "bottom", a: -80 * (1 - F.since("open", t, 0.8)) })
// x, y, w, h: where the sheet is when it faces us (a = 0). hinge: the edge that stays where it is. a: degrees, positive comes
// towards us, negative falls away from us: a pop-up lies at -85 and stands at 0, a page turns from 0 to 180 and shows its `back`.
//   curl: 40                        the free end runs ahead (or behind, below 0), as paper does when it is turned
//   folds: [[0.33, 90], [0.66, -90]]  creases: from a third of the way on it is bent by another 90 degrees
//   eye: 1600                       how far away we are; vp: [x, y] the point straight ahead of us (else the middle of the picture)
//   shade: 0.45                     how dark it gets when it turns away from the light
// It gives back the outline as [[x, y], …], for a shadow under it: F.light({ shade: [{ up: 30, draw: (y) => F.trace(y, edge) }] })
const { createCanvas } = require("@napi-rs/canvas");
const M = require("./m");
const { W, H } = require("./frame");
const { D2R } = M;

// the way of the paper from the hinge on: n + 1 points { p: along, z: towards us, r: angle }
function bend(len, { a = 0, curl = 0, folds = [] }, n) {
  const o = [{ p: 0, z: 0, r: a * D2R }],
    ds = len / n;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    let r = a + curl * s;
    for (const [at, by] of folds) if (s > at) r += by;
    const q = o[i];
    o.push({ p: q.p + Math.cos(r * D2R) * ds, z: q.z + Math.sin(r * D2R) * ds, r: r * D2R });
  }
  return o;
}
let pool = null;
function fold(x, front, { x: X, y: Y, w, h, hinge = "bottom", a = 0, curl = 0, folds = [], eye = 1600, vp = [W / 2, H / 2], back = null, shade = 0.45 }) {
  if (!["top", "bottom", "left", "right"].includes(hinge)) throw new Error(`fold: the hinge is top, bottom, left or right, not "${hinge}"`);
  const flat = hinge === "left" || hinge === "right",
    len = flat ? w : h,
    way = hinge === "left" || hinge === "top" ? 1 : -1,
    from = { left: X, right: X + w, top: Y, bottom: Y + h }[hinge],
    m = x.getTransform(),
    fine = Math.max(0.2, Math.hypot(m.a, m.b)), // pixels of the picture for one unit
    n = Math.min(900, Math.max(24, Math.ceil((len * fine) / 2))),
    pts = bend(len, { a, curl, folds }, n).map(({ p, z, r }) => {
      const k = eye / Math.max(eye * 0.08, eye - z),
        see = (v, c) => c + (v - c) * k;
      return flat
        ? { k, z, r, at: see(from + way * p, vp[0]), lo: see(Y, vp[1]), hi: see(Y + h, vp[1]) }
        : { k, z, r, at: see(from + way * p, vp[1]), lo: see(X, vp[0]), hi: see(X + w, vp[0]) };
    });
  // a sheet of its own, drawn line by line. Along the bend it is twice as fine as the picture, so that a slow page does not tremble
  const all = (f) => pts.map(f),
    cut = (v) => M.clamp(v, -2 * Math.max(W, H), 3 * Math.max(W, H)),
    a0 = cut(Math.min(...all((q) => q.at))),
    a1 = cut(Math.max(...all((q) => q.at))),
    b0 = cut(Math.min(...all((q) => q.lo))),
    b1 = cut(Math.max(...all((q) => q.hi))),
    pad = 2,
    along = fine * 2,
    long = Math.ceil((a1 - a0) * along) + 2 * pad,
    across = Math.ceil((b1 - b0) * fine) + 2 * pad,
    [wide, high] = flat ? [long, across] : [across, long];
  if (!pool || pool.width < wide || pool.height < high) pool = createCanvas(Math.max(wide, pool?.width || 0), Math.max(high, pool?.height || 0));
  const y = pool.getContext("2d");
  y.setTransform(1, 0, 0, 1, 0, 0);
  y.globalCompositeOperation = "source-over";
  y.globalAlpha = 1;
  y.clearRect(0, 0, pool.width, pool.height);
  y.imageSmoothingQuality = "high";
  // what is farther away comes first. A line of the sheet belongs to the piece of paper that its middle lies on
  const order = [...Array(n).keys()].sort((i, j) => pts[i].z + pts[i + 1].z - pts[j].z - pts[j + 1].z || i - j);
  for (const i of order) {
    const p = pts[i],
      q = pts[i + 1],
      u0 = (p.at - a0) * along + pad,
      u1 = (q.at - a0) * along + pad,
      span = u1 - u0;
    if (Math.abs(span) < 1e-6) continue;
    const over = span * way > 0, // do we see its front?
      img = over ? front : back || front,
      size = flat ? img.width : img.height,
      other = flat ? img.height : img.width,
      step = Math.max(1, size / n / Math.abs(span)), // of the drawing, for one line
      dark = Math.min(0.9, shade * (1 - Math.abs(Math.cos(q.r))) + (over ? 0 : shade * 0.25)),
      last = Math.min(long, Math.ceil(Math.max(u0, u1) - 0.5));
    for (let c = Math.max(0, Math.ceil(Math.min(u0, u1) - 0.5)); c < last; c++) {
      const v = (c + 0.5 - u0) / span,
        s = (i + v) / n, // how far from the hinge
        // the back is glued on like the back of a page: seen from there it is the right way round
        e = (way > 0) === (over || !back) ? s : 1 - s,
        from = M.clamp(e * size - step / 2, 0, size - step),
        lo = (M.lerp(p.lo, q.lo, v) - b0) * fine + pad,
        hi = (M.lerp(p.hi, q.hi, v) - b0) * fine + pad;
      if (flat) y.drawImage(img, from, 0, step, other, c, lo, 1, hi - lo);
      else y.drawImage(img, 0, from, other, step, lo, c, hi - lo, 1);
      if (dark < 0.004) continue;
      y.globalCompositeOperation = "source-atop";
      y.fillStyle = `rgba(8,10,22,${dark})`;
      if (flat) y.fillRect(c, lo, 1, hi - lo);
      else y.fillRect(lo, c, hi - lo, 1);
      y.globalCompositeOperation = "source-over";
    }
  }
  x.save();
  x.imageSmoothingQuality = "high";
  const [su, sv] = flat ? [along, fine] : [fine, along];
  x.drawImage(pool, 0, 0, wide, high, (flat ? a0 : b0) - pad / su, (flat ? b0 : a0) - pad / sv, wide / su, high / sv);
  x.restore();
  const edge = pts.filter((_, i) => i % 8 === 0 || i === n),
    put = (u, v) => (flat ? [u, v] : [v, u]);
  return [...edge.map((q) => put(q.at, q.lo)), ...edge.reverse().map((q) => put(q.at, q.hi))];
}
// fills an outline: the shadow of a folded sheet
function trace(x, edge) {
  x.beginPath();
  edge.forEach(([u, v], i) => (i ? x.lineTo(u, v) : x.moveTo(u, v)));
  x.closePath();
  x.fill();
}
module.exports = { fold, trace, bend };
