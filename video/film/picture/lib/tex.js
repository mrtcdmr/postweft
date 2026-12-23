// textures, sprites, masks (all seeded, cached per process)
const { createCanvas } = require("@napi-rs/canvas");
const M = require("./m");
const { W, H } = require("./frame");
const { TAU, clamp, rng, fbm2, rgba } = M;
const cache = {};
const memo = (k, f) => cache[k] || (cache[k] = f());
// tiling-free grain plate: 8 variants, drawn with random offsets
const grain = (i = 0) =>
  memo("grain" + i, () => {
    const s = 640,
      c = createCanvas(s, s),
      x = c.getContext("2d"),
      d = x.createImageData(s, s),
      r = rng(991 + i * 77);
    for (let k = 0; k < s * s; k++) {
      const v = (r() + r() + r()) / 3;
      const g = (clamp((v - 0.5) * 2.1 + 0.5) * 255) | 0;
      d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = g;
      d.data[k * 4 + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    return c;
  });
// moving film grain over the finished frame; frame = whole number of the frame
function applyGrain(x, frame, a = 0.05) {
  const g = grain(frame % 6),
    r = rng(frame * 7919 + 3);
  const ox = (r() * 640) | 0,
    oy = (r() * 640) | 0;
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = "overlay";
  x.globalAlpha = a;
  for (let i = -1; i * 640 < W; i++) for (let j = -1; j * 640 < H; j++) x.drawImage(g, i * 640 + ox, j * 640 + oy);
  x.restore();
}
// paper fibre plate, multiply over flat colour
const paper = (W, H, seed = 5, amt = 1) =>
  memo("paper" + [W, H, seed, amt], () => {
    const c = createCanvas(W, H),
      x = c.getContext("2d"),
      d = x.createImageData(W, H),
      r = rng(seed);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = (j * W + i) * 4;
        const f =
          fbm2(i * 0.012, j * 0.012, seed, 3) * 0.5 +
          fbm2(i * 0.11, j * 0.16, seed + 9, 2) * 0.35 +
          (r() - 0.5) * 0.55;
        const v = clamp(246 + f * 13 * amt - 3, 0, 255);
        d.data[k] = v;
        d.data[k + 1] = v - 1;
        d.data[k + 2] = v - 4;
        d.data[k + 3] = 255;
      }
    x.putImageData(d, 0, 0);
    x.lineCap = "round";
    for (let n = 0; n < (420 * W * H) / 2073600; n++) {
      const px = r() * W,
        py = r() * H,
        a = r() * TAU,
        l = 8 + r() * 34;
      x.strokeStyle = r() < 0.5 ? "rgba(120,96,70,.07)" : "rgba(255,255,255,.35)";
      x.lineWidth = 0.6 + r() * 0.7;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(
        px + Math.cos(a + 0.5) * l * 0.5,
        py + Math.sin(a + 0.5) * l * 0.5,
        px + Math.cos(a) * l,
        py + Math.sin(a) * l,
      );
      x.stroke();
    }
    return c;
  });
// soft round glow sprite
const glow = (col, p = 2) =>
  memo("glow" + [col, p], () => {
    const s = 256,
      c = createCanvas(s, s),
      x = c.getContext("2d"),
      g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      g.addColorStop(u, rgba(col, Math.pow(1 - u, p)));
    }
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
    return c;
  });
const drawGlow = (x, cx, cy, r, col, a = 1, p = 2) => {
  x.save();
  x.globalAlpha *= a;
  x.drawImage(glow(col, p), cx - r, cy - r, r * 2, r * 2);
  x.restore();
};
// low-res noise field used for organic masks
const NW = Math.round(W / 2),
  NH = Math.round(H / 2);
const field = (seed, f = 0.02, o = 5) =>
  memo("field" + [seed, f, o], () => {
    const a = new Float32Array(NW * NH);
    let mn = 9,
      mx = -9;
    for (let j = 0; j < NH; j++)
      for (let i = 0; i < NW; i++) {
        const v = fbm2(i * f * 0.5, j * f * 0.5, seed, o);
        a[j * NW + i] = v;
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
    for (let k = 0; k < a.length; k++) a[k] = (a[k] - mn) / (mx - mn);
    return a;
  });
const mcv = createCanvas(NW, NH),
  mx_ = mcv.getContext("2d");
const mid = mx_.createImageData(NW, NH);
// organic mask canvas: fn(i,j)→distance-like value 0..1 ; p progress ; visible where value<p
function mask(fn, p, soft = 0.04) {
  const d = mid.data;
  for (let j = 0; j < NH; j++)
    for (let i = 0; i < NW; i++) {
      const v = fn(i, j);
      const a = clamp((p - v) / soft + 0.5);
      const k = (j * NW + i) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255;
      d[k + 3] = a * 255;
    }
  mx_.putImageData(mid, 0, 0);
  return mcv;
}
// ink-bleed wipe from a point: returns mask canvas (scaled up on draw)
function bleed(cx, cy, p, seed = 3) {
  // p 0..1
  const n = field(seed, 0.018, 5),
    n2_ = field(seed + 40, 0.07, 4);
  const X = (cx / W) * NW,
    Y = (cy / H) * NH;
  const R = Math.hypot(Math.max(X, NW - X), Math.max(Y, NH - Y));
  return mask(
    (i, j) => {
      const k = j * NW + i;
      const dx = i - X,
        dy = j - Y,
        r = Math.hypot(dx, dy) / R;
      const an = Math.atan2(dy, dx);
      const fing = 0.07 * Math.sin(an * 7 + n[k] * 6) * Math.min(1, r * 3);
      return (
        r * 0.86 +
        (n[k] - 0.5) * 0.3 * Math.min(1, r * 4 + 0.15) +
        (n2_[k] - 0.5) * 0.075 * Math.min(1, r * 5) +
        fing * 0.4
      );
    },
    p * 1.22 - 0.02,
    0.016,
  );
}
module.exports = { grain, applyGrain, paper, glow, drawGlow, field, mask, bleed, NW, NH, memo };
