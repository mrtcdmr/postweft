// finds words that a viewer on a phone will miss: too small, cut by the edge, or under the buttons of social apps
const F = require("../picture/base"),
  film = require("../picture/film");
const { W, H, TALL } = F,
  STEP = 0.25, // seconds between the frames it looks at
  PHONE = 390 / W, // the film in the feed of a phone held upright
  SMALL = TALL ? 11 : 9, // smaller than this is hard to read there: 31 px in a tall film, 44 px in a wide one
  // what lies outside is partly covered in Reels, Shorts and TikTok. A paid ad has a caption and a button on top of
  // that: "ad": true in film.json checks the free space that Meta recommends (14% above, 35% below, 6% at the sides)
  AD = F.film.ad,
  UI = AD ? { top: 0.14, bottom: 0.65 } : { top: 0.1, bottom: 0.8 };
const seen = {};
let t = 0;
F.Y.listen((x, s, px, py, col) => {
  const w = x.measureText(s).width,
    back = x.textAlign === "center" ? w / 2 : x.textAlign === "right" ? w : 0;
  look(x, s, px - back, py, w, +/([\d.]+)px/.exec(x.font)[1], col);
});
{
  const P = Object.getPrototypeOf(F.createCanvas(1, 1).getContext("2d")), // letters drawn as shapes
    fill = P.fill;
  P.fill = function (p, ...q) {
    const g = F.Y.shapes.get(p);
    if (g) look(this, g.s, g.x, 0, g.w, g.size, String(this.fillStyle));
    return p === undefined ? fill.call(this) : fill.call(this, p, ...q);
  };
}
function look(x, s, left, py, w, size, col) {
  const m = x.getTransform(),
    a = x.globalAlpha * (/^rgba/.test(col) ? +/([\d.]+)\)$/.exec(col)[1] : 1);
  if (a < 0.6 || !s.trim()) return;
  const at = [
      [left, py - size * 0.7],
      [left + w, py - size * 0.7],
      [left, py],
      [left + w, py],
    ].map(([u, v]) => [m.a * u + m.c * v + m.e, m.b * u + m.d * v + m.f]),
    X = at.map((p) => p[0]),
    Y = at.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)];
  if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return;
  const k = size * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * PHONE;
  const wrong =
    x0 < -2 || x1 > W + 2 || y0 < -2 || y1 > H + 2
      ? "cut by the edge"
      : k < SMALL
        ? `only ${k.toFixed(0)} px high on a phone`
        : TALL &&
            (y0 < H * UI.top ||
              y1 > H * UI.bottom ||
              (AD && (x0 < W * 0.06 || x1 > W * 0.94)) ||
              (y1 > H * 0.45 && x1 > W * 0.88 && w < W * 0.8))
          ? `may lie under the ${AD ? "caption and button of the ad" : "buttons of social apps"}`
          : "";
  if (!wrong) return;
  const q = (seen[wrong + s] ||= { wrong, s, from: t, to: t });
  q.to = t;
}
(async () => {
  await F.load();
  const x = F.createCanvas(W, H).getContext("2d");
  for (; t < F.film.seconds; t += STEP) film.render(x, t);
  const list = Object.values(seen).filter((q) => q.to - q.from >= STEP); // words that only fly past are not read
  if (!list.length) console.log("text         all of it is large enough and in view");
  for (const q of list.slice(0, 20))
    console.log(`text         ${q.from.toFixed(2)}–${q.to.toFixed(2)} s "${q.s}" ${q.wrong}`);
})();
