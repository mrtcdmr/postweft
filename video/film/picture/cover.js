// the cover image: one sentence, one picture, readable at the size of a stamp
const F = require("./base");
const { W, H, C, Y, tx, pick } = F;
module.exports = (x) => {
  x.fillStyle = C.paper;
  x.fillRect(0, 0, W, H);
  const f = (s) => Y.font("head", s, 800),
    s = tx("Kapak denemesi", "Cover test"),
    size = Y.fit(s, f, pick(220, 170), W * 0.84);
  Y.text(x, s, W / 2, H / 2 + size * 0.35, f(size), C.ink, { al: "center" });
};
