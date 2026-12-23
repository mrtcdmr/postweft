// math, easing, noise, colour helpers — everything is deterministic
const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const inv = (a, b, x) => clamp((x - a) / (b - a));
const ss = (a, b, x) => {
  const t = inv(a, b, x);
  return t * t * (3 - 2 * t);
};
const sss = (a, b, x) => {
  const t = inv(a, b, x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const map = (x, a, b, c, d) => c + (d - c) * inv(a, b, x);
const E = {
  lin: (t) => t,
  inQ: (t) => t * t,
  outQ: (t) => 1 - (1 - t) * (1 - t),
  ioQ: (t) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)),
  inC: (t) => t * t * t,
  outC: (t) => 1 - Math.pow(1 - t, 3),
  ioC: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out4: (t) => 1 - Math.pow(1 - t, 4),
  in4: (t) => t ** 4,
  out5: (t) => 1 - Math.pow(1 - t, 5),
  io5: (t) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2),
  outX: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inX: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  ioX: (t) =>
    t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2,
  outB: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  inB: (t, s = 1.70158) => (s + 1) * t * t * t - s * t * t,
  outEl: (t, p = 0.32, a = 10) =>
    t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -a * t) * Math.sin(((t - p / 4) * TAU) / p) + 1,
};
// tween: value at time x between a..b with easing
const tw = (x, a, b, e = E.ioC) => e(inv(a, b, x));
// damped spring 0→1 starting at time a
const spring = (x, a, f = 3, d = 6) => {
  const t = x - a;
  if (t <= 0) return 0;
  return 1 - Math.exp(-d * t) * (Math.cos(TAU * f * t) + (d / (TAU * f)) * Math.sin(TAU * f * t));
};
// smooth value through key points, without overshoot: keys(t, [[2.2, 0], [4.4, 0.9], [6, 2]])
const keys = (x, p) => {
  const n = p.length - 1;
  if (x <= p[0][0]) return p[0][1];
  if (x >= p[n][0]) return p[n][1];
  let i = 0;
  while (x > p[i + 1][0]) i++;
  const slope = (k) => (p[k + 1][1] - p[k][1]) / (p[k + 1][0] - p[k][0]);
  const at = (k) => {
    if (k === 0 || k === n) return 0;
    const [a, b] = [slope(k - 1), slope(k)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = p[i + 1][0] - p[i][0],
    u = (x - p[i][0]) / h,
    [v, w] = [u * u * (3 - 2 * u), u * (1 - u)];
  return lerp(p[i][1], p[i + 1][1], v) + h * w * (at(i) * (1 - u) - at(i + 1) * u);
};
// pulse: rises at a, holds, falls at b
const win = (x, a, b, i = 0.3, o = 0.3) => ss(a, a + i, x) * (1 - ss(b - o, b, x));
const rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const h1 = (n) => {
  let x = Math.imul(n ^ 0x27d4eb2d, 0x165667b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};
const h2 = (a, b) => h1((a * 73856093) ^ (b * 19349663));
const h3 = (a, b, c) => h1((a * 73856093) ^ (b * 19349663) ^ (c * 83492791));
const n1 = (x, s = 0) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * f * (f * (f * 6 - 15) + 10);
  return lerp(h2(i, s), h2(i + 1, s), u) * 2 - 1;
};
const n2 = (x, y, s = 0) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return lerp(lerp(h3(i, j, s), h3(i + 1, j, s), u), lerp(h3(i, j + 1, s), h3(i + 1, j + 1, s), u), v) * 2 - 1;
};
const fbm1 = (x, s = 0, o = 3) => {
  let a = 0.5,
    v = 0,
    f = 1;
  for (let i = 0; i < o; i++) {
    v += a * n1(x * f, s + i * 17);
    f *= 2.03;
    a *= 0.5;
  }
  return v;
};
const fbm2 = (x, y, s = 0, o = 4) => {
  let a = 0.5,
    v = 0,
    f = 1;
  for (let i = 0; i < o; i++) {
    v += a * n2(x * f, y * f, s + i * 17);
    f *= 2.03;
    a *= 0.5;
  }
  return v;
};
const hex = (h) => {
  h = h.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const mix = (a, b, t) => {
  const A = typeof a === "string" ? hex(a) : a,
    B = typeof b === "string" ? hex(b) : b;
  return [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
};
const rgba = (c, a = 1) => {
  const C = typeof c === "string" ? hex(c) : c;
  return `rgba(${C[0].toFixed(1)},${C[1].toFixed(1)},${C[2].toFixed(1)},${clamp(a).toFixed(4)})`;
};
const angLerp = (a, b, t) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
};
module.exports = {
  TAU,
  D2R,
  clamp,
  lerp,
  inv,
  ss,
  sss,
  map,
  E,
  tw,
  spring,
  keys,
  win,
  rng,
  h1,
  h2,
  h3,
  n1,
  n2,
  fbm1,
  fbm2,
  hex,
  mix,
  rgba,
  angLerp,
};
