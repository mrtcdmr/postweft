// A construction drawing: thin white lines on blue, with the centre lines and measures that an engineer needs.
// It also has P.measure(x, [x1, y1], [x2, y2], "3 dk", u): a number with arrows on both sides, the best friend of a true claim.
module.exports = {
  best: "how something is built, a system, a plan, numbers that belong to a thing",
  never: "feelings; filled surfaces; a measure that is not true",
  fonts: "ibm-plex-mono",
  colors: { ground: "#123C72", ink: "#EAF2FF", main: "#EAF2FF", second: "#9CC4F5", third: "#FFC94A", pale: "#FFFFFF" },
  make({ M, T, Y, S, C, shape, upto, walk, trace, lay, tile, flood }) {
    const grid = () =>
      tile("grid" + C.second, 250, (x, n) => {
        x.fillStyle = C.second;
        for (let i = 0; i < 5; i++) {
          x.globalAlpha = i ? 0.16 : 0.34;
          x.fillRect(i * 50, 0, i ? 1 : 2, n);
          x.fillRect(0, i * 50, n, i ? 1 : 2);
        }
      });
    const thin = (x, pts, col, w, u = 1, dash) => {
      if (u <= 0) return;
      x.save();
      x.strokeStyle = col;
      x.lineWidth = w;
      if (dash) x.setLineDash(dash.map((d) => d * S));
      trace(x, upto(walk(pts, 12 * S), u));
      x.stroke();
      x.restore();
    };
    const size = (pts) => {
      const X = pts.map((q) => q[0]),
        Z = pts.map((q) => q[1]);
      return [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)];
    };
    const measure = (x, a, b, s, u = 1, col = C.third) => {
      const g = Math.atan2(b[1] - a[1], b[0] - a[0]),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        half = (l / 2) * M.E.outC(M.clamp(u));
      if (u <= 0) return;
      x.save();
      x.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      x.rotate(g);
      const f = Y.font("text", 40 * S, Y.weights("text").find((w) => w >= "500") || Y.weights("text")[0]),
        gap = s ? Y.width(s, f) / 2 + 16 * S : 0;
      for (const d of [-1, 1]) {
        if (half > gap) thin(x, [[d * gap, 0], [d * half, 0]], col, 3 * S);
        x.fillStyle = col;
        x.fill(shape([[d * half, 0], [d * (half - 22 * S), -7 * S], [d * (half - 22 * S), 7 * S]]));
        thin(x, [[d * half, -20 * S], [d * half, 20 * S]], col, 3 * S);
      }
      if (s && u > 0.5) Y.text(x, s, 0, 14 * S, f, col, { al: "center" });
      x.restore();
    };
    return {
      measure,
      ground(x) {
        flood(x, C.ground);
        lay(x, grid(), 250 * S);
      },
      come: (u) => ({ p: u }),
      // centre lines first, then the outline, then the hatching of the cut
      piece(x, pts, col = C.main, { p = 1 } = {}) {
        const [l, r, t, b] = size(pts),
          e = 34 * S,
          dash = [26, 8, 5, 8];
        thin(x, [[l - e, (t + b) / 2], [r + e, (t + b) / 2]], M.rgba(C.second, 0.8), 2 * S, p / 0.3, dash);
        thin(x, [[(l + r) / 2, t - e], [(l + r) / 2, b + e]], M.rgba(C.second, 0.8), 2 * S, p / 0.3, dash);
        thin(x, [...pts, pts[0]], col, 5 * S, (p - 0.15) / 0.6);
        if (p > 0.7) {
          x.save();
          x.clip(shape(pts));
          x.strokeStyle = M.rgba(col, 0.3);
          x.lineWidth = 2 * S;
          const n = (r - l + b - t) / (20 * S);
          for (let k = 0; k < (n * (p - 0.7)) / 0.3; k++) {
            x.beginPath();
            x.moveTo(l + k * 20 * S, t);
            x.lineTo(l + k * 20 * S - (b - t), b);
            x.stroke();
          }
          x.restore();
        }
      },
      line: (x, pts, col = C.ink, w = 5 * S, u = 1) => thin(x, pts, col, w, u),
      // drawn between two guide lines, letter by letter
      word(x, s, px, py, o) {
        const all = [...s],
          part = all.slice(0, Math.ceil(all.length * o.u)).join("");
        x.fillStyle = M.rgba(C.second, 0.45);
        for (const d of [0.1, -0.78]) x.fillRect(px - 8 * S, py + d * o.size, o.wd + 16 * S, 2 * S);
        Y.text(x, part, px, py, o.f, o.col);
      },
      finish: (x) => T.applyGrain(x, 0, 0.06),
    };
  },
};
