// Two inks on rough paper, one plate after the other, never quite in register. Where they cross they make a third colour.
module.exports = {
  best: "music, culture, a shop, a small brand with character; photographs turned into dots",
  never: "a third ink; exact edges; smooth gradients (here a gradient is made of dots)",
  fonts: "bricolage-grotesque",
  colors: { ground: "#F4EEDF", ink: "#20305F", main: "#FF5A4E", second: "#2B63C6", third: "#FFB72B", pale: "#FFFFFF" },
  step: 12,
  make({ M, T, Y, S, C, TAU, shape, upto, walk, trace, lay, tile, flood }) {
    const OFF = [5 * S, -4 * S]; // how far the second plate is out
    const worn = () =>
      tile("worn", 420, (x, n, r) => {
        x.fillStyle = C.ground;
        for (let i = 0; i < 2600; i++) {
          x.globalAlpha = 0.2 + 0.7 * r();
          const z = 0.5 + r() ** 4 * 3.4;
          x.beginPath();
          x.arc(r() * n, r() * n, z, 0, TAU);
          x.fill();
        }
      });
    const ink = (x, p, col, [dx, dy] = [0, 0]) => {
      x.save();
      x.translate(dx, dy);
      x.globalCompositeOperation = "multiply";
      x.fillStyle = col;
      x.fill(p);
      x.restore();
    };
    const wear = (x, p) => {
      x.save();
      x.clip(p);
      lay(x, worn(), 420 * S, 0.65);
      x.restore();
    };
    return {
      ground: (x) => flood(x, C.ground),
      come: (u) => ({ p: u, k: 1 + 0.05 * (1 - M.clamp(u / 0.3)) }),
      // the first plate comes down with the flat colour, the second one with its dots
      piece(x, pts, col = C.main, { p = 1, i = 0 } = {}) {
        const s = shape(pts),
          X = pts.map((q) => q[0]),
          Z = pts.map((q) => q[1]),
          [l, r, t, b] = [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)],
          d = 17 * S;
        ink(x, s, col);
        if (p > 0.5) {
          const other = col === C.second || col === C.ink ? C.main : C.second,
            dots = shape([], false);
          for (let j = 0; t + (j * d) / 2 < b + d; j++)
            for (let a = l - d + (j % 2) * (d / 2); a < r + d; a += d) {
              const y = t + (j * d) / 2,
                z = d * 0.62 * Math.sqrt(M.clamp((y - t) / (b - t) - 0.25)); // small above, large below: a shadow
              if (z > 0.6) {
                dots.moveTo(a + z, y);
                dots.arc(a, y, z, 0, TAU);
              }
            }
          x.save();
          x.translate(...OFF);
          x.clip(s);
          ink(x, dots, M.rgba(other, 0.75));
          x.restore();
        }
        wear(x, s);
      },
      line(x, pts, col = C.ink, w = 10 * S, u = 1) {
        if (u <= 0) return;
        x.save();
        x.globalCompositeOperation = "multiply";
        x.strokeStyle = col;
        x.lineWidth = w;
        x.lineCap = "round";
        trace(x, upto(walk(pts, 30 * S), u).map(([a, b], i) => [a, b + M.n1(i * 0.6, 4) * 3 * S]));
        x.stroke();
        x.restore();
      },
      word(x, s, px, py, o) {
        if (o.u > 0.5) {
          x.save();
          x.globalCompositeOperation = "multiply";
          Y.text(x, s, px + OFF[0] * 1.6, py + OFF[1] * 1.6, o.f, M.rgba(C.main, 0.8));
          x.restore();
        }
        Y.text(x, s, px, py, o.f, o.col);
      },
      finish: (x) => T.applyGrain(x, 0, 0.14),
    };
  },
};
