// Black, white and one colour: the words are the picture. Everything is there at once, on the beat, and kicks once.
module.exports = {
  best: "one sharp claim, a manifesto, a date; a film whose music is stronger than its pictures",
  never: "explaining how something works; more than five words at a time; the one colour before the moment that needs it",
  fonts: "anton",
  upper: true,
  leading: 1.16,
  colors: { ground: "#0B0B0C", ink: "#F7F5F0", main: "#FF4B1F", second: "#F7F5F0", third: "#8D8B86", pale: "#FFFFFF" },
  make({ M, T, Y, S, C, shape, upto, walk, trace, flood }) {
    const kick = (u) => 1 + 0.16 * (1 - M.E.out4(u));
    return {
      ground: (x) => flood(x, C.ground),
      come: (u) => ({ k: kick(u) }),
      piece(x, pts, col = C.main) {
        x.fillStyle = col;
        x.fill(shape(pts));
      },
      line(x, pts, col = C.ink, w = 12 * S, u = 1) {
        if (u <= 0) return;
        x.strokeStyle = col;
        x.lineWidth = w;
        trace(x, upto(walk(pts, 20 * S), Math.ceil(u * 6) / 6)); // in six strokes, not in one glide
        x.stroke();
      },
      word(x, s, px, py, o) {
        x.save();
        x.translate(px + o.wd / 2, py - o.size * 0.36);
        x.scale(kick(o.u), kick(o.u));
        Y.text(x, s, -o.wd / 2, o.size * 0.36, o.f, o.col);
        x.restore();
      },
      finish: (x, t) => T.applyGrain(x, Math.floor(t * 12), 0.07),
    };
  },
};
