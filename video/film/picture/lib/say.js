// words on screen that follow the script: each one appears when it is spoken, or at the pace set in the script
const { film, LANG, W, TALL } = require("./frame");
const { clamp, lerp, ss, E, rgba } = require("./m");
const Y = require("./type");
const { Path2D } = require("@napi-rs/canvas");
const clean = (s) => s.toLocaleLowerCase(LANG).replace(/[^\p{L}\p{N}]/gu, "");
// say(x, t, L.id, o) — words pop in one by one. y is the middle of the block; long lines wrap by themselves.
// o: x, y, size, role, weight, f (font string), al center|left, maxW, lh row height, br [word indices to break after],
//    col, hl [words to highlight], hlCol, halo (outline colour), pop (s), ov overshoot, out (time it leaves), outD
function say(x, t, line, o = {}) {
  const size = o.size || 96,
    f = o.f || Y.font(o.role || "head", size, o.weight || 700),
    lh = o.lh || size * 1.08,
    left = o.al === "left",
    leave = o.out ?? line.until;
  const out = leave === undefined ? 1 : 1 - ss(leave - (o.outD || 0.18), leave, t);
  if (out <= 0 || t < line.t - 0.1) return [];
  let rows = [];
  if (o.br) {
    let i = 0;
    for (const b of [...o.br, line.words.length - 1]) rows.push(line.words.slice(i, (i = b + 1)));
  } else rows = Y.wrap(line.words, f, o.maxW || W * 0.86);
  const top = (o.y ?? 0) - ((rows.length - 1) / 2) * lh + size * 0.35,
    hl = (o.hl || []).map(clean),
    boxes = [];
  rows.forEach((row, j) => {
    const { r, W: rw } = Y.wordsLine(row, f);
    const x0 = left ? (o.x ?? W * 0.07) : (o.x ?? W / 2) - rw / 2,
      y = top + j * lh;
    for (const w of r) {
      const u = (t - (w.a - 0.07)) / (o.pop || 0.24);
      if (u <= 0) continue;
      const e = E.outB(clamp(u), o.ov ?? 1.9),
        k = lerp(0.82, 1, e);
      x.save();
      x.globalAlpha *= clamp(u * 3.2) * out;
      x.translate(x0 + w.x + w.wd / 2, y + (1 - e) * size * 0.42);
      x.scale(k, k);
      if (o.halo) Y.text(x, w.w, 0, 0, f, o.halo, { al: "center", stroke: size * 0.2 });
      const col = hl.includes(clean(w.w)) ? o.hlCol || film.colors.accent : o.col || film.colors.ink;
      Y.text(x, w.w, 0, 0, f, col, { al: "center" });
      x.restore();
      boxes.push({ w: w.w, x: x0 + w.x, y, wd: w.wd });
    }
  });
  return boxes;
}
// subtitle(x, t, L.id, o) — quiet version of say: words fade in and nothing moves
function subtitle(x, t, line, o = {}) {
  const size = o.size || 54,
    f = o.f || Y.font(o.role || "text", size, o.weight || 500),
    leave = o.out ?? line.until ?? line.end + 0.6;
  const out = 1 - ss(leave - 0.3, leave, t);
  if (out <= 0 || t < line.t - 0.1) return;
  const rows = Y.wrap(line.words, f, o.maxW || W * 0.84),
    lh = o.lh || size * 1.18;
  rows.forEach((row, j) => {
    const { r, W: rw } = Y.wordsLine(row, f);
    for (const w of r) {
      const a = ss(w.a - 0.05, w.a + 0.22, t) * out;
      if (a <= 0) continue;
      const px = (o.x ?? W / 2) - rw / 2 + w.x,
        py = o.y + (j - (rows.length - 1) / 2) * lh + size * 0.35;
      if (o.halo) Y.text(x, w.w, px, py, f, rgba(o.halo, 0.45 * a), { stroke: size * 0.16 });
      Y.text(x, w.w, px, py, f, rgba(o.col || film.colors.ink, a));
    }
  });
}
// captions(x, t, L, o) — what is being said right now, a few words at a time, for a film in which somebody talks all along.
// L: all lines, or a list of them; those with a voice or a clip count. o: x, y (middle of the block), size, role, weight,
// col, hl (colour of the word that is being said), box (colour of a plate behind each row), halo, maxW, most (words at once)
const cards = new Map();
function cut(lines, most) {
  const key = `${most} ${lines.map((l) => l.id + l.t).join(" ")}`;
  if (cards.has(key)) return cards.get(key);
  let all = [];
  for (const l of lines) {
    const phrases = [[]];
    l.words.forEach((w, i) => {
      const p = phrases[phrases.length - 1],
        next = l.words[i + 1];
      p.push(w);
      if (next && (/[.,:;!?…]["'”’»)]*$/.test(w.w) || next.a - w.b > 0.3)) phrases.push([]);
    });
    for (const p of phrases) {
      const n = Math.ceil(p.length / most); // pieces of the same length, so that no word stands alone at the end
      for (let i = 0; i < n; i++) all.push(p.slice(Math.round((i * p.length) / n), Math.round(((i + 1) * p.length) / n)));
    }
  }
  for (let i = 0; i < all.length - 1; i++) // too short to be read alone
    if (all[i + 1][0].a - all[i][0].a < 0.5 && all[i + 1][0].a - all[i][all[i].length - 1].b < 0.3 && all[i].length + all[i + 1].length <= most + 1)
      all.splice(i, 2, [...all[i], ...all[i + 1]]), i--;
  all = all.map((words, i) => ({ words, from: words[0].a - 0.05, to: Math.min(words[words.length - 1].b + 0.45, all[i + 1] ? all[i + 1][0].a - 0.05 : 1e9) }));
  cards.set(key, all);
  return all;
}
function captions(x, t, L, o = {}) {
  const lines = (Array.isArray(L) ? L : Object.values(L)).filter((l) => (l.clip || l.voice) && l.words.length).sort((a, b) => a.t - b.t),
    size = o.size || 84,
    f = o.f || Y.font(o.role || "text", size, o.weight || 700),
    lh = o.lh || size * (o.box ? 1.42 : 1.16),
    c = cut(lines, o.most || (TALL ? 4 : 7)).find((q) => t >= q.from && t < q.to);
  if (!c) return;
  const rows = Y.wrap(c.words, f, o.maxW || W * 0.8),
    k = lerp(0.94, 1, E.outC(clamp((t - c.from) / 0.14)));
  captions.on = true; // checks/text.js: these words are meant to stay in one place
  x.save();
  x.translate(o.x ?? W / 2, o.y ?? 0);
  x.scale(k, k);
  rows.forEach((row, j) => {
    const { r, W: rw } = Y.wordsLine(row, f),
      y = (j - (rows.length - 1) / 2) * lh + size * 0.35;
    if (o.box) {
      Y.rr(x, -rw / 2 - size * 0.32, y - size * 0.98, rw + size * 0.64, size * 1.32, size * 0.26);
      x.fillStyle = o.box;
      x.fill();
    }
    for (const w of r) {
      const now = t >= w.a - 0.04 && t < (c.words[c.words.findIndex((q) => q.a === w.a) + 1]?.a ?? c.to) - 0.04;
      if (o.halo) Y.text(x, w.w, -rw / 2 + w.x, y, f, o.halo, { stroke: size * 0.18 });
      Y.text(x, w.w, -rw / 2 + w.x, y, f, (now && o.hl) || o.col || film.colors.ink);
    }
  });
  x.restore();
  captions.on = false;
}
// smooth curve through points, as many short pieces
function smooth(pts, n = 18) {
  const o = [],
    P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const u = j / n,
        [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      const f = (k) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * u +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
      o.push([f(0), f(1)]);
    }
  o.push(pts[pts.length - 1].slice());
  return o;
}
// a line that can grow: at(s) → [x, y, angle] at distance s; path(s0, s1) → that piece; T is the full length
function poly(pts) {
  const D = [0];
  for (let i = 1; i < pts.length; i++)
    D.push(D[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = D[D.length - 1];
  const at = (s) => {
    s = clamp(s, 0, T);
    let i = 1;
    while (i < D.length - 1 && D[i] < s) i++;
    const u = (s - D[i - 1]) / Math.max(1e-6, D[i] - D[i - 1]),
      [a, b] = [pts[i - 1], pts[i]];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), Math.atan2(b[1] - a[1], b[0] - a[0])];
  };
  const path = (s0, s1) => {
    const p = new Path2D(),
      a = at(s0),
      b = at(s1);
    p.moveTo(a[0], a[1]);
    for (let i = 0; i < pts.length; i++) if (D[i] > s0 && D[i] < s1) p.lineTo(pts[i][0], pts[i][1]);
    p.lineTo(b[0], b[1]);
    return p;
  };
  return { pts, T, at, path };
}
module.exports = { say, subtitle, captions, smooth, poly, clean };
