// Embroidery: everything is sewn into the cloth, stitch by stitch, and the needle that does it can be seen.
module.exports = {
  best: "something made by hand, patience, family, clothes; things that hold together",
  never: "speed; small letters (they are sewn too, and need to be large); straight edges without stitches",
  fonts: "fraunces",
  colors: { ground: "#E9E1D0", ink: "#29304A", main: "#B8322C", second: "#2F6B5E", third: "#D89A2B", pale: "#FFFDF6" },
  make({ M, Y, S, C, TAU, shape, upto, walk, lay, tile, flood }) {
    const cloth = () =>
      tile("cloth", 240, (x, n, r) => {
        for (let j = 0; j < 30; j++)
          for (let i = 0; i < 30; i++) {
            const up = (i + j) % 2,
              v = r() * 0.05;
            x.fillStyle = up ? `rgba(255,255,255,${0.2 + v})` : `rgba(90,70,40,${0.05 + v})`;
            x.fillRect(i * 8, j * 8, 7.4, 7.4);
            x.fillStyle = "rgba(80,60,30,.16)";
            x.fillRect(i * 8 + (up ? 0 : 7), j * 8 + (up ? 7 : 0), up ? 8 : 1, up ? 1 : 8);
          }
      });
    // one stitch: its shadow on the cloth, the thread, the light on the thread
    const stitch = (x, a, b, col, w, k) => {
      const c = M.mix(col, M.h1(k * 7 + 1) < 0.5 ? "#000000" : "#FFFFFF", 0.1 * M.h1(k + 3));
      for (const [d, l, z] of [[w * 0.3, "rgba(40,25,10,.3)", 1.1], [0, M.rgba(M.mix(c, "#000000", 0.22)), 1], [-w * 0.14, M.rgba(c), 0.68], [-w * 0.28, M.rgba(M.mix(c, "#FFFFFF", 0.4), 0.55), 0.2]]) {
        x.strokeStyle = l;
        x.lineWidth = w * z;
        x.beginPath();
        x.moveTo(a[0] + d * 0.4, a[1] + d);
        x.lineTo(b[0] + d * 0.4, b[1] + d);
        x.stroke();
      }
    };
    const needle = (x, [a, b], g, col) => {
      x.save();
      x.translate(a, b);
      x.rotate(g);
      x.shadowColor = "rgba(40,25,10,.4)";
      x.shadowOffsetY = 12 * S;
      x.shadowBlur = 8 * S;
      const m = x.createLinearGradient(0, -6 * S, 0, 6 * S);
      m.addColorStop(0, "#F4F6F8");
      m.addColorStop(0.45, "#AEB6BE");
      m.addColorStop(1, "#5F6872");
      x.fillStyle = m;
      x.beginPath();
      x.moveTo(150 * S, 0);
      x.quadraticCurveTo(60 * S, -7 * S, 0, -5.5 * S);
      x.quadraticCurveTo(-9 * S, 0, 0, 5.5 * S);
      x.quadraticCurveTo(60 * S, 7 * S, 150 * S, 0);
      x.fill();
      x.shadowColor = "transparent";
      x.fillStyle = col;
      x.beginPath();
      x.ellipse(11 * S, 0, 9 * S, 2 * S, 0, 0, TAU);
      x.fill();
      x.restore();
    };
    // where a line through the shape goes in and out: pairs of x on the level y
    const levels = (pts, y) => {
      const o = [];
      pts.forEach(([a, b], i) => {
        const [c, d] = pts[(i + 1) % pts.length];
        if (b <= y !== d <= y) o.push(a + ((y - b) / (d - b)) * (c - a));
      });
      return o.sort((p, q) => p - q);
    };
    const turn = (pts, g) => pts.map(([a, b]) => [a * Math.cos(g) - b * Math.sin(g), a * Math.sin(g) + b * Math.cos(g)]);
    const satin = (x, pts, col, w, p, seed, g = 0.62) => {
      const q = turn(pts, -g),
        lo = Math.min(...q.map((v) => v[1])),
        hi = Math.max(...q.map((v) => v[1])),
        n = Math.ceil((hi - lo) / w);
      let at = null;
      x.save();
      x.rotate(g);
      x.lineCap = "round";
      for (let k = 0; k < n * p; k++) {
        const y = lo + (k + 0.5) * w,
          c = levels(q, y);
        for (let i = 0; i + 1 < c.length; i += 2) {
          const a = c[i] + (M.h1(k + seed) - 0.5) * 5 * S,
            b = c[i + 1] + (M.h1(k + seed + 900) - 0.5) * 5 * S,
            most = 150 * S, // no stitch is longer than a thread can lie flat
            m = Math.max(1, Math.ceil((b - a) / most));
          const joint = (j) => a + ((b - a) * j) / m + (j && j < m ? (M.h1(k * 3 + j) - 0.5) * 60 * S : 0);
          for (let j = 0; j < m; j++) stitch(x, [joint(j), y], [joint(j + 1), y], col, w * 1.06, k * 5 + j + seed);
          at = [k % 2 ? a : b, y, k % 2 ? Math.PI : 0];
        }
      }
      if (p < 1 && at) needle(x, at, at[2], col);
      x.restore();
    };
    return {
      ground(x) {
        flood(x, C.ground);
        lay(x, cloth(), 240 * S);
      },
      come: (u) => ({ p: u }),
      piece: (x, pts, col = C.main, { p = 1, i = 0 } = {}) => p > 0 && satin(x, pts, col, 8 * S, p, i * 41),
      // a running stitch: over, under, over
      line(x, pts, col = C.ink, w = 10 * S, u = 1) {
        if (u <= 0) return;
        const q = upto(walk(pts, 46 * S), u);
        x.save();
        x.lineCap = "round";
        for (let k = 0; k + 1 < q.length; k++) {
          const [a, b] = [q[k], q[k + 1]];
          stitch(x, [M.lerp(a[0], b[0], 0.14), M.lerp(a[1], b[1], 0.14)], [M.lerp(a[0], b[0], 0.8), M.lerp(a[1], b[1], 0.8)], col, w, k);
        }
        x.restore();
        const [a, b] = q.length > 1 ? q.slice(-2) : [q[0], q[0]];
        if (u < 1) needle(x, b, Math.atan2(b[1] - a[1], b[0] - a[0]), col);
      },
      // letters filled with thread from left to right
      word(x, s, px, py, o) {
        const g = Y.outline(s, o.role, o.size, o.weight);
        x.save();
        x.translate(px, py);
        x.beginPath();
        x.rect(-o.size, -o.size * 1.4, o.size + (o.wd + o.size * 0.1) * o.u, o.size * 2);
        x.clip();
        x.save();
        x.shadowColor = "rgba(40,25,10,.4)";
        x.shadowOffsetY = 4 * S;
        x.shadowBlur = 3 * S;
        Y.text(x, s, 0, 0, o.f, o.col);
        x.restore();
        const p = shape([[0, 0]], false);
        for (const q of g.glyphs) p.addPath(q.p);
        x.clip(p);
        x.lineWidth = 1.7 * S;
        for (let k = 0, a = -o.size; a < o.wd + o.size; a += 6 * S, k++) {
          x.strokeStyle = k % 2 ? "rgba(0,0,0,.28)" : "rgba(255,255,255,.3)";
          x.beginPath();
          x.moveTo(a, o.size * 0.4);
          x.lineTo(a + o.size * 0.55, -o.size * 1.2);
          x.stroke();
        }
        x.restore();
        if (o.u < 1) needle(x, [px + o.wd * o.u, py - o.size * 0.3], -0.3, o.col);
      },
    };
  },
};
