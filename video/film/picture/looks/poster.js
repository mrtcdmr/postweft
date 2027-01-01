// A poster of the twenties: few large pure shapes and three colours. Things tip over an edge and stand, exactly and at once.
module.exports = {
  best: "an idea about order, building, teaching or design; music with a clear beat",
  never: "small details, shadows, gradients, a fourth colour; movements that end softly",
  fonts: "archivo-black",
  colors: { ground: "#F2E8D5", ink: "#151515", main: "#D8301F", second: "#1F4E9E", third: "#F2B417", pale: "#FFFFFF" },
  make({ M, T, Y, W, H, S, C, shape, upto, walk, trace, flood }) {
    return {
      ground: (x) => flood(x, C.ground),
      // tips over its foot and hits the ground: no bounce in the shape, one small one in the angle
      come: (u) => {
        const v = u / 0.72;
        return { r: v < 1 ? -1.57 * (1 - v * v) : -0.07 * Math.sin(Math.PI * ((u - 0.72) / 0.28)) };
      },
      piece(x, pts, col = C.main) {
        x.fillStyle = col;
        x.fill(shape(pts));
      },
      line(x, pts, col = C.ink, w = 14 * S, u = 1) {
        if (u <= 0) return;
        x.save();
        x.strokeStyle = col;
        x.lineWidth = w;
        x.lineJoin = "miter";
        trace(x, upto(walk(pts, 30 * S), u));
        x.stroke();
        x.restore();
      },
      // rises out of its own baseline, like type pushed up from below
      word(x, s, px, py, o) {
        x.save();
        x.beginPath();
        x.rect(px - o.size, py - o.size * 1.1, o.wd + 2 * o.size, o.size * 1.38);
        x.clip();
        Y.text(x, s, px, py + o.size * 1.4 * (1 - M.E.out4(o.u)), o.f, o.col);
        x.restore();
      },
      finish: (x) => T.applyGrain(x, 0, 0.1), // one sheet of paper: its grain does not move
    };
  },
};
