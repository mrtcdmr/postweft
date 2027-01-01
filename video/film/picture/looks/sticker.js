// Stickers: a thick white border, a gloss, and a press of the thumb that squeezes them flat.
module.exports = {
  best: "quick, cheerful explanations, apps for everybody, lists of three; social films with a speaking person",
  never: "a serious subject, money that was lost, illness; more than four stickers in one picture",
  fonts: "baloo-2",
  leading: 1.02,
  colors: { ground: "#FFD23F", ink: "#20203A", main: "#FF5A5F", second: "#2D7FF9", third: "#1FB57A", pale: "#FFFFFF" },
  make({ M, Y, S, C, shape, upto, walk, trace, lay, tile, flood }) {
    const B = 15 * S; // the white border
    const dots = () =>
      tile("dots", 96, (x, n) => {
        x.fillStyle = "#fff";
        for (const [a, b] of [[24, 24], [72, 72]]) {
          x.beginPath();
          x.arc(a, b, 7, 0, 7);
          x.fill();
        }
      });
    const shade = (x, lift) => {
      x.shadowColor = M.rgba("#20203A", 0.3);
      x.shadowOffsetY = 7 * S + lift;
      x.shadowBlur = 12 * S + lift * 0.9;
    };
    return {
      ground(x) {
        flood(x, C.ground);
        lay(x, dots(), 96 * S, 0.3);
      },
      // held above the page, pressed on, squeezed a little wider, and back
      come: (u, i) => {
        const v = Math.min(1, u / 0.55),
          q = 1 - v * v;
        return { k: u < 0.55 ? 0.94 + 0.5 * q : 1 - 0.06 * Math.cos(((u - 0.55) / 0.45) * Math.PI * 1.5) * (1 - (u - 0.55) / 0.45), r: (i % 2 ? 0.05 : -0.05) + (i % 2 ? -0.35 : 0.35) * q, lift: 90 * S * q };
      },
      piece(x, pts, col = C.main, { lift = 0 } = {}) {
        const p = shape(pts),
          Y0 = Math.min(...pts.map((q) => q[1])),
          Y1 = Math.max(...pts.map((q) => q[1]));
        x.save();
        x.lineJoin = "round";
        x.lineWidth = 2 * B;
        x.strokeStyle = "#fff";
        x.save();
        shade(x, lift);
        x.stroke(p);
        x.restore();
        x.fillStyle = col;
        x.fill(p);
        x.clip(p);
        const g = x.createLinearGradient(0, Y0, 0, Y1);
        g.addColorStop(0, "rgba(255,255,255,.34)");
        g.addColorStop(0.42, "rgba(255,255,255,.1)");
        g.addColorStop(0.43, "rgba(255,255,255,0)");
        g.addColorStop(1, "rgba(0,0,0,.1)");
        x.fillStyle = g;
        x.fill(p);
        x.restore();
      },
      line(x, pts, col = C.ink, w = 14 * S, u = 1) {
        if (u <= 0) return;
        x.save();
        x.lineCap = x.lineJoin = "round";
        trace(x, upto(walk(pts, 20 * S), u));
        x.strokeStyle = "#fff";
        x.lineWidth = w + 1.4 * B;
        x.save();
        shade(x, 0);
        x.stroke();
        x.restore();
        x.strokeStyle = col;
        x.lineWidth = w;
        x.stroke();
        x.restore();
      },
      word(x, s, px, py, o) {
        const q = 1 - M.E.outB(Math.min(1, o.u * 1.2), 2.4);
        x.save();
        x.translate(px + o.wd / 2, py - o.size * 0.3);
        x.scale(1 + 0.5 * q, 1 + 0.5 * q);
        x.save();
        shade(x, 30 * S * Math.max(0, q));
        Y.text(x, s, -o.wd / 2, o.size * 0.3, o.f, "#FFFFFF", { stroke: o.size * 0.2 });
        x.restore();
        Y.text(x, s, -o.wd / 2, o.size * 0.3, o.f, o.col);
        x.restore();
      },
    };
  },
};
