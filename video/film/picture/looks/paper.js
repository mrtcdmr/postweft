// Cut paper: every shape is a sheet of its own, cut with scissors, with one hard shadow that closes when the sheet lands.
module.exports = {
  best: "warm stories about people, children, food, neighbourhoods; explaining something without showing off",
  never: "exact technical drawings; soft shadows on all sides (then it is flat design, not paper); pieces that turn smoothly",
  fonts: "young-serif",
  colors: { ground: "#F1DEC0", ink: "#2A2F45", main: "#D2452F", second: "#3B8482", third: "#EEB043", pale: "#FBF4E4" },
  step: 8, // put by hand, eight times a second
  make({ M, Y, S, C, TAU, shape, walk, lay, tile, again, flood }) {
    const N = 480,
      fibre = () =>
        tile("fibre", N, (x, n, r) => {
          x.fillStyle = "#fff";
          x.fillRect(0, 0, n, n);
          for (let i = 0; i < 2600; i++) {
            const [a, b, l, w, d] = [r() * n, r() * n, 3 + r() * 22, r() * TAU, r()];
            x.strokeStyle = d < 0.62 ? `rgba(110,80,50,${0.05 + 0.13 * r()})` : "rgba(255,255,255,.9)";
            x.lineWidth = 0.5 + r() * 1.1;
            again(n, (u, v) => {
              x.beginPath();
              x.moveTo(a + u, b + v);
              x.quadraticCurveTo(a + u + Math.cos(w) * l * 0.5 + 2, b + v + Math.sin(w) * l * 0.5, a + u + Math.cos(w + 0.5) * l, b + v + Math.sin(w + 0.5) * l);
              x.stroke();
            });
          }
        });
    // scissors go straight for a while and then turn a little
    const cut = (pts, seed) => {
      const q = walk(pts, 46 * S, true);
      q.pop();
      return shape(q.map(([a, b], i) => [a + M.n1(i * 0.9, seed) * 5 * S, b + M.n1(i * 0.9, seed + 50) * 5 * S]));
    };
    const sheet = (x, p, col, lift) => {
      const d = 7 * S + lift;
      x.save();
      x.shadowColor = M.rgba("#3A1D10", 0.42 - Math.min(0.24, lift / (400 * S)));
      x.shadowOffsetX = d * 0.75;
      x.shadowOffsetY = d;
      x.shadowBlur = 2 * S + lift * 0.3;
      x.fillStyle = col;
      x.fill(p);
      x.restore();
      x.save();
      x.clip(p);
      lay(x, fibre(), N * S, 0.75, "multiply");
      x.strokeStyle = "rgba(255,255,255,.5)"; // the cut edge, on the side of the light
      x.lineWidth = 5 * S;
      x.translate(1.5 * S, 1.5 * S);
      x.stroke(p);
      x.restore();
    };
    return {
      ground(x) {
        flood(x, C.ground);
        lay(x, fibre(), N * S, 1, "multiply");
      },
      // dropped on the table: large and far from its shadow, then flat on it, a little crooked
      come: (u, i) => {
        const q = (1 - u) ** 2;
        return { k: 1 + 0.5 * q, y: -150 * S * q, r: (M.h1(i + 3) - 0.5) * (0.05 + 0.5 * q), lift: 130 * S * q };
      },
      piece: (x, pts, col = C.main, { lift = 0, i = 0 } = {}) => sheet(x, cut(pts, 7 + i + pts.length), col, lift),
      // strips of paper, laid one after the other
      line(x, pts, col = C.ink, w = 10 * S, u = 1) {
        const q = walk(pts, 74 * S),
          n = Math.round((q.length - 1) * M.clamp(u));
        for (let k = 0; k < n; k++) {
          const [a, b] = [q[k], q[k + 1]],
            g = Math.atan2(b[1] - a[1], b[0] - a[0]) + (M.h1(k + 9) - 0.5) * 0.09,
            l = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.41;
          x.save();
          x.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          x.rotate(g);
          sheet(x, shape([[-l, -w * 0.7], [l, -w * 0.55], [l, w * 0.6], [-l, w * 0.7]]), col, 0);
          x.restore();
        }
      },
      // letters cut out of paper
      word(x, s, px, py, o) {
        const q = (1 - o.u) ** 2;
        x.save();
        x.translate(px + o.wd / 2, py - 60 * S * q);
        x.rotate((M.h1(o.i + 31) - 0.5) * (0.035 + 0.3 * q));
        x.scale(1 + 0.3 * q, 1 + 0.3 * q);
        x.shadowColor = M.rgba("#3A1D10", 0.38);
        x.shadowOffsetX = (4 + 50 * q) * S;
        x.shadowOffsetY = (6 + 60 * q) * S;
        x.shadowBlur = (1 + 20 * q) * S;
        Y.text(x, s, -o.wd / 2, 0, o.f, o.col);
        x.restore();
      },
    };
  },
};
