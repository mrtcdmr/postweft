// node looks_sheet.js out.png [name …] — the same small scene in every look, on its way and finished, to choose from
const fs = require("fs");
const F = require("./base"),
  { names } = require("./lib/look");
const { W, H, TALL, M } = F,
  [out, ...want] = process.argv.slice(2);
const title = (F.film.title?.[F.LANG] || F.film.name).split(/[:.–—]/)[0].trim().split(/\s+/).slice(0, 4).join(" ");
function scene(x, t, P) {
  const s = P.S,
    go = (from, long) => M.inv(from, from + long, P.beat(t)),
    base = H * (TALL ? 0.7 : 0.78),
    wide = TALL ? W * 0.84 : W * 0.46,
    left = TALL ? W * 0.08 : W * 0.48,
    f = (i) => left + wide * i;
  P.ground(x, t);
  P.line(x, [[left, base], [left + wide, base]], P.C.ink, 12 * s, go(0, 0.5));
  [[0.16, 190, 230, P.C.second], [0.47, 190, 370, P.C.third], [0.8, 210, 540, P.C.main]].forEach(([a, w, h, col], i) =>
    P.put(x, go(0.3 + i * 0.35, 0.6), f(a), base - (h * s) / 2 - 8 * s, (o) => P.piece(x, P.box(0, 0, w * s, h * s, 10 * s), col, o), { foot: [(-w / 2) * s, (h / 2) * s], i }),
  );
  const ball = [f(0.31), base - 530 * s];
  P.put(x, go(1.15, 0.6), ...ball, (o) => P.piece(x, P.disc(0, 0, 105 * s), P.C.main, o), { i: 3 });
  P.words(x, title, TALL ? W / 2 : W * 0.06, H * (TALL ? 0.2 : 0.42), 190 * s, { al: TALL ? "center" : "left", maxW: TALL ? W * 0.84 : W * 0.38, rows: 2, u: go(0.1, 1.1) });
  P.finish(x, t);
}
(async () => {
  await F.load();
  const list = want.length ? want : names,
    w = TALL ? 300 : 560,
    h = Math.round((w * H) / W),
    cols = Math.min(list.length, TALL ? 8 : 2),
    rows = Math.ceil(list.length / cols),
    two = TALL ? [w, h * 2] : [w * 2, h],
    o = F.createCanvas(cols * (two[0] + 12) + 12, rows * (two[1] + 46) + 6),
    y = o.getContext("2d"),
    c = F.createCanvas(W, H),
    x = c.getContext("2d");
  y.fillStyle = "#FFFFFF";
  y.fillRect(0, 0, o.width, o.height);
  y.imageSmoothingQuality = "high";
  list.forEach((n, i) => {
    const P = F.look(n),
      a = 12 + (i % cols) * (two[0] + 12),
      b = 40 + Math.floor(i / cols) * (two[1] + 46);
    y.fillStyle = "#111111";
    y.font = F.Y.font("text", 20, F.Y.weights("text")[0]);
    y.fillText(n, a, b - 12);
    [1.0, 3].forEach((t, k) => {
      F.reset(x);
      scene(x, t, P);
      y.drawImage(c, a + (TALL ? 0 : k * w), b + (TALL ? k * h : 0), w, h);
    });
  });
  fs.writeFileSync(out, o.toBuffer("image/png"));
  for (const n of list) console.log(`${n.padEnd(10)} ${F.look(n).best}\n${"".padEnd(10)} not for: ${F.look(n).never}\n${"".padEnd(10)} font: ${F.look(n).fonts}`);
})();
module.exports = { scene };
