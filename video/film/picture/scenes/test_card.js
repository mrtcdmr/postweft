// test card: shows that the build works. Replace it with the scenes of your film.
const F = require("../base");
const { W, H, C, Y, K, L, mk, rgba, ss } = F;
module.exports = (x, t) => {
  x.strokeStyle = rgba(C.ink, 0.12);
  x.lineWidth = 2;
  for (let i = 1; i < 12; i++) x.strokeRect((W * i) / 24, (H * i) / 24, W * (1 - i / 12), H * (1 - i / 12));
  x.fillStyle = C.accent;
  x.fillRect(0, H - 14, (W * t) / F.film.seconds, 14);
  for (const [name, m] of Object.entries(mk)) {
    if (t >= m && t < m + 0.4) {
      x.globalAlpha = 1 - ss(m, m + 0.4, t);
      x.fillRect(0, 0, W, H * 0.14);
    }
    x.globalAlpha = 0.25 + 0.75 * (t >= m ? 1 - ss(m, m + 0.5, t) : 0);
    x.fillRect((W * m) / F.film.seconds - 3, H - 90, 6, 76);
    Y.text(x, name, (W * m) / F.film.seconds + 12, H - 36, Y.font("text", F.pick(46, 36), 500), C.ink);
  }
  x.globalAlpha = 1;
  Y.text(x, t.toFixed(0), W / 2, H * 0.24, Y.font("text", 64, 500), C.accent, { al: "center" });
  for (const l of Object.values(L)) K.say(x, t, l, { y: H / 2, size: F.pick(110, 96), maxW: W * 0.8 });
};
