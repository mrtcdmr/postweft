// A blackboard that has been wiped many times. Nothing is there before the chalk has drawn it.
module.exports = {
  best: "a thought that is worked out in front of the viewer, a sum, school, a plan, a proof",
  never: "photographs next to it; lines that are finished at once; more than two coloured chalks",
  fonts: "patrick-hand",
  colors: { ground: "#26352F", ink: "#F3F1E7", main: "#F6C445", second: "#8FC7E8", third: "#F08A7B", pale: "#FFFFFF" },
  make({ M, Y, S, C, TAU, createCanvas, shape, upto, walk, trace, lay, tile, again, flood }) {
    const wiped = () =>
      tile("wiped", 1200, (x, n, r) => {
        x.lineCap = "round";
        for (let i = 0; i < 26; i++) {
          const [a, b, w, l, d, k] = [r() * n, r() * n, r() * 0.7 - 0.35, 260 + r() * 420, 60 + r() * 90, 0.004 + 0.004 * r()];
          for (let j = 1; j <= 5; j++) {
            x.strokeStyle = `rgba(235,240,232,${k})`; // soft at its edge: the same stroke, five times narrower
            x.lineWidth = (d * j) / 5;
            again(n, (u, v) => {
              x.beginPath();
              x.moveTo(a + u, b + v);
              x.quadraticCurveTo(a + u + (Math.cos(w) * l) / 2, b + v + (Math.sin(w) * l) / 2 + 60, a + u + Math.cos(w) * l, b + v + Math.sin(w) * l);
              x.stroke();
            });
          }
        }
        for (let i = 0; i < 22000; i++) {
          x.fillStyle = `rgba(240,243,235,${0.09 * r()})`;
          x.fillRect(r() * n, r() * n, 1.6, 1.6);
        }
      });
    // the board shows through where the chalk missed it
    const gaps = () =>
      tile("gaps" + C.ground, 300, (x, n, r) => {
        x.fillStyle = C.ground;
        for (let i = 0; i < 9000; i++) {
          x.globalAlpha = 0.25 + 0.6 * r();
          const z = 0.7 + r() * r() * 3.4;
          x.fillRect(r() * n, r() * n, z, z * (0.5 + r()));
        }
      });
    const sheet = createCanvas(4, 4); // drawn aside, rubbed, then laid on the board
    const aside = (x, draw) => {
      const { width, height } = x.canvas || { width: 4, height: 4 };
      if (sheet.width !== width || sheet.height !== height) [sheet.width, sheet.height] = [width, height];
      const y = sheet.getContext("2d");
      y.setTransform(1, 0, 0, 1, 0, 0);
      y.globalCompositeOperation = "source-over";
      y.clearRect(0, 0, width, height);
      y.setTransform(x.getTransform());
      y.save();
      draw(y);
      y.restore();
      lay(y, gaps(), 300 * S, 1, "destination-out");
      x.save();
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.drawImage(sheet, 0, 0);
      x.restore();
    };
    const hand = (pts, seed) => walk(pts, 16 * S).map(([a, b], i) => [a + M.n1(i * 0.21, seed) * 4 * S, b + M.n1(i * 0.21, seed + 7) * 4 * S]);
    const draw = (y, pts, col, w, u, seed) => {
      const q = upto(hand(pts, seed), u);
      y.strokeStyle = col;
      y.lineCap = y.lineJoin = "round";
      for (const [d, a] of [[0, 1], [0.28, 0.6], [-0.3, 0.5]]) {
        y.globalAlpha = a;
        y.lineWidth = w * (d ? 0.5 : 0.85);
        trace(y, q.map(([m, n]) => [m + d * w, n + d * w]));
        y.stroke();
      }
      y.globalAlpha = 1;
      return q.at(-1);
    };
    // the piece of chalk at the end of an unfinished line
    const stick = (x, [a, b], col, u) => {
      if (u <= 0 || u >= 1) return;
      x.save();
      x.translate(a, b);
      x.rotate(-0.9);
      x.shadowColor = "rgba(0,0,0,.45)";
      x.shadowOffsetY = 9 * S;
      x.shadowBlur = 10 * S;
      const g = x.createLinearGradient(0, -12 * S, 0, 12 * S);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.4, col);
      g.addColorStop(1, M.rgba(M.mix(col, "#000000", 0.35), 1));
      x.fillStyle = g;
      x.beginPath();
      x.roundRect(0, -12 * S, 96 * S, 24 * S, 7 * S);
      x.fill();
      x.restore();
    };
    return {
      ground(x) {
        flood(x, C.ground);
        lay(x, wiped(), 1200 * S);
      },
      come: (u) => ({ p: u }),
      // first the outline, then the filling, in strokes from one corner to the other
      piece(x, pts, col = C.main, { p = 1, i = 0 } = {}) {
        const way = [...pts, pts[0]];
        let end;
        aside(x, (y) => {
          end = draw(y, way, col, 9 * S, p / 0.6, 11 + i);
          if (p <= 0.55) return;
          const X = pts.map((q) => q[0]),
            Z = pts.map((q) => q[1]),
            [l, r, t, b] = [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)],
            n = (r - l + b - t) / (15 * S),
            m = (p - 0.55) / 0.45;
          y.clip(shape(pts));
          y.strokeStyle = col;
          y.lineWidth = 8 * S;
          for (let k = 0; k < n * m; k++) {
            const d = l + k * 15 * S,
              o = M.h1(k + i * 97);
            y.globalAlpha = 0.3 + 0.22 * o;
            y.beginPath();
            y.moveTo(d + o * 6 * S, t);
            y.lineTo(d - (b - t), b + o * 6 * S);
            y.stroke();
          }
        });
        if (p < 0.6) stick(x, end, col, p);
      },
      line(x, pts, col = C.ink, w = 10 * S, u = 1) {
        if (u <= 0) return;
        let end;
        aside(x, (y) => (end = draw(y, pts, col, w, u, 3)));
        stick(x, end, col, u);
      },
      // written from left to right
      word(x, s, px, py, o) {
        x.save();
        x.beginPath();
        x.rect(px - o.size * 0.1, py - o.size * 1.1, (o.wd + o.size * 0.2) * o.u, o.size * 1.5);
        x.clip();
        Y.text(x, s, px, py, o.f, o.col);
        x.clip(shiftPath(Y.outline(s, o.role, o.size, o.weight).glyphs, px, py));
        lay(x, gaps(), 300 * S, 0.5);
        x.restore();
      },
    };
    function shiftPath(glyphs, px, py) {
      const p = shape([[0, 0]], false);
      for (const g of glyphs) p.addPath(g.p, { a: 1, b: 0, c: 0, d: 1, e: px, f: py });
      return p;
    }
  },
};
